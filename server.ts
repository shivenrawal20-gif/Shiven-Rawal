import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { ensureBootstrapped } from './src/db/bootstrap.ts';
import {
  academicYears,
  auditLogs,
  eventRegistrations,
  events,
  housePointsLedger,
  houses,
  matchEvents,
  matches,
  notificationReads,
  notifications,
  players,
  schoolSettings,
  scoreCorrectionLogs,
  scoringRules,
  sports,
  users,
} from './src/db/schema.ts';
import {
  AuthRequest,
  optionalAuth,
  requireAuth,
  requireRoles,
  UserRole,
} from './src/middleware/auth.ts';
import {
  approveMatchAndAwardPoints,
  checkVenueConflict,
  computeLeaderboard,
  correctApprovedMatch,
  generateFixturesForEvent,
} from './src/services/scoringEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastWs(type: string, payload: unknown) {
  const message = JSON.stringify({ type, payload, timestamp: Date.now() });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'connected', payload: { ok: true }, timestamp: Date.now() }));
});

// Lazy DB initialization middleware for API routes
app.use('/api', async (_req, res, next) => {
  try {
    await ensureBootstrapped();
    next();
  } catch (error) {
    console.error('Bootstrap middleware error:', error);
    res.status(503).json({ error: 'Database initialization in progress. Please retry.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Authenticated user profile
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

// Main public & role-aware bootstrap endpoint
app.get('/api/dashboard-data', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const academicYear =
      typeof req.query.academicYear === 'string' ? req.query.academicYear : undefined;

    const [
      settingsRows,
      yearsRows,
      housesRows,
      sportsRows,
      rulesRows,
      eventsRows,
      matchesRows,
      playersRows,
      regsRows,
      notifsRows,
      ledgerRows,
      correctionsRows,
    ] = await Promise.all([
      db.select().from(schoolSettings).limit(1),
      db.select().from(academicYears).orderBy(desc(academicYears.id)),
      db.select().from(houses).orderBy(houses.id),
      db.select().from(sports).orderBy(sports.name),
      db.select().from(scoringRules),
      db.select().from(events).orderBy(desc(events.eventDate), events.eventTime),
      db.select().from(matches).orderBy(matches.scheduledDate, matches.scheduledTime, matches.matchNumber),
      db.select().from(players).orderBy(players.name),
      db.select().from(eventRegistrations),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(50),
      db
        .select()
        .from(housePointsLedger)
        .where(eq(housePointsLedger.isActive, true))
        .orderBy(desc(housePointsLedger.createdAt))
        .limit(100),
      db.select().from(scoreCorrectionLogs).orderBy(desc(scoreCorrectionLogs.createdAt)).limit(50),
    ]);

    const leaderboard = await computeLeaderboard({ academicYear });

    let readNotificationIds: number[] = [];
    if (req.dbUser) {
      const reads = await db
        .select({ notificationId: notificationReads.notificationId })
        .from(notificationReads)
        .where(eq(notificationReads.userUid, req.dbUser.uid));
      readNotificationIds = reads.map((r) => r.notificationId);
    }

    res.json({
      settings: settingsRows[0] || null,
      academicYears: yearsRows,
      houses: housesRows,
      sports: sportsRows,
      scoringRules: rulesRows,
      events: eventsRows,
      matches: matchesRows,
      players: playersRows,
      registrations: regsRows,
      notifications: notifsRows,
      readNotificationIds,
      recentLedger: ledgerRows,
      scoreCorrections: correctionsRows,
      leaderboard,
      currentUser: req.dbUser || null,
    });
  } catch (error) {
    console.error('Failed to fetch dashboard data:', error);
    res.status(500).json({ error: 'Failed to load competition data.' });
  }
});

// ================= SCHOOL SETTINGS & ACADEMIC YEARS =================
app.patch('/api/settings', requireAuth, requireRoles(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const { schoolName, competitionTitle, logoUrl, primaryColor, activeAcademicYear, tieBreakerOrder } =
      req.body;
    const existing = await db.select().from(schoolSettings).limit(1);
    if (existing.length === 0) {
      const inserted = await db
        .insert(schoolSettings)
        .values({
          schoolName: schoolName || 'Meridian Collegiate Academy',
          competitionTitle: competitionTitle || 'Annual Inter-House Championship',
          logoUrl: logoUrl || null,
          primaryColor: primaryColor || '#1E3A8A',
          activeAcademicYear: activeAcademicYear || '2026-2027',
          tieBreakerOrder: tieBreakerOrder || ['gold_medals', 'silver_medals', 'bronze_medals', 'events_won'],
        })
        .returning();
      broadcastWs('settings:updated', inserted[0]);
      return res.json(inserted[0]);
    }

    const updated = await db
      .update(schoolSettings)
      .set({
        schoolName: schoolName ?? existing[0].schoolName,
        competitionTitle: competitionTitle ?? existing[0].competitionTitle,
        logoUrl: logoUrl !== undefined ? logoUrl : existing[0].logoUrl,
        primaryColor: primaryColor ?? existing[0].primaryColor,
        activeAcademicYear: activeAcademicYear ?? existing[0].activeAcademicYear,
        tieBreakerOrder: tieBreakerOrder ?? existing[0].tieBreakerOrder,
        updatedAt: new Date(),
      })
      .where(eq(schoolSettings.id, existing[0].id))
      .returning();

    await db.insert(auditLogs).values({
      actorUid: req.dbUser!.uid,
      actorEmail: req.dbUser!.email,
      actorRole: req.dbUser!.role,
      action: 'UPDATE_SCHOOL_SETTINGS',
      entityType: 'school_settings',
      entityId: String(updated[0].id),
      details: req.body,
    });

    broadcastWs('settings:updated', updated[0]);
    res.json(updated[0]);
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Failed to update school settings.' });
  }
});

app.post('/api/academic-years', requireAuth, requireRoles(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const { yearLabel, startDate, endDate, setAsActive } = req.body;
    if (!yearLabel || typeof yearLabel !== 'string') {
      return res.status(400).json({ error: 'Academic year label is required (e.g., 2027-2028).' });
    }
    if (setAsActive) {
      await db.update(academicYears).set({ isActive: false });
    }
    const created = await db
      .insert(academicYears)
      .values({
        yearLabel: yearLabel.trim(),
        isActive: Boolean(setAsActive),
        isArchived: false,
        startDate: startDate || null,
        endDate: endDate || null,
      })
      .returning();

    if (setAsActive) {
      await db.update(schoolSettings).set({ activeAcademicYear: yearLabel.trim(), updatedAt: new Date() });
    }

    broadcastWs('academic_years:updated', created[0]);
    res.status(201).json(created[0]);
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'That academic year already exists.' });
    }
    console.error('Create academic year error:', error);
    res.status(500).json({ error: 'Failed to create academic year.' });
  }
});

app.post(
  '/api/academic-years/:id/activate',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const rows = await db.select().from(academicYears).where(eq(academicYears.id, id)).limit(1);
      if (rows.length === 0) return res.status(404).json({ error: 'Academic year not found.' });

      await db.update(academicYears).set({ isActive: false });
      const updated = await db
        .update(academicYears)
        .set({ isActive: true, isArchived: false })
        .where(eq(academicYears.id, id))
        .returning();
      await db
        .update(schoolSettings)
        .set({ activeAcademicYear: updated[0].yearLabel, updatedAt: new Date() });

      broadcastWs('academic_years:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Activate academic year error:', error);
      res.status(500).json({ error: 'Failed to activate academic year.' });
    }
  },
);

app.post(
  '/api/academic-years/:id/archive',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const rows = await db.select().from(academicYears).where(eq(academicYears.id, id)).limit(1);
      if (rows.length === 0) return res.status(404).json({ error: 'Academic year not found.' });

      const summary = await computeLeaderboard({ academicYear: rows[0].yearLabel });
      const updated = await db
        .update(academicYears)
        .set({
          isArchived: true,
          isActive: false,
          archivedSummary: {
            archivedAt: new Date().toISOString(),
            standings: summary.standings,
          },
        })
        .where(eq(academicYears.id, id))
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'ARCHIVE_ACADEMIC_YEAR',
        entityType: 'academic_year',
        entityId: String(id),
        details: { yearLabel: rows[0].yearLabel },
      });

      broadcastWs('academic_years:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Archive academic year error:', error);
      res.status(500).json({ error: 'Failed to archive academic year.' });
    }
  },
);

// ================= HOUSES =================
app.get('/api/houses', async (_req, res) => {
  try {
    const rows = await db.select().from(houses).orderBy(houses.id);
    res.json(rows);
  } catch (error) {
    console.error('Get houses error:', error);
    res.status(500).json({ error: 'Failed to load houses.' });
  }
});

app.patch(
  '/api/houses/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'coach']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (req.dbUser!.role === 'coach' && req.dbUser!.houseId !== id) {
        return res.status(403).json({ error: 'Coaches can only edit their assigned house.' });
      }
      const existing = await db.select().from(houses).where(eq(houses.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'House not found.' });

      const {
        name,
        motto,
        captainName,
        viceCaptainName,
        coordinatorName,
        coordinatorEmail,
        logoUrl,
      } = req.body;

      const canonicalColors: Record<string, string> = {
        unity: '#2563EB',
        freedom: '#DC2626',
        equality: '#16A34A',
        peace: '#FFFFFF',
      };
      const lockedColorHex = canonicalColors[existing[0].slug] || existing[0].colorHex;

      let nextLogoUrl = existing[0].logoUrl;
      if (logoUrl !== undefined) {
        if (req.dbUser!.role !== 'super_admin') {
          return res.status(403).json({ error: 'Only Super Admin can upload or change official house logos.' });
        }
        if (logoUrl === null || logoUrl === '') {
          nextLogoUrl = null;
        } else if (
          typeof logoUrl === 'string' &&
          (logoUrl.startsWith('data:image/') || logoUrl.startsWith('https://'))
        ) {
          if (logoUrl.length > 4_000_000) {
            return res.status(400).json({ error: 'Logo image is too large (max ~3MB).' });
          }
          nextLogoUrl = logoUrl;
        } else {
          return res.status(400).json({ error: 'Invalid logo image format. Upload PNG, JPG, SVG, or WebP.' });
        }
      }

      const updated = await db
        .update(houses)
        .set({
          name:
            name && (req.dbUser!.role === 'super_admin' || req.dbUser!.role === 'sports_coordinator')
              ? String(name).trim()
              : existing[0].name,
          motto: motto !== undefined ? motto : existing[0].motto,
          captainName: captainName !== undefined ? captainName : existing[0].captainName,
          viceCaptainName:
            viceCaptainName !== undefined ? viceCaptainName : existing[0].viceCaptainName,
          coordinatorName:
            coordinatorName !== undefined ? coordinatorName : existing[0].coordinatorName,
          coordinatorEmail:
            coordinatorEmail !== undefined ? coordinatorEmail : existing[0].coordinatorEmail,
          colorHex: lockedColorHex,
          logoUrl: nextLogoUrl,
          updatedAt: new Date(),
        })
        .where(eq(houses.id, id))
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'UPDATE_HOUSE',
        entityType: 'house',
        entityId: String(id),
        details: { ...req.body, logoUrl: nextLogoUrl ? '[IMAGE_SET]' : null },
      });

      broadcastWs('houses:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Update house error:', error);
      res.status(500).json({ error: 'Failed to update house details.' });
    }
  },
);

// ================= USERS & RBAC =================
app.get(
  '/api/users',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (_req, res) => {
    try {
      const rows = await db.select().from(users).orderBy(users.id);
      res.json(rows);
    } catch (error) {
      console.error('Get users error:', error);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  },
);

app.get('/api/referees', requireAuth, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .where(inArray(users.role, ['referee', 'sports_coordinator', 'super_admin']));
    res.json(rows);
  } catch (error) {
    console.error('Get referees error:', error);
    res.status(500).json({ error: 'Failed to load officials.' });
  }
});

app.patch('/api/users/:id', requireAuth, requireRoles(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { role, houseId, isActive, displayName } = req.body;
    const validRoles: UserRole[] = ['super_admin', 'sports_coordinator', 'coach', 'referee', 'viewer'];
    if (role && !validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role specified.' });
    }
    const existing = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'User not found.' });

    // Prevent super_admin from deactivating or demoting themselves if they are the last super_admin
    if (existing[0].id === req.dbUser!.id && (role && role !== 'super_admin' || isActive === false)) {
      const admins = await db.select().from(users).where(eq(users.role, 'super_admin'));
      if (admins.length <= 1) {
        return res.status(400).json({ error: 'Cannot demote or deactivate the last Super Admin.' });
      }
    }

    const updated = await db
      .update(users)
      .set({
        role: role ?? existing[0].role,
        houseId: houseId !== undefined ? (houseId ? Number(houseId) : null) : existing[0].houseId,
        isActive: isActive !== undefined ? Boolean(isActive) : existing[0].isActive,
        displayName: displayName ?? existing[0].displayName,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    await db.insert(auditLogs).values({
      actorUid: req.dbUser!.uid,
      actorEmail: req.dbUser!.email,
      actorRole: req.dbUser!.role,
      action: 'UPDATE_USER_ROLE',
      entityType: 'user',
      entityId: String(id),
      details: { role, houseId, isActive },
    });

    res.json(updated[0]);
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

// ================= PLAYERS =================
app.get('/api/players', async (_req, res) => {
  try {
    const rows = await db.select().from(players).orderBy(players.name);
    res.json(rows);
  } catch (error) {
    console.error('Get players error:', error);
    res.status(500).json({ error: 'Failed to load players.' });
  }
});

app.get('/api/players/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pRows = await db.select().from(players).where(eq(players.id, id)).limit(1);
    if (pRows.length === 0) return res.status(404).json({ error: 'Player not found.' });

    const [regs, ledger, playerMatches] = await Promise.all([
      db.select().from(eventRegistrations).where(eq(eventRegistrations.playerId, id)),
      db
        .select()
        .from(housePointsLedger)
        .where(and(eq(housePointsLedger.playerId, id), eq(housePointsLedger.isActive, true))),
      db.select().from(matches),
    ]);

    const matchHistory = playerMatches.filter(
      (m) =>
        m.playerAId === id ||
        m.playerBId === id ||
        (m.placements || []).some((pl) => pl.playerId === id),
    );

    res.json({
      player: pRows[0],
      registrations: regs,
      ledger,
      matchHistory,
    });
  } catch (error) {
    console.error('Get player detail error:', error);
    res.status(500).json({ error: 'Failed to load player profile.' });
  }
});

app.post(
  '/api/players',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'coach']),
  async (req: AuthRequest, res) => {
    try {
      const { studentId, name, houseId, className, section, gender, ageGroup } = req.body;
      if (!name || !houseId) {
        return res.status(400).json({ error: 'Player name and house are required.' });
      }
      if (req.dbUser!.role === 'coach' && req.dbUser!.houseId !== Number(houseId)) {
        return res.status(403).json({ error: 'Coaches can only register players for their assigned house.' });
      }

      const resolvedStudentId =
        studentId && String(studentId).trim()
          ? String(studentId).trim()
          : `STU-${Date.now().toString().slice(-6)}`;

      const created = await db
        .insert(players)
        .values({
          studentId: resolvedStudentId,
          name: String(name).trim(),
          houseId: Number(houseId),
          className: className ? String(className).trim() : 'General',
          section: section ? String(section).trim() : 'A',
          gender: gender ? String(gender).trim() : 'Mixed',
          ageGroup: ageGroup ? String(ageGroup).trim() : 'Open',
          isActive: true,
        })
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'CREATE_PLAYER',
        entityType: 'player',
        entityId: String(created[0].id),
        details: { studentId, name, houseId },
      });

      broadcastWs('players:updated', created[0]);
      res.status(201).json(created[0]);
    } catch (error: any) {
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'A student with this Student ID already exists.' });
      }
      console.error('Create player error:', error);
      res.status(500).json({ error: 'Failed to register player.' });
    }
  },
);

app.patch(
  '/api/players/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'coach']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(players).where(eq(players.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Player not found.' });

      if (
        req.dbUser!.role === 'coach' &&
        req.dbUser!.houseId !== existing[0].houseId
      ) {
        return res.status(403).json({ error: 'Coaches can only edit players in their assigned house.' });
      }

      const { studentId, name, houseId, className, section, gender, ageGroup, isActive } = req.body;
      const updated = await db
        .update(players)
        .set({
          studentId: studentId ?? existing[0].studentId,
          name: name ?? existing[0].name,
          houseId: houseId ? Number(houseId) : existing[0].houseId,
          className: className ?? existing[0].className,
          section: section ?? existing[0].section,
          gender: gender ?? existing[0].gender,
          ageGroup: ageGroup ?? existing[0].ageGroup,
          isActive: isActive !== undefined ? Boolean(isActive) : existing[0].isActive,
        })
        .where(eq(players.id, id))
        .returning();

      broadcastWs('players:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Update player error:', error);
      res.status(500).json({ error: 'Failed to update player.' });
    }
  },
);

app.delete(
  '/api/players/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid player ID.' });
      }
      const existing = await db.select().from(players).where(eq(players.id, id)).limit(1);
      if (existing.length === 0) {
        return res.status(404).json({ error: 'Player not found.' });
      }

      await db.transaction(async (tx) => {
        await tx.update(matches).set({ playerAId: null }).where(eq(matches.playerAId, id));
        await tx.update(matches).set({ playerBId: null }).where(eq(matches.playerBId, id));
        await tx.update(matches).set({ winnerPlayerId: null }).where(eq(matches.winnerPlayerId, id));
        await tx.update(matchEvents).set({ playerId: null }).where(eq(matchEvents.playerId, id));
        await tx
          .update(housePointsLedger)
          .set({ playerId: null })
          .where(eq(housePointsLedger.playerId, id));
        await tx.delete(players).where(eq(players.id, id));
        await tx.insert(auditLogs).values({
          actorUid: req.dbUser!.uid,
          actorEmail: req.dbUser!.email,
          actorRole: req.dbUser!.role,
          action: 'DELETE_PLAYER',
          entityType: 'player',
          entityId: String(id),
          details: { name: existing[0].name, studentId: existing[0].studentId },
        });
      });

      broadcastWs('players:updated', { deletedId: id });
      res.json({ ok: true, deletedId: id });
    } catch (error) {
      console.error('Delete player error:', error);
      res.status(500).json({ error: 'Failed to delete player.' });
    }
  },
);

// ================= SPORTS & SCORING RULES =================
app.get('/api/sports', async (_req, res) => {
  try {
    const [sportsRows, rulesRows] = await Promise.all([
      db.select().from(sports).orderBy(sports.name),
      db.select().from(scoringRules),
    ]);
    res.json({ sports: sportsRows, scoringRules: rulesRows });
  } catch (error) {
    console.error('Get sports error:', error);
    res.status(500).json({ error: 'Failed to load sports.' });
  }
});

app.post(
  '/api/sports',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const {
        name,
        sportType,
        sportCategory,
        category,
        environment,
        scoringFormat,
        iconName,
        description,
        ageGroups,
        genderCategories,
        eventConfig,
        isActive,
        defaultRule,
      } = req.body;
      if (!name || !sportType || !category || !scoringFormat) {
        return res.status(400).json({ error: 'Sport name, type, category, and scoring format are required.' });
      }

      const result = await db.transaction(async (tx) => {
        const createdSport = await tx
          .insert(sports)
          .values({
            name: String(name).trim(),
            sportType: String(sportType).trim(),
            sportCategory: sportCategory ? String(sportCategory).trim() : 'Custom Sports',
            category: String(category).trim(),
            environment: environment ? String(environment).trim() : 'Outdoor',
            scoringFormat: String(scoringFormat).trim(),
            iconName: iconName ? String(iconName).trim() : 'Trophy',
            description: description ? String(description).trim() : null,
            ageGroups: Array.isArray(ageGroups) && ageGroups.length > 0 ? ageGroups : ['U-12', 'U-14', 'U-16', 'U-19', 'Open'],
            genderCategories:
              Array.isArray(genderCategories) && genderCategories.length > 0
                ? genderCategories
                : ['Boys', 'Girls', 'Mixed'],
            eventConfig: eventConfig || {
              scorerTemplate: sportType === 'custom' ? 'custom' : String(sportType),
              periodLabel: 'Period',
              periodCount: 2,
              durationMinutes: 30,
              scoreUnit: 'Points',
              statFields: [],
              quickActions: [{ label: '+1 Point', points: 1 }],
            },
            isActive: isActive !== undefined ? Boolean(isActive) : true,
          })
          .returning();

        const ruleDefaults = {
          firstPlacePoints: Number(defaultRule?.firstPlacePoints ?? 10),
          secondPlacePoints: Number(defaultRule?.secondPlacePoints ?? 7),
          thirdPlacePoints: Number(defaultRule?.thirdPlacePoints ?? 5),
          fourthPlacePoints: Number(defaultRule?.fourthPlacePoints ?? 3),
          winPoints: Number(defaultRule?.winPoints ?? 10),
          drawPoints: Number(defaultRule?.drawPoints ?? 5),
          lossPoints: Number(defaultRule?.lossPoints ?? 2),
          participationPoints: Number(defaultRule?.participationPoints ?? 1),
          enableParticipationPoints: defaultRule?.enableParticipationPoints ?? true,
          bonusPoints: Number(defaultRule?.bonusPoints ?? 0),
          penaltyDeduction: Number(defaultRule?.penaltyDeduction ?? 2),
          disqualificationDeduction: Number(defaultRule?.disqualificationDeduction ?? 5),
          tieBreakerRule: defaultRule?.tieBreakerRule || 'shared_points',
        };

        const formats: Array<'individual' | 'team'> =
          category === 'Individual'
            ? ['individual']
            : category === 'Team'
              ? ['team']
              : ['team', 'individual'];

        const createdRules = [];
        for (const fmt of formats) {
          const r = await tx
            .insert(scoringRules)
            .values({
              sportId: createdSport[0].id,
              format: fmt,
              ...ruleDefaults,
            })
            .returning();
          createdRules.push(r[0]);
        }

        await tx.insert(auditLogs).values({
          actorUid: req.dbUser!.uid,
          actorEmail: req.dbUser!.email,
          actorRole: req.dbUser!.role,
          action: 'CREATE_SPORT',
          entityType: 'sport',
          entityId: String(createdSport[0].id),
          details: { name, sportType, sportCategory, category, scoringFormat },
        });

        return { sport: createdSport[0], rules: createdRules };
      });

      broadcastWs('sports:updated', result);
      res.status(201).json(result);
    } catch (error: any) {
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'A sport with this name already exists.' });
      }
      console.error('Create sport error:', error);
      res.status(500).json({ error: 'Failed to create sport.' });
    }
  },
);

app.patch(
  '/api/sports/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(sports).where(eq(sports.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Sport not found.' });

      const {
        name,
        sportType,
        sportCategory,
        category,
        environment,
        scoringFormat,
        iconName,
        description,
        ageGroups,
        genderCategories,
        eventConfig,
        isActive,
      } = req.body;

      const updated = await db
        .update(sports)
        .set({
          name: name !== undefined ? String(name).trim() : existing[0].name,
          sportType: sportType !== undefined ? String(sportType).trim() : existing[0].sportType,
          sportCategory:
            sportCategory !== undefined ? String(sportCategory).trim() : existing[0].sportCategory,
          category: category !== undefined ? String(category).trim() : existing[0].category,
          environment:
            environment !== undefined ? String(environment).trim() : existing[0].environment,
          scoringFormat:
            scoringFormat !== undefined ? String(scoringFormat).trim() : existing[0].scoringFormat,
          iconName: iconName !== undefined ? String(iconName).trim() : existing[0].iconName,
          description:
            description !== undefined
              ? description
                ? String(description).trim()
                : null
              : existing[0].description,
          ageGroups: Array.isArray(ageGroups) ? ageGroups : existing[0].ageGroups,
          genderCategories: Array.isArray(genderCategories)
            ? genderCategories
            : existing[0].genderCategories,
          eventConfig: eventConfig !== undefined ? eventConfig : existing[0].eventConfig,
          isActive: isActive !== undefined ? Boolean(isActive) : existing[0].isActive,
        })
        .where(eq(sports.id, id))
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'UPDATE_SPORT',
        entityType: 'sport',
        entityId: String(id),
        details: { name: updated[0].name, isActive: updated[0].isActive },
      });

      broadcastWs('sports:updated', updated[0]);
      res.json(updated[0]);
    } catch (error: any) {
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'Another sport already uses this name.' });
      }
      console.error('Update sport error:', error);
      res.status(500).json({ error: 'Failed to update sport.' });
    }
  },
);

app.post(
  '/api/sports/bulk-status',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const { sportIds, sportCategory, isActive } = req.body;
      if (isActive === undefined) {
        return res.status(400).json({ error: 'isActive boolean is required.' });
      }
      if (Array.isArray(sportIds) && sportIds.length > 0) {
        await db
          .update(sports)
          .set({ isActive: Boolean(isActive) })
          .where(inArray(sports.id, sportIds.map(Number)));
      } else if (sportCategory) {
        await db
          .update(sports)
          .set({ isActive: Boolean(isActive) })
          .where(eq(sports.sportCategory, String(sportCategory)));
      } else {
        await db.update(sports).set({ isActive: Boolean(isActive) });
      }

      broadcastWs('sports:updated', { bulk: true, isActive: Boolean(isActive) });
      res.json({ ok: true });
    } catch (error) {
      console.error('Bulk sports status error:', error);
      res.status(500).json({ error: 'Failed to update sports status.' });
    }
  },
);

app.delete(
  '/api/sports/:id',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const linkedEvents = await db
        .select({ id: events.id })
        .from(events)
        .where(eq(events.sportId, id))
        .limit(1);
      if (linkedEvents.length > 0) {
        return res.status(409).json({
          error:
            'This sport has scheduled or historical events. Deactivate it instead so historical records are preserved.',
        });
      }
      await db.delete(sports).where(eq(sports.id, id));
      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'DELETE_SPORT',
        entityType: 'sport',
        entityId: String(id),
        details: {},
      });
      broadcastWs('sports:updated', { deletedId: id });
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete sport error:', error);
      res.status(500).json({ error: 'Failed to remove sport.' });
    }
  },
);

app.post(
  '/api/sports/:id/quick-match',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'referee']),
  async (req: AuthRequest, res) => {
    try {
      const sportId = Number(req.params.id);
      const spRows = await db.select().from(sports).where(eq(sports.id, sportId)).limit(1);
      if (spRows.length === 0) return res.status(404).json({ error: 'Sport not found.' });
      const sp = spRows[0];
      if (!sp.isActive) {
        return res.status(400).json({
          error: 'This sport is currently inactive. Activate it in the Sports Directory to start a match.',
        });
      }

      const {
        eventName,
        roundName,
        academicYear,
        ageGroup,
        genderCategory,
        format,
        multiHouse,
        houseAId,
        houseBId,
        playerAName,
        playerBName,
        playerAClass,
        playerBClass,
        scheduledDate,
        scheduledTime,
        venue,
        refereeName,
      } = req.body;

      const allHouses = await db.select().from(houses).orderBy(houses.id);
      const settingsRows = await db.select().from(schoolSettings).limit(1);
      const resolvedYear =
        academicYear && String(academicYear).trim()
          ? String(academicYear).trim()
          : settingsRows[0]?.activeAcademicYear || '2026-2027';

      await db
        .insert(academicYears)
        .values({ yearLabel: resolvedYear, isActive: false, isArchived: false })
        .onConflictDoNothing({ target: academicYears.yearLabel });

      const today = new Date().toISOString().slice(0, 10);
      const nowTime = new Date().toTimeString().slice(0, 5);
      const resolvedDate = scheduledDate ? String(scheduledDate) : today;
      const resolvedTime = scheduledTime ? String(scheduledTime) : nowTime;
      const resolvedVenue = venue && String(venue).trim() ? String(venue).trim() : 'Main Arena';
      const resolvedFormat =
        format === 'individual' || sp.category === 'Individual' ? 'individual' : 'team';
      const isMulti =
        Boolean(multiHouse) ||
        sp.scoringFormat === 'timed_races' ||
        sp.scoringFormat === 'placement';

      const resolvedHouseA = houseAId ? Number(houseAId) : allHouses[0]?.id ?? null;
      const resolvedHouseB = houseBId ? Number(houseBId) : allHouses[1]?.id ?? null;

      if (!isMulti && (!resolvedHouseA || !resolvedHouseB || resolvedHouseA === resolvedHouseB)) {
        return res.status(400).json({ error: 'Please choose two different houses for this match.' });
      }

      const resolvedEventName =
        eventName && String(eventName).trim()
          ? String(eventName).trim()
          : `${sp.name} (${String(ageGroup || 'Open').trim()} ${String(genderCategory || 'Mixed').trim()})`;

      // Reuse matching event in same year & sport if one exists, otherwise create it
      const existingEvs = await db
        .select()
        .from(events)
        .where(
          and(
            eq(events.sportId, sportId),
            eq(events.name, resolvedEventName),
            eq(events.academicYear, resolvedYear),
          ),
        )
        .limit(1);

      let targetEvent = existingEvs[0];
      if (!targetEvent) {
        const matchingRules = await db
          .select()
          .from(scoringRules)
          .where(and(eq(scoringRules.sportId, sportId), eq(scoringRules.format, resolvedFormat)))
          .limit(1);

        const createdEvs = await db
          .insert(events)
          .values({
            name: resolvedEventName,
            sportId,
            academicYear: resolvedYear,
            ageGroup: String(ageGroup || 'Open').trim(),
            genderCategory: String(genderCategory || 'Mixed').trim(),
            format: resolvedFormat,
            tournamentType: isMulti ? 'heats_final' : 'single_event',
            participatingHouseIds: isMulti
              ? allHouses.map((h) => h.id)
              : [resolvedHouseA!, resolvedHouseB!],
            eventDate: resolvedDate,
            eventTime: resolvedTime,
            venue: resolvedVenue,
            status: 'ongoing',
            refereeUserId: req.dbUser!.id,
            refereeName: refereeName ? String(refereeName).trim() : req.dbUser!.displayName,
            scoringRuleId: matchingRules[0]?.id ?? null,
            createdByUid: req.dbUser!.uid,
          })
          .returning();
        targetEvent = createdEvs[0];
      }

      // Optionally create typed players for Side A / Side B
      let resolvedPlayerAId: number | null = null;
      let resolvedPlayerBId: number | null = null;

      if (!isMulti && playerAName && String(playerAName).trim() && resolvedHouseA) {
        const [pA] = await db
          .insert(players)
          .values({
            studentId: `STU-${Date.now().toString().slice(-6)}A`,
            name: String(playerAName).trim(),
            houseId: resolvedHouseA,
            className: playerAClass ? String(playerAClass).trim() : 'General',
            section: 'A',
            gender: String(genderCategory || 'Mixed').trim(),
            ageGroup: String(ageGroup || 'Open').trim(),
            isActive: true,
          })
          .returning();
        resolvedPlayerAId = pA.id;
        await db
          .insert(eventRegistrations)
          .values({
            eventId: targetEvent.id,
            playerId: pA.id,
            houseId: resolvedHouseA,
            checkedIn: true,
            checkedInAt: new Date(),
          })
          .onConflictDoNothing();
      }

      if (!isMulti && playerBName && String(playerBName).trim() && resolvedHouseB) {
        const [pB] = await db
          .insert(players)
          .values({
            studentId: `STU-${Date.now().toString().slice(-6)}B`,
            name: String(playerBName).trim(),
            houseId: resolvedHouseB,
            className: playerBClass ? String(playerBClass).trim() : 'General',
            section: 'A',
            gender: String(genderCategory || 'Mixed').trim(),
            ageGroup: String(ageGroup || 'Open').trim(),
            isActive: true,
          })
          .returning();
        resolvedPlayerBId = pB.id;
        await db
          .insert(eventRegistrations)
          .values({
            eventId: targetEvent.id,
            playerId: pB.id,
            houseId: resolvedHouseB,
            checkedIn: true,
            checkedInAt: new Date(),
          })
          .onConflictDoNothing();
      }

      const existingMatches = await db
        .select()
        .from(matches)
        .where(eq(matches.eventId, targetEvent.id));

      const [createdMatch] = await db
        .insert(matches)
        .values({
          eventId: targetEvent.id,
          matchNumber: existingMatches.length + 1,
          roundName: roundName && String(roundName).trim() ? String(roundName).trim() : 'Match',
          houseAId: isMulti ? null : resolvedHouseA,
          houseBId: isMulti ? null : resolvedHouseB,
          playerAId: resolvedPlayerAId,
          playerBId: resolvedPlayerBId,
          participantHouseIds: isMulti
            ? allHouses.map((h) => h.id)
            : [resolvedHouseA!, resolvedHouseB!],
          scheduledDate: resolvedDate,
          scheduledTime: resolvedTime,
          venue: resolvedVenue,
          status: 'live',
          currentPeriod: sp.sportType === 'cricket' ? 'Innings 1' : sp.scoringFormat === 'sets' ? 'Set 1' : '1st Half',
          refereeUserId: req.dbUser!.id,
          refereeName: refereeName ? String(refereeName).trim() : req.dbUser!.displayName,
        })
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'QUICK_CREATE_MATCH',
        entityType: 'match',
        entityId: String(createdMatch.id),
        details: { sport: sp.name, eventId: targetEvent.id, matchId: createdMatch.id },
      });

      broadcastWs('events:updated', targetEvent);
      broadcastWs('fixtures:updated', createdMatch);
      if (resolvedPlayerAId || resolvedPlayerBId) {
        broadcastWs('players:updated', { eventId: targetEvent.id });
      }

      res.status(201).json({ event: targetEvent, match: createdMatch });
    } catch (error) {
      console.error('Quick match error:', error);
      res.status(500).json({ error: 'Failed to create quick match.' });
    }
  },
);

app.put(
  '/api/scoring-rules',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const {
        sportId,
        format,
        firstPlacePoints,
        secondPlacePoints,
        thirdPlacePoints,
        fourthPlacePoints,
        winPoints,
        drawPoints,
        lossPoints,
        participationPoints,
        enableParticipationPoints,
        bonusPoints,
        penaltyDeduction,
        disqualificationDeduction,
        tieBreakerRule,
      } = req.body;

      if (!sportId || !format) {
        return res.status(400).json({ error: 'sportId and format are required.' });
      }

      const saved = await db
        .insert(scoringRules)
        .values({
          sportId: Number(sportId),
          format: String(format),
          firstPlacePoints: Number(firstPlacePoints ?? 10),
          secondPlacePoints: Number(secondPlacePoints ?? 7),
          thirdPlacePoints: Number(thirdPlacePoints ?? 5),
          fourthPlacePoints: Number(fourthPlacePoints ?? 3),
          winPoints: Number(winPoints ?? 10),
          drawPoints: Number(drawPoints ?? 5),
          lossPoints: Number(lossPoints ?? 2),
          participationPoints: Number(participationPoints ?? 1),
          enableParticipationPoints: Boolean(enableParticipationPoints),
          bonusPoints: Number(bonusPoints ?? 0),
          penaltyDeduction: Number(penaltyDeduction ?? 2),
          disqualificationDeduction: Number(disqualificationDeduction ?? 5),
          tieBreakerRule: tieBreakerRule || 'shared_points',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [scoringRules.sportId, scoringRules.format],
          set: {
            firstPlacePoints: Number(firstPlacePoints ?? 10),
            secondPlacePoints: Number(secondPlacePoints ?? 7),
            thirdPlacePoints: Number(thirdPlacePoints ?? 5),
            fourthPlacePoints: Number(fourthPlacePoints ?? 3),
            winPoints: Number(winPoints ?? 10),
            drawPoints: Number(drawPoints ?? 5),
            lossPoints: Number(lossPoints ?? 2),
            participationPoints: Number(participationPoints ?? 1),
            enableParticipationPoints: Boolean(enableParticipationPoints),
            bonusPoints: Number(bonusPoints ?? 0),
            penaltyDeduction: Number(penaltyDeduction ?? 2),
            disqualificationDeduction: Number(disqualificationDeduction ?? 5),
            tieBreakerRule: tieBreakerRule || 'shared_points',
            updatedAt: new Date(),
          },
        })
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'UPDATE_SCORING_RULE',
        entityType: 'scoring_rule',
        entityId: String(saved[0].id),
        details: req.body,
      });

      broadcastWs('scoring_rules:updated', saved[0]);
      res.json(saved[0]);
    } catch (error) {
      console.error('Save scoring rule error:', error);
      res.status(500).json({ error: 'Failed to save scoring rule.' });
    }
  },
);

// ================= EVENTS & REGISTRATIONS =================
app.get('/api/events', async (_req, res) => {
  try {
    const rows = await db.select().from(events).orderBy(desc(events.eventDate), events.eventTime);
    res.json(rows);
  } catch (error) {
    console.error('Get events error:', error);
    res.status(500).json({ error: 'Failed to load events.' });
  }
});

app.post(
  '/api/events',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const {
        name,
        sportId,
        sportName,
        academicYear,
        ageGroup,
        genderCategory,
        format,
        tournamentType,
        participatingHouseIds,
        eventDate,
        eventTime,
        venue,
        refereeUserId,
        refereeName,
      } = req.body;

      if (
        !name ||
        (!sportId && !sportName) ||
        !Array.isArray(participatingHouseIds) ||
        participatingHouseIds.length < 2 ||
        !eventDate ||
        !eventTime ||
        !venue
      ) {
        return res.status(400).json({
          error: 'Event name, sport, 2+ houses, date, time, and venue are required.',
        });
      }

      let resolvedSportId = sportId ? Number(sportId) : 0;
      if (resolvedSportId) {
        const spCheck = await db.select().from(sports).where(eq(sports.id, resolvedSportId)).limit(1);
        if (spCheck.length === 0) {
          return res.status(404).json({ error: 'Selected sport not found.' });
        }
        if (!spCheck[0].isActive) {
          return res.status(400).json({
            error: 'Inactive sports cannot be used for new event registration. Activate it first in the Sports Directory.',
          });
        }
      }
      if (!resolvedSportId && sportName) {
        const cleanSportName = String(sportName).trim();
        const existingSp = await db
          .select()
          .from(sports)
          .where(eq(sports.name, cleanSportName))
          .limit(1);
        if (existingSp.length > 0) {
          if (!existingSp[0].isActive) {
            return res.status(400).json({
              error: 'This sport exists in the directory as inactive. Activate it first to create events.',
            });
          }
          resolvedSportId = existingSp[0].id;
        } else {
          const [newSp] = await db
            .insert(sports)
            .values({
              name: cleanSportName,
              sportType: 'custom',
              sportCategory: 'Custom Sports',
              category: format === 'individual' ? 'Individual' : 'Team',
              environment: 'Outdoor',
              scoringFormat: tournamentType === 'heats_final' ? 'timed_races' : 'head_to_head',
              iconName: 'Trophy',
              isActive: true,
            })
            .returning();
          resolvedSportId = newSp.id;
        }
      }

      const settingsRows = await db.select().from(schoolSettings).limit(1);
      const activeYear =
        academicYear && String(academicYear).trim()
          ? String(academicYear).trim()
          : settingsRows[0]?.activeAcademicYear || '2026-2027';

      // Ensure typed academic year exists in academic_years table
      await db
        .insert(academicYears)
        .values({
          yearLabel: activeYear,
          isActive: false,
          isArchived: false,
        })
        .onConflictDoNothing({ target: academicYears.yearLabel });

      const matchingRules = await db
        .select()
        .from(scoringRules)
        .where(
          and(
            eq(scoringRules.sportId, resolvedSportId),
            eq(scoringRules.format, format || 'team'),
          ),
        )
        .limit(1);

      let resolvedRefName = refereeName || null;
      if (refereeUserId && !resolvedRefName) {
        const refUser = await db
          .select()
          .from(users)
          .where(eq(users.id, Number(refereeUserId)))
          .limit(1);
        resolvedRefName = refUser[0]?.displayName || null;
      }

      const created = await db
        .insert(events)
        .values({
          name: String(name).trim(),
          sportId: resolvedSportId,
          academicYear: activeYear,
          ageGroup: String(ageGroup || 'Open').trim(),
          genderCategory: String(genderCategory || 'Mixed').trim(),
          format: String(format || 'team'),
          tournamentType: tournamentType || 'knockout',
          participatingHouseIds: participatingHouseIds.map(Number),
          eventDate: String(eventDate),
          eventTime: String(eventTime),
          venue: String(venue).trim(),
          status: 'scheduled',
          refereeUserId: refereeUserId ? Number(refereeUserId) : null,
          refereeName: resolvedRefName,
          scoringRuleId: matchingRules[0]?.id ?? null,
          createdByUid: req.dbUser!.uid,
        })
        .returning();

      await db.insert(notifications).values({
        type: 'announcement',
        title: `New Event Scheduled: ${created[0].name}`,
        message: `${created[0].ageGroup} ${created[0].genderCategory} at ${created[0].venue} on ${created[0].eventDate} ${created[0].eventTime}.`,
        targetRole: 'all',
        relatedEventId: created[0].id,
        createdByUid: req.dbUser!.uid,
      });

      await db.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'CREATE_EVENT',
        entityType: 'event',
        entityId: String(created[0].id),
        details: { name, sportId, eventDate, venue },
      });

      broadcastWs('events:updated', created[0]);
      res.status(201).json(created[0]);
    } catch (error) {
      console.error('Create event error:', error);
      res.status(500).json({ error: 'Failed to create event.' });
    }
  },
);

app.patch(
  '/api/events/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(events).where(eq(events.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Event not found.' });

      const {
        name,
        eventDate,
        eventTime,
        venue,
        status,
        refereeUserId,
        refereeName,
        tournamentType,
        participatingHouseIds,
      } = req.body;

      let resolvedRefName = refereeName !== undefined ? refereeName : existing[0].refereeName;
      if (refereeUserId && !refereeName) {
        const refUser = await db
          .select()
          .from(users)
          .where(eq(users.id, Number(refereeUserId)))
          .limit(1);
        resolvedRefName = refUser[0]?.displayName || resolvedRefName;
      }

      const updated = await db
        .update(events)
        .set({
          name: name ?? existing[0].name,
          eventDate: eventDate ?? existing[0].eventDate,
          eventTime: eventTime ?? existing[0].eventTime,
          venue: venue ?? existing[0].venue,
          status: status ?? existing[0].status,
          tournamentType: tournamentType ?? existing[0].tournamentType,
          participatingHouseIds: participatingHouseIds ?? existing[0].participatingHouseIds,
          refereeUserId:
            refereeUserId !== undefined
              ? refereeUserId
                ? Number(refereeUserId)
                : null
              : existing[0].refereeUserId,
          refereeName: resolvedRefName,
        })
        .where(eq(events.id, id))
        .returning();

      broadcastWs('events:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Update event error:', error);
      res.status(500).json({ error: 'Failed to update event.' });
    }
  },
);

app.post(
  '/api/events/:id/registrations',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'coach']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const { playerId, teamLabel } = req.body;
      if (!playerId) return res.status(400).json({ error: 'playerId is required.' });

      const [evRows, pRows] = await Promise.all([
        db.select().from(events).where(eq(events.id, eventId)).limit(1),
        db.select().from(players).where(eq(players.id, Number(playerId))).limit(1),
      ]);
      if (evRows.length === 0) return res.status(404).json({ error: 'Event not found.' });
      if (pRows.length === 0) return res.status(404).json({ error: 'Player not found.' });

      const player = pRows[0];
      if (req.dbUser!.role === 'coach' && req.dbUser!.houseId !== player.houseId) {
        return res.status(403).json({ error: 'Coaches can only register players from their assigned house.' });
      }

      const created = await db
        .insert(eventRegistrations)
        .values({
          eventId,
          playerId: player.id,
          houseId: player.houseId,
          teamLabel: teamLabel || null,
          checkedIn: false,
        })
        .returning();

      await db.insert(notifications).values({
        type: 'registration',
        title: `Player Registered: ${player.name}`,
        message: `${player.name} (${player.studentId}) registered for ${evRows[0].name}.`,
        targetRole: 'all',
        relatedEventId: eventId,
        createdByUid: req.dbUser!.uid,
      });

      broadcastWs('registrations:updated', created[0]);
      res.status(201).json(created[0]);
    } catch (error: any) {
      if (error?.code === '23505') {
        return res.status(409).json({ error: 'This player is already registered for this event.' });
      }
      console.error('Register player error:', error);
      res.status(500).json({ error: 'Failed to register player for event.' });
    }
  },
);

app.post(
  '/api/events/:id/check-in',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'referee']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const { studentId, playerId } = req.body;
      let targetPlayerId = playerId ? Number(playerId) : null;

      if (!targetPlayerId && studentId) {
        const pRows = await db
          .select()
          .from(players)
          .where(eq(players.studentId, String(studentId).trim()))
          .limit(1);
        if (pRows.length === 0) {
          return res.status(404).json({ error: 'No player matches that Student ID.' });
        }
        targetPlayerId = pRows[0].id;
      }

      if (!targetPlayerId) {
        return res.status(400).json({ error: 'studentId or playerId is required.' });
      }

      const updated = await db
        .update(eventRegistrations)
        .set({ checkedIn: true, checkedInAt: new Date() })
        .where(
          and(
            eq(eventRegistrations.eventId, eventId),
            eq(eventRegistrations.playerId, targetPlayerId),
          ),
        )
        .returning();

      if (updated.length === 0) {
        return res.status(404).json({ error: 'Player is not registered for this event.' });
      }

      broadcastWs('registrations:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Check-in error:', error);
      res.status(500).json({ error: 'Failed to check in participant.' });
    }
  },
);

app.delete(
  '/api/events/:id/registrations/:regId',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'coach']),
  async (req: AuthRequest, res) => {
    try {
      const regId = Number(req.params.regId);
      const existing = await db
        .select()
        .from(eventRegistrations)
        .where(eq(eventRegistrations.id, regId))
        .limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Registration not found.' });

      if (req.dbUser!.role === 'coach' && req.dbUser!.houseId !== existing[0].houseId) {
        return res.status(403).json({ error: 'Cannot remove registrations from another house.' });
      }

      await db.delete(eventRegistrations).where(eq(eventRegistrations.id, regId));
      broadcastWs('registrations:updated', { deletedId: regId });
      res.json({ ok: true });
    } catch (error) {
      console.error('Remove registration error:', error);
      res.status(500).json({ error: 'Failed to remove registration.' });
    }
  },
);

// ================= FIXTURES & MATCHES =================
app.post(
  '/api/events/:id/generate-fixtures',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const created = await generateFixturesForEvent(eventId, {
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      broadcastWs('fixtures:updated', { eventId, matches: created });
      res.status(201).json(created);
    } catch (error: any) {
      const msg = error?.message || 'Failed to generate fixtures.';
      if (msg.startsWith('NOT_FOUND:')) return res.status(404).json({ error: msg.slice(10) });
      if (msg.startsWith('CONFLICT:')) return res.status(409).json({ error: msg.slice(9) });
      if (msg.startsWith('BAD_REQUEST:')) return res.status(400).json({ error: msg.slice(12) });
      console.error('Generate fixtures error:', error);
      res.status(500).json({ error: 'Failed to generate fixtures.' });
    }
  },
);

app.post(
  '/api/matches',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const {
        eventId,
        roundName,
        houseAId,
        houseBId,
        playerAId,
        playerBId,
        participantHouseIds,
        scheduledDate,
        scheduledTime,
        venue,
        refereeUserId,
        refereeName,
        ignoreConflict,
      } = req.body;

      if (!eventId || !roundName || !scheduledDate || !scheduledTime || !venue) {
        return res.status(400).json({ error: 'Event, round, date, time, and venue are required.' });
      }

      const conflicts = await checkVenueConflict({ venue, scheduledDate, scheduledTime });
      if (conflicts.length > 0 && !ignoreConflict) {
        return res.status(409).json({
          error: `Venue scheduling conflict: ${venue} already has ${conflicts.length} match(es) at ${scheduledDate} ${scheduledTime}.`,
          conflicts,
        });
      }

      const existingMatches = await db
        .select()
        .from(matches)
        .where(eq(matches.eventId, Number(eventId)));

      let resolvedRefName = refereeName || null;
      if (refereeUserId && !resolvedRefName) {
        const refUser = await db
          .select()
          .from(users)
          .where(eq(users.id, Number(refereeUserId)))
          .limit(1);
        resolvedRefName = refUser[0]?.displayName || null;
      }

      const created = await db
        .insert(matches)
        .values({
          eventId: Number(eventId),
          matchNumber: existingMatches.length + 1,
          roundName: String(roundName),
          houseAId: houseAId ? Number(houseAId) : null,
          houseBId: houseBId ? Number(houseBId) : null,
          playerAId: playerAId ? Number(playerAId) : null,
          playerBId: playerBId ? Number(playerBId) : null,
          participantHouseIds: Array.isArray(participantHouseIds)
            ? participantHouseIds.map(Number)
            : [houseAId, houseBId].filter(Boolean).map(Number),
          scheduledDate: String(scheduledDate),
          scheduledTime: String(scheduledTime),
          venue: String(venue),
          status: 'upcoming',
          refereeUserId: refereeUserId ? Number(refereeUserId) : null,
          refereeName: resolvedRefName,
        })
        .returning();

      broadcastWs('fixtures:updated', created[0]);
      res.status(201).json(created[0]);
    } catch (error) {
      console.error('Create match error:', error);
      res.status(500).json({ error: 'Failed to create match.' });
    }
  },
);

app.get('/api/matches/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [mRows, evRows, corrRows] = await Promise.all([
      db.select().from(matches).where(eq(matches.id, id)).limit(1),
      db.select().from(matchEvents).where(eq(matchEvents.matchId, id)).orderBy(desc(matchEvents.createdAt)),
      db
        .select()
        .from(scoreCorrectionLogs)
        .where(eq(scoreCorrectionLogs.matchId, id))
        .orderBy(desc(scoreCorrectionLogs.createdAt)),
    ]);
    if (mRows.length === 0) return res.status(404).json({ error: 'Match not found.' });
    res.json({ match: mRows[0], matchEvents: evRows, corrections: corrRows });
  } catch (error) {
    console.error('Get match detail error:', error);
    res.status(500).json({ error: 'Failed to load match details.' });
  }
});

app.patch(
  '/api/matches/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Match not found.' });

      const {
        scheduledDate,
        scheduledTime,
        venue,
        status,
        refereeUserId,
        refereeName,
        houseAId,
        houseBId,
        playerAId,
        playerBId,
        ignoreConflict,
      } = req.body;

      const nextVenue = venue ?? existing[0].venue;
      const nextDate = scheduledDate ?? existing[0].scheduledDate;
      const nextTime = scheduledTime ?? existing[0].scheduledTime;

      if (venue || scheduledDate || scheduledTime) {
        const conflicts = await checkVenueConflict({
          venue: nextVenue,
          scheduledDate: nextDate,
          scheduledTime: nextTime,
          excludeMatchId: id,
        });
        if (conflicts.length > 0 && !ignoreConflict) {
          return res.status(409).json({
            error: `Venue conflict detected at ${nextVenue} on ${nextDate} ${nextTime}.`,
            conflicts,
          });
        }
      }

      let resolvedRefName = refereeName !== undefined ? refereeName : existing[0].refereeName;
      if (refereeUserId && !refereeName) {
        const refUser = await db
          .select()
          .from(users)
          .where(eq(users.id, Number(refereeUserId)))
          .limit(1);
        resolvedRefName = refUser[0]?.displayName || resolvedRefName;
      }

      const scheduleChanged =
        (scheduledDate && scheduledDate !== existing[0].scheduledDate) ||
        (scheduledTime && scheduledTime !== existing[0].scheduledTime) ||
        (venue && venue !== existing[0].venue) ||
        status === 'postponed';

      const updated = await db
        .update(matches)
        .set({
          scheduledDate: nextDate,
          scheduledTime: nextTime,
          venue: nextVenue,
          status: status ?? existing[0].status,
          refereeUserId:
            refereeUserId !== undefined
              ? refereeUserId
                ? Number(refereeUserId)
                : null
              : existing[0].refereeUserId,
          refereeName: resolvedRefName,
          houseAId: houseAId !== undefined ? (houseAId ? Number(houseAId) : null) : existing[0].houseAId,
          houseBId: houseBId !== undefined ? (houseBId ? Number(houseBId) : null) : existing[0].houseBId,
          playerAId:
            playerAId !== undefined ? (playerAId ? Number(playerAId) : null) : existing[0].playerAId,
          playerBId:
            playerBId !== undefined ? (playerBId ? Number(playerBId) : null) : existing[0].playerBId,
        })
        .where(eq(matches.id, id))
        .returning();

      if (scheduleChanged) {
        await db.insert(notifications).values({
          type: 'schedule_change',
          title: `Schedule Updated: Match #${updated[0].matchNumber}`,
          message:
            status === 'postponed'
              ? `Match #${updated[0].matchNumber} (${updated[0].roundName}) has been postponed.`
              : `Match #${updated[0].matchNumber} rescheduled to ${nextDate} ${nextTime} at ${nextVenue}.`,
          targetRole: 'all',
          relatedEventId: updated[0].eventId,
          relatedMatchId: updated[0].id,
          createdByUid: req.dbUser!.uid,
        });
      }

      broadcastWs('fixtures:updated', updated[0]);
      res.json(updated[0]);
    } catch (error) {
      console.error('Update match error:', error);
      res.status(500).json({ error: 'Failed to update match.' });
    }
  },
);

app.delete(
  '/api/matches/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid match ID.' });
      }
      const existing = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Match not found.' });

      await db.transaction(async (tx) => {
        await tx.delete(notifications).where(eq(notifications.relatedMatchId, id));
        await tx.delete(matches).where(eq(matches.id, id));
        await tx.insert(auditLogs).values({
          actorUid: req.dbUser!.uid,
          actorEmail: req.dbUser!.email,
          actorRole: req.dbUser!.role,
          action: 'DELETE_MATCH',
          entityType: 'match',
          entityId: String(id),
          details: {
            eventId: existing[0].eventId,
            matchNumber: existing[0].matchNumber,
            roundName: existing[0].roundName,
          },
        });
      });

      broadcastWs('fixtures:updated', { deletedId: id });
      broadcastWs('leaderboard:updated', {});
      res.json({ ok: true, deletedId: id });
    } catch (error) {
      console.error('Delete match error:', error);
      res.status(500).json({ error: 'Failed to delete match.' });
    }
  },
);

app.delete(
  '/api/events/:id',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid event ID.' });
      }
      const existing = await db.select().from(events).where(eq(events.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Event not found.' });

      await db.transaction(async (tx) => {
        await tx.delete(notifications).where(eq(notifications.relatedEventId, id));
        await tx.delete(events).where(eq(events.id, id));
        await tx.insert(auditLogs).values({
          actorUid: req.dbUser!.uid,
          actorEmail: req.dbUser!.email,
          actorRole: req.dbUser!.role,
          action: 'DELETE_EVENT',
          entityType: 'event',
          entityId: String(id),
          details: { name: existing[0].name, academicYear: existing[0].academicYear },
        });
      });

      broadcastWs('events:updated', { deletedId: id });
      broadcastWs('leaderboard:updated', {});
      res.json({ ok: true, deletedId: id });
    } catch (error) {
      console.error('Delete event error:', error);
      res.status(500).json({ error: 'Failed to delete event.' });
    }
  },
);

// ================= LIVE MATCH SCORING, SUBMISSION & APPROVAL =================
app.post(
  '/api/matches/:id/live-update',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'referee']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existingRows = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
      if (existingRows.length === 0) return res.status(404).json({ error: 'Match not found.' });
      const existing = existingRows[0];

      if (existing.status === 'approved') {
        return res.status(403).json({
          error: 'Approved results cannot be modified from live scoring. Only a Super Admin can perform a logged Score Correction.',
        });
      }

      if (
        req.dbUser!.role === 'referee' &&
        existing.refereeUserId &&
        existing.refereeUserId !== req.dbUser!.id
      ) {
        return res.status(403).json({
          error: 'You are not the assigned referee for this match.',
        });
      }

      const {
        scoreA,
        scoreB,
        currentPeriod,
        timerSeconds,
        timerRunning,
        sportState,
        placements,
        status,
        logEvent,
      } = req.body;

      const updatedRows = await db
        .update(matches)
        .set({
          scoreA: scoreA !== undefined ? Number(scoreA) : existing.scoreA,
          scoreB: scoreB !== undefined ? Number(scoreB) : existing.scoreB,
          currentPeriod: currentPeriod !== undefined ? String(currentPeriod) : existing.currentPeriod,
          timerSeconds: timerSeconds !== undefined ? Number(timerSeconds) : existing.timerSeconds,
          timerRunning: timerRunning !== undefined ? Boolean(timerRunning) : existing.timerRunning,
          timerUpdatedAt: new Date(),
          sportState: sportState !== undefined ? sportState : existing.sportState,
          placements: placements !== undefined ? placements : existing.placements,
          status: status || (existing.status === 'upcoming' ? 'live' : existing.status),
        })
        .where(eq(matches.id, id))
        .returning();

      let createdEvent = null;
      if (logEvent && logEvent.description) {
        const insertedEv = await db
          .insert(matchEvents)
          .values({
            matchId: id,
            eventType: logEvent.eventType || 'score',
            houseId: logEvent.houseId ? Number(logEvent.houseId) : null,
            playerId: logEvent.playerId ? Number(logEvent.playerId) : null,
            period: String(currentPeriod ?? existing.currentPeriod),
            matchClock: logEvent.matchClock || null,
            pointsDelta: Number(logEvent.pointsDelta || 0),
            description: String(logEvent.description),
            recordedByUid: req.dbUser!.uid,
          })
          .returning();
        createdEvent = insertedEv[0];
      }

      // Ensure parent event shows ongoing if match goes live
      if (updatedRows[0].status === 'live') {
        await db
          .update(events)
          .set({ status: 'ongoing' })
          .where(and(eq(events.id, existing.eventId), eq(events.status, 'scheduled')));
      }

      broadcastWs('match:live', { match: updatedRows[0], matchEvent: createdEvent });
      res.json({ match: updatedRows[0], matchEvent: createdEvent });
    } catch (error) {
      console.error('Live score update error:', error);
      res.status(500).json({ error: 'Failed to update live match score.' });
    }
  },
);

app.post(
  '/api/matches/:id/submit',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator', 'referee']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const result = await db.transaction(async (tx) => {
        const rows = await tx.select().from(matches).where(eq(matches.id, id)).for('update');
        if (rows.length === 0) throw new Error('NOT_FOUND:Match not found.');
        const match = rows[0];

        if (match.status === 'approved') {
          throw new Error('CONFLICT:Match result is already approved.');
        }
        if (match.status === 'submitted' && req.dbUser!.role === 'referee') {
          throw new Error('CONFLICT:Result already submitted for approval.');
        }
        if (
          req.dbUser!.role === 'referee' &&
          match.refereeUserId &&
          match.refereeUserId !== req.dbUser!.id
        ) {
          throw new Error('FORBIDDEN:You are not the assigned referee for this match.');
        }

        const { scoreA, scoreB, winnerHouseId, winnerPlayerId, isDraw, placements, sportState, notes } =
          req.body;

        const updated = await tx
          .update(matches)
          .set({
            status: 'submitted',
            scoreA: scoreA !== undefined ? Number(scoreA) : match.scoreA,
            scoreB: scoreB !== undefined ? Number(scoreB) : match.scoreB,
            winnerHouseId: winnerHouseId !== undefined ? winnerHouseId : match.winnerHouseId,
            winnerPlayerId: winnerPlayerId !== undefined ? winnerPlayerId : match.winnerPlayerId,
            isDraw: Boolean(isDraw),
            placements: placements ?? match.placements,
            sportState: sportState ?? match.sportState,
            notes: notes ?? match.notes,
            timerRunning: false,
            submittedByUid: req.dbUser!.uid,
            submittedAt: new Date(),
          })
          .where(eq(matches.id, id))
          .returning();

        await tx.insert(auditLogs).values({
          actorUid: req.dbUser!.uid,
          actorEmail: req.dbUser!.email,
          actorRole: req.dbUser!.role,
          action: 'SUBMIT_MATCH_RESULT',
          entityType: 'match',
          entityId: String(id),
          details: { scoreA: updated[0].scoreA, scoreB: updated[0].scoreB, placements: updated[0].placements },
        });

        await tx.insert(notifications).values({
          type: 'upcoming_match',
          title: `Result Submitted for Approval`,
          message: `Match #${match.matchNumber} (${match.roundName}) score was submitted by ${req.dbUser!.displayName}.`,
          targetRole: 'super_admin',
          relatedEventId: match.eventId,
          relatedMatchId: match.id,
          createdByUid: req.dbUser!.uid,
        });

        return updated[0];
      });

      broadcastWs('match:submitted', result);
      res.json(result);
    } catch (error: any) {
      const msg = error?.message || 'Failed to submit result.';
      if (msg.startsWith('NOT_FOUND:')) return res.status(404).json({ error: msg.slice(10) });
      if (msg.startsWith('CONFLICT:')) return res.status(409).json({ error: msg.slice(9) });
      if (msg.startsWith('FORBIDDEN:')) return res.status(403).json({ error: msg.slice(10) });
      console.error('Submit match error:', error);
      res.status(500).json({ error: 'Failed to submit match result.' });
    }
  },
);

app.post(
  '/api/matches/:id/approve',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { scoreA, scoreB, winnerHouseId, winnerPlayerId, isDraw, placements, sportState, notes } =
        req.body;

      const existing = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
      if (existing.length === 0) return res.status(404).json({ error: 'Match not found.' });

      const result = await approveMatchAndAwardPoints({
        matchId: id,
        actorUid: req.dbUser!.uid,
        actorName: req.dbUser!.displayName,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        scoreA: scoreA !== undefined ? Number(scoreA) : existing[0].scoreA,
        scoreB: scoreB !== undefined ? Number(scoreB) : existing[0].scoreB,
        winnerHouseId: winnerHouseId !== undefined ? winnerHouseId : existing[0].winnerHouseId,
        winnerPlayerId: winnerPlayerId !== undefined ? winnerPlayerId : existing[0].winnerPlayerId,
        isDraw: isDraw !== undefined ? Boolean(isDraw) : existing[0].isDraw,
        placements: placements ?? existing[0].placements ?? [],
        sportState: sportState ?? existing[0].sportState,
        notes,
      });

      const leaderboard = await computeLeaderboard();
      broadcastWs('match:approved', { ...result, leaderboard });
      res.json({ ...result, leaderboard });
    } catch (error: any) {
      const msg = error?.message || 'Failed to approve match result.';
      if (msg.startsWith('NOT_FOUND:')) return res.status(404).json({ error: msg.slice(10) });
      if (msg.startsWith('CONFLICT:')) return res.status(409).json({ error: msg.slice(9) });
      console.error('Approve match error:', error);
      res.status(500).json({ error: 'Failed to approve match result.' });
    }
  },
);

app.post(
  '/api/matches/:id/correct',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { scoreA, scoreB, winnerHouseId, winnerPlayerId, isDraw, placements, sportState, notes, reason } =
        req.body;

      const result = await correctApprovedMatch({
        matchId: id,
        actorUid: req.dbUser!.uid,
        actorName: req.dbUser!.displayName,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        scoreA: Number(scoreA ?? 0),
        scoreB: Number(scoreB ?? 0),
        winnerHouseId: winnerHouseId ?? null,
        winnerPlayerId: winnerPlayerId ?? null,
        isDraw: Boolean(isDraw),
        placements: placements ?? [],
        sportState,
        notes,
        reason: String(reason || ''),
      });

      const leaderboard = await computeLeaderboard();
      broadcastWs('match:corrected', { ...result, leaderboard });
      res.json({ ...result, leaderboard });
    } catch (error: any) {
      const msg = error?.message || 'Failed to correct match score.';
      if (msg.startsWith('BAD_REQUEST:')) return res.status(400).json({ error: msg.slice(12) });
      if (msg.startsWith('NOT_FOUND:')) return res.status(404).json({ error: msg.slice(10) });
      console.error('Correct match error:', error);
      res.status(500).json({ error: 'Failed to correct match score.' });
    }
  },
);

// ================= LEADERBOARD, ANALYTICS & LOGS =================
app.get('/api/leaderboard', async (req, res) => {
  try {
    const academicYear =
      typeof req.query.academicYear === 'string' && req.query.academicYear
        ? req.query.academicYear
        : undefined;
    const sportId = req.query.sportId ? Number(req.query.sportId) : undefined;
    const eventId = req.query.eventId ? Number(req.query.eventId) : undefined;
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;

    const data = await computeLeaderboard({ academicYear, sportId, eventId, date });
    res.json(data);
  } catch (error) {
    console.error('Leaderboard query error:', error);
    res.status(500).json({ error: 'Failed to calculate leaderboard.' });
  }
});

app.get('/api/audit-logs', requireAuth, requireRoles(['super_admin', 'sports_coordinator']), async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(200);
    res.json(rows);
  } catch (error) {
    console.error('Audit logs error:', error);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

// ================= NOTIFICATIONS =================
app.post(
  '/api/notifications',
  requireAuth,
  requireRoles(['super_admin', 'sports_coordinator']),
  async (req: AuthRequest, res) => {
    try {
      const { type, title, message, targetRole } = req.body;
      if (!title || !message) {
        return res.status(400).json({ error: 'Notification title and message are required.' });
      }
      const created = await db
        .insert(notifications)
        .values({
          type: type || 'announcement',
          title: String(title).trim(),
          message: String(message).trim(),
          targetRole: targetRole || 'all',
          createdByUid: req.dbUser!.uid,
        })
        .returning();

      broadcastWs('notification:created', created[0]);
      res.status(201).json(created[0]);
    } catch (error) {
      console.error('Create notification error:', error);
      res.status(500).json({ error: 'Failed to publish announcement.' });
    }
  },
);

app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .insert(notificationReads)
      .values({ notificationId: id, userUid: req.dbUser!.uid })
      .onConflictDoNothing();
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

// ================= BACKUP & RESTORE =================
app.get('/api/admin/backup', requireAuth, requireRoles(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const [
      settingsRows,
      yearsRows,
      housesRows,
      playersRows,
      sportsRows,
      rulesRows,
      eventsRows,
      regsRows,
      matchesRows,
      ledgerRows,
    ] = await Promise.all([
      db.select().from(schoolSettings),
      db.select().from(academicYears),
      db.select().from(houses),
      db.select().from(players),
      db.select().from(sports),
      db.select().from(scoringRules),
      db.select().from(events),
      db.select().from(eventRegistrations),
      db.select().from(matches),
      db.select().from(housePointsLedger),
    ]);

    await db.insert(auditLogs).values({
      actorUid: req.dbUser!.uid,
      actorEmail: req.dbUser!.email,
      actorRole: req.dbUser!.role,
      action: 'EXPORT_BACKUP',
      entityType: 'system',
      details: { exportedAt: new Date().toISOString() },
    });

    res.json({
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        schoolSettings: settingsRows,
        academicYears: yearsRows,
        houses: housesRows,
        players: playersRows,
        sports: sportsRows,
        scoringRules: rulesRows,
        events: eventsRows,
        eventRegistrations: regsRows,
        matches: matchesRows,
        housePointsLedger: ledgerRows,
      },
    });
  } catch (error) {
    console.error('Backup export error:', error);
    res.status(500).json({ error: 'Failed to create backup snapshot.' });
  }
});

app.post('/api/admin/restore', requireAuth, requireRoles(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const payload = req.body?.data;
    if (!payload || !Array.isArray(payload.houses) || !Array.isArray(payload.sports)) {
      return res.status(400).json({ error: 'Invalid backup file format.' });
    }

    await db.transaction(async (tx) => {
      // Update houses metadata safely without wiping foreign-keyed rows unnecessarily
      for (const h of payload.houses) {
        await tx
          .update(houses)
          .set({
            motto: h.motto ?? null,
            captainName: h.captainName ?? null,
            viceCaptainName: h.viceCaptainName ?? null,
            coordinatorName: h.coordinatorName ?? null,
            coordinatorEmail: h.coordinatorEmail ?? null,
            colorHex: h.colorHex,
            updatedAt: new Date(),
          })
          .where(eq(houses.slug, h.slug));
      }

      if (Array.isArray(payload.schoolSettings) && payload.schoolSettings[0]) {
        const s = payload.schoolSettings[0];
        await tx.update(schoolSettings).set({
          schoolName: s.schoolName,
          competitionTitle: s.competitionTitle,
          primaryColor: s.primaryColor,
          activeAcademicYear: s.activeAcademicYear,
          tieBreakerOrder: s.tieBreakerOrder,
          updatedAt: new Date(),
        });
      }

      await tx.insert(auditLogs).values({
        actorUid: req.dbUser!.uid,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: 'RESTORE_BACKUP_METADATA',
        entityType: 'system',
        details: { restoredAt: new Date().toISOString() },
      });
    });

    broadcastWs('settings:updated', {});
    res.json({ ok: true, message: 'Backup settings and house configurations restored.' });
  } catch (error) {
    console.error('Restore backup error:', error);
    res.status(500).json({ error: 'Failed to restore backup.' });
  }
});

app.post(
  '/api/admin/delete-data',
  requireAuth,
  requireRoles(['super_admin']),
  async (req: AuthRequest, res) => {
    try {
      const { scope, confirmText, academicYear } = req.body || {};
      const validScopes = [
        'matches_and_scores',
        'events_and_matches',
        'players',
        'academic_year',
        'all_competition_data',
      ] as const;

      if (!validScopes.includes(scope)) {
        return res.status(400).json({ error: 'Invalid deletion scope selected.' });
      }
      if (String(confirmText || '').trim().toUpperCase() !== 'DELETE') {
        return res.status(400).json({ error: 'Type DELETE in confirmation field to proceed.' });
      }
      if (scope === 'academic_year' && !String(academicYear || '').trim()) {
        return res.status(400).json({ error: 'Please select an academic year to delete.' });
      }

      let message = 'Selected data deleted.';

      await db.transaction(async (tx) => {
        if (scope === 'matches_and_scores') {
          await tx.delete(housePointsLedger);
          await tx.delete(scoreCorrectionLogs);
          await tx.delete(matchEvents);
          await tx.delete(matches);
          await tx.delete(notifications);
          await tx.update(events).set({ status: 'scheduled' });
          message = 'All match fixtures, live scores, and house points ledger entries deleted.';
        } else if (scope === 'events_and_matches') {
          await tx.delete(housePointsLedger);
          await tx.delete(scoreCorrectionLogs);
          await tx.delete(matchEvents);
          await tx.delete(matches);
          await tx.delete(eventRegistrations);
          await tx.delete(events);
          await tx.delete(notifications);
          message = 'All events, registrations, matches, and scores deleted.';
        } else if (scope === 'players') {
          await tx.delete(eventRegistrations);
          await tx.update(matches).set({ playerAId: null, playerBId: null, winnerPlayerId: null });
          await tx.update(matchEvents).set({ playerId: null });
          await tx.update(housePointsLedger).set({ playerId: null });
          await tx.delete(players);
          message = 'All student player profiles and event registrations deleted.';
        } else if (scope === 'academic_year') {
          const yearStr = String(academicYear).trim();
          const yearEvents = await tx
            .select({ id: events.id })
            .from(events)
            .where(eq(events.academicYear, yearStr));
          const evIds = yearEvents.map((e) => e.id);
          await tx.delete(housePointsLedger).where(eq(housePointsLedger.academicYear, yearStr));
          if (evIds.length > 0) {
            await tx.delete(notifications).where(inArray(notifications.relatedEventId, evIds));
            await tx.delete(events).where(inArray(events.id, evIds));
          }
          await tx
            .update(academicYears)
            .set({ isArchived: false, archivedSummary: null })
            .where(eq(academicYears.yearLabel, yearStr));
          message = `Deleted all events, matches, and points for academic year ${yearStr}.`;
        } else if (scope === 'all_competition_data') {
          await tx.delete(housePointsLedger);
          await tx.delete(scoreCorrectionLogs);
          await tx.delete(matchEvents);
          await tx.delete(matches);
          await tx.delete(eventRegistrations);
          await tx.delete(events);
          await tx.delete(players);
          await tx.delete(notifications);
          await tx.update(academicYears).set({ isArchived: false, archivedSummary: null });
          message =
            'All competition data (events, matches, players, and points) has been deleted. Houses, sports directory, and accounts remain intact.';
        }

        await tx.insert(auditLogs).values({
          actorUid: req.dbUser!.uid,
          actorEmail: req.dbUser!.email,
          actorRole: req.dbUser!.role,
          action: 'PURGE_COMPETITION_DATA',
          entityType: 'system',
          entityId: scope,
          details: { scope, academicYear: academicYear || null },
        });
      });

      broadcastWs('settings:updated', { purgedScope: scope });
      broadcastWs('leaderboard:updated', {});
      res.json({ ok: true, message });
    } catch (error) {
      console.error('Delete competition data error:', error);
      res.status(500).json({ error: 'Failed to delete selected data.' });
    }
  },
);

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`InterLeague server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export { app };
export default app;
