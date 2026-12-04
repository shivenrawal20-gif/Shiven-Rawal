import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  eventRegistrations,
  events,
  housePointsLedger,
  houses,
  matches,
  MatchPlacementEntry,
  notifications,
  players,
  schoolSettings,
  scoreCorrectionLogs,
  scoringRules,
  sports,
} from '../db/schema.ts';

export interface LedgerDraftEntry {
  houseId: number;
  playerId: number | null;
  placement: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  outcome: string;
  basePoints: number;
  bonusPoints: number;
  penaltyPoints: number;
  totalPoints: number;
}

export interface ApproveMatchPayload {
  matchId: number;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  scoreA: number;
  scoreB: number;
  winnerHouseId?: number | null;
  winnerPlayerId?: number | null;
  isDraw?: boolean;
  placements?: MatchPlacementEntry[];
  sportState?: Record<string, unknown>;
  notes?: string;
}

export interface CorrectMatchPayload extends ApproveMatchPayload {
  reason: string;
}

function getPlacementBasePoints(
  rank: number,
  rule: typeof scoringRules.$inferSelect,
): number {
  if (rank === 1) return rule.firstPlacePoints;
  if (rank === 2) return rule.secondPlacePoints;
  if (rank === 3) return rule.thirdPlacePoints;
  if (rank === 4) return rule.fourthPlacePoints;
  return 0;
}

function getMedalForRank(rank: number): 'gold' | 'silver' | 'bronze' | null {
  if (rank === 1) return 'gold';
  if (rank === 2) return 'silver';
  if (rank === 3) return 'bronze';
  return null;
}

export function computeLedgerEntriesForMatch(
  match: typeof matches.$inferSelect,
  event: typeof events.$inferSelect,
  rule: typeof scoringRules.$inferSelect,
  payload: {
    scoreA: number;
    scoreB: number;
    winnerHouseId?: number | null;
    winnerPlayerId?: number | null;
    isDraw?: boolean;
    placements?: MatchPlacementEntry[];
  },
): {
  entries: LedgerDraftEntry[];
  resolvedWinnerHouseId: number | null;
  resolvedWinnerPlayerId: number | null;
  resolvedIsDraw: boolean;
} {
  const entries: LedgerDraftEntry[] = [];
  const placements = payload.placements && payload.placements.length > 0 ? payload.placements : [];

  // Mode A: Placement-based multi-house event (e.g., Athletics, Swimming, Relay, or explicit placements >= 2)
  if (
    placements.length >= 2 ||
    (match.participantHouseIds && match.participantHouseIds.length > 2 && placements.length > 0)
  ) {
    // Group non-disqualified entries by rank for tie-breaking
    const validEntries = placements.filter((p) => !p.disqualified && p.rank > 0);
    const rankCounts = new Map<number, number>();
    for (const p of validEntries) {
      rankCounts.set(p.rank, (rankCounts.get(p.rank) || 0) + 1);
    }

    let firstHouseId: number | null = null;
    let firstPlayerId: number | null = null;

    for (const entry of placements) {
      if (entry.disqualified) {
        const dqPenalty = entry.penaltyPoints ?? rule.disqualificationDeduction;
        entries.push({
          houseId: entry.houseId,
          playerId: entry.playerId ?? null,
          placement: null,
          medal: null,
          outcome: 'disqualification',
          basePoints: 0,
          bonusPoints: 0,
          penaltyPoints: dqPenalty,
          totalPoints: -dqPenalty,
        });
        continue;
      }

      const tiedCount = rankCounts.get(entry.rank) || 1;
      let basePoints = 0;

      if (tiedCount > 1 && rule.tieBreakerRule === 'shared_points') {
        let sum = 0;
        for (let i = 0; i < tiedCount; i++) {
          sum += getPlacementBasePoints(entry.rank + i, rule);
        }
        basePoints = Math.round(sum / tiedCount);
      } else {
        basePoints = getPlacementBasePoints(entry.rank, rule);
      }

      const participation = rule.enableParticipationPoints ? rule.participationPoints : 0;
      const bonus = entry.bonusPoints ?? (entry.rank === 1 ? rule.bonusPoints : 0);
      const penalty = entry.penaltyPoints ?? 0;
      const total = basePoints + participation + bonus - penalty;
      const medal = getMedalForRank(entry.rank);

      if (entry.rank === 1 && !firstHouseId) {
        firstHouseId = entry.houseId;
        firstPlayerId = entry.playerId ?? null;
      }

      const outcomeLabel =
        entry.rank === 1
          ? '1st'
          : entry.rank === 2
            ? '2nd'
            : entry.rank === 3
              ? '3rd'
              : entry.rank === 4
                ? '4th'
                : 'participation';

      entries.push({
        houseId: entry.houseId,
        playerId: entry.playerId ?? null,
        placement: entry.rank,
        medal,
        outcome: outcomeLabel,
        basePoints: basePoints + participation,
        bonusPoints: bonus,
        penaltyPoints: penalty,
        totalPoints: total,
      });
    }

    return {
      entries,
      resolvedWinnerHouseId: firstHouseId,
      resolvedWinnerPlayerId: firstPlayerId,
      resolvedIsDraw: (rankCounts.get(1) || 0) > 1,
    };
  }

  // Mode B: Head-to-head match (House A vs House B)
  const houseAId = match.houseAId;
  const houseBId = match.houseBId;
  if (!houseAId || !houseBId) {
    return {
      entries: [],
      resolvedWinnerHouseId: null,
      resolvedWinnerPlayerId: null,
      resolvedIsDraw: false,
    };
  }

  let isDraw = Boolean(payload.isDraw);
  let winnerHouseId = payload.winnerHouseId ?? null;
  let winnerPlayerId = payload.winnerPlayerId ?? null;

  if (!winnerHouseId && !isDraw) {
    if (payload.scoreA > payload.scoreB) {
      winnerHouseId = houseAId;
      winnerPlayerId = match.playerAId ?? null;
    } else if (payload.scoreB > payload.scoreA) {
      winnerHouseId = houseBId;
      winnerPlayerId = match.playerBId ?? null;
    } else {
      isDraw = true;
    }
  }

  const isChampionshipFinal =
    match.roundName === 'Final' || event.tournamentType === 'single_event';
  const isThirdPlaceMatch = match.roundName === '3rd Place';

  const placementMap = new Map<number, MatchPlacementEntry>();
  for (const p of placements) {
    placementMap.set(p.houseId, p);
  }

  const participation = rule.enableParticipationPoints ? rule.participationPoints : 0;

  const buildSide = (
    houseId: number,
    playerId: number | null,
    isWinner: boolean,
    isOpponent: boolean,
  ): LedgerDraftEntry => {
    const meta = placementMap.get(houseId);
    if (meta?.disqualified) {
      const dqPenalty = meta.penaltyPoints ?? rule.disqualificationDeduction;
      return {
        houseId,
        playerId,
        placement: null,
        medal: null,
        outcome: 'disqualification',
        basePoints: 0,
        bonusPoints: 0,
        penaltyPoints: dqPenalty,
        totalPoints: -dqPenalty,
      };
    }

    let base = 0;
    let outcome = 'loss';
    let placement: number | null = null;
    let medal: 'gold' | 'silver' | 'bronze' | null = null;

    if (isDraw) {
      base = rule.drawPoints;
      outcome = 'draw';
      if (isChampionshipFinal) {
        placement = 1;
        medal = 'gold';
      }
    } else if (isWinner) {
      base = isChampionshipFinal ? rule.firstPlacePoints : rule.winPoints;
      outcome = isChampionshipFinal ? '1st' : 'win';
      if (isChampionshipFinal) {
        placement = 1;
        medal = 'gold';
      } else if (isThirdPlaceMatch) {
        placement = 3;
        medal = 'bronze';
      }
    } else if (isOpponent) {
      base = isChampionshipFinal ? rule.secondPlacePoints : rule.lossPoints;
      outcome = isChampionshipFinal ? '2nd' : 'loss';
      if (isChampionshipFinal) {
        placement = 2;
        medal = 'silver';
      } else if (isThirdPlaceMatch) {
        placement = 4;
      }
    }

    const bonus = meta?.bonusPoints ?? (isWinner ? rule.bonusPoints : 0);
    const penalty = meta?.penaltyPoints ?? 0;

    return {
      houseId,
      playerId,
      placement,
      medal,
      outcome,
      basePoints: base + participation,
      bonusPoints: bonus,
      penaltyPoints: penalty,
      totalPoints: base + participation + bonus - penalty,
    };
  };

  const aIsWinner = !isDraw && winnerHouseId === houseAId;
  const bIsWinner = !isDraw && winnerHouseId === houseBId;

  entries.push(buildSide(houseAId, match.playerAId ?? null, aIsWinner, !isDraw && !aIsWinner));
  entries.push(buildSide(houseBId, match.playerBId ?? null, bIsWinner, !isDraw && !bIsWinner));

  return {
    entries,
    resolvedWinnerHouseId: isDraw ? null : winnerHouseId,
    resolvedWinnerPlayerId: isDraw ? null : winnerPlayerId,
    resolvedIsDraw: isDraw,
  };
}

async function getOrDefaultScoringRule(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  event: typeof events.$inferSelect,
) {
  if (event.scoringRuleId) {
    const rows = await tx
      .select()
      .from(scoringRules)
      .where(eq(scoringRules.id, event.scoringRuleId))
      .limit(1);
    if (rows.length > 0) return rows[0];
  }

  const bySportAndFormat = await tx
    .select()
    .from(scoringRules)
    .where(and(eq(scoringRules.sportId, event.sportId), eq(scoringRules.format, event.format)))
    .limit(1);
  if (bySportAndFormat.length > 0) return bySportAndFormat[0];

  const bySport = await tx
    .select()
    .from(scoringRules)
    .where(eq(scoringRules.sportId, event.sportId))
    .limit(1);
  if (bySport.length > 0) return bySport[0];

  // Auto-create standard rule if none configured yet
  const created = await tx
    .insert(scoringRules)
    .values({
      sportId: event.sportId,
      format: event.format,
      firstPlacePoints: 10,
      secondPlacePoints: 7,
      thirdPlacePoints: 5,
      fourthPlacePoints: 3,
      winPoints: 10,
      drawPoints: 5,
      lossPoints: 2,
      participationPoints: 1,
      enableParticipationPoints: true,
      bonusPoints: 0,
      penaltyDeduction: 2,
      disqualificationDeduction: 5,
      tieBreakerRule: 'shared_points',
    })
    .returning();
  return created[0];
}

export async function approveMatchAndAwardPoints(payload: ApproveMatchPayload) {
  return await db.transaction(async (tx) => {
    // Lock match row to prevent duplicate concurrent approvals
    const matchRows = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, payload.matchId))
      .for('update');

    if (matchRows.length === 0) {
      throw new Error('NOT_FOUND:Match not found.');
    }
    const match = matchRows[0];

    if (match.status === 'approved') {
      throw new Error(
        'CONFLICT:Result has already been approved. Duplicate submissions are blocked. Use Score Correction to edit an approved result.',
      );
    }

    const eventRows = await tx.select().from(events).where(eq(events.id, match.eventId)).limit(1);
    if (eventRows.length === 0) {
      throw new Error('NOT_FOUND:Associated event not found.');
    }
    const event = eventRows[0];
    const rule = await getOrDefaultScoringRule(tx, event);

    const calc = computeLedgerEntriesForMatch(match, event, rule, {
      scoreA: payload.scoreA,
      scoreB: payload.scoreB,
      winnerHouseId: payload.winnerHouseId,
      winnerPlayerId: payload.winnerPlayerId,
      isDraw: payload.isDraw,
      placements: payload.placements,
    });

    const now = new Date();
    const updatedMatchRows = await tx
      .update(matches)
      .set({
        status: 'approved',
        scoreA: payload.scoreA,
        scoreB: payload.scoreB,
        winnerHouseId: calc.resolvedWinnerHouseId,
        winnerPlayerId: calc.resolvedWinnerPlayerId,
        isDraw: calc.resolvedIsDraw,
        placements: payload.placements || match.placements || [],
        sportState: payload.sportState || match.sportState || {},
        notes: payload.notes ?? match.notes,
        timerRunning: false,
        submittedByUid: match.submittedByUid || payload.actorUid,
        submittedAt: match.submittedAt || now,
        approvedByUid: payload.actorUid,
        approvedAt: now,
      })
      .where(eq(matches.id, match.id))
      .returning();

    const updatedMatch = updatedMatchRows[0];

    // Insert ledger entries
    if (calc.entries.length > 0) {
      await tx.insert(housePointsLedger).values(
        calc.entries.map((entry) => ({
          academicYear: event.academicYear,
          houseId: entry.houseId,
          eventId: event.id,
          matchId: match.id,
          sportId: event.sportId,
          playerId: entry.playerId,
          placement: entry.placement,
          medal: entry.medal,
          outcome: entry.outcome,
          basePoints: entry.basePoints,
          bonusPoints: entry.bonusPoints,
          penaltyPoints: entry.penaltyPoints,
          totalPoints: entry.totalPoints,
          isActive: true,
          approvedByUid: payload.actorUid,
          approvedByName: payload.actorName,
          reason: `Match #${match.matchNumber} (${match.roundName}) approved`,
        })),
      );
    }

    // Automatic knockout progression to nextMatchId
    if (match.nextMatchId && calc.resolvedWinnerHouseId) {
      const slotUpdate =
        match.nextMatchSlot === 'B'
          ? { houseBId: calc.resolvedWinnerHouseId, playerBId: calc.resolvedWinnerPlayerId }
          : { houseAId: calc.resolvedWinnerHouseId, playerAId: calc.resolvedWinnerPlayerId };
      await tx.update(matches).set(slotUpdate).where(eq(matches.id, match.nextMatchId));
    }

    // Automatic 3rd place match population for Semi-Final losers
    if (
      match.roundName === 'Semi-Final' &&
      calc.resolvedWinnerHouseId &&
      match.houseAId &&
      match.houseBId
    ) {
      const loserHouseId =
        calc.resolvedWinnerHouseId === match.houseAId ? match.houseBId : match.houseAId;
      const loserPlayerId =
        calc.resolvedWinnerHouseId === match.houseAId ? match.playerBId : match.playerAId;
      const thirdPlaceMatches = await tx
        .select()
        .from(matches)
        .where(and(eq(matches.eventId, event.id), eq(matches.roundName, '3rd Place')))
        .limit(1);
      if (thirdPlaceMatches.length > 0) {
        const tp = thirdPlaceMatches[0];
        if (!tp.houseAId) {
          await tx
            .update(matches)
            .set({ houseAId: loserHouseId, playerAId: loserPlayerId })
            .where(eq(matches.id, tp.id));
        } else if (!tp.houseBId && tp.houseAId !== loserHouseId) {
          await tx
            .update(matches)
            .set({ houseBId: loserHouseId, playerBId: loserPlayerId })
            .where(eq(matches.id, tp.id));
        }
      }
    }

    // Check if all matches in event are approved -> mark event completed
    const pendingMatches = await tx
      .select({ id: matches.id })
      .from(matches)
      .where(
        and(
          eq(matches.eventId, event.id),
          inArray(matches.status, ['upcoming', 'live', 'submitted', 'postponed']),
        ),
      );

    if (pendingMatches.length === 0) {
      await tx.update(events).set({ status: 'completed' }).where(eq(events.id, event.id));
    } else if (event.status === 'scheduled') {
      await tx.update(events).set({ status: 'ongoing' }).where(eq(events.id, event.id));
    }

    // Audit log & notification
    await tx.insert(auditLogs).values({
      actorUid: payload.actorUid,
      actorEmail: payload.actorEmail,
      actorRole: payload.actorRole,
      action: 'APPROVE_MATCH_RESULT',
      entityType: 'match',
      entityId: String(match.id),
      details: {
        eventId: event.id,
        eventName: event.name,
        scoreA: payload.scoreA,
        scoreB: payload.scoreB,
        winnerHouseId: calc.resolvedWinnerHouseId,
        ledgerEntries: calc.entries,
      },
    });

    await tx.insert(notifications).values({
      type: 'result_published',
      title: `Result Published: ${event.name}`,
      message: `${match.roundName} result has been verified and house standings have been updated.`,
      targetRole: 'all',
      relatedEventId: event.id,
      relatedMatchId: match.id,
      createdByUid: payload.actorUid,
    });

    return {
      match: updatedMatch,
      awardedEntries: calc.entries,
    };
  });
}

export async function correctApprovedMatch(payload: CorrectMatchPayload) {
  if (!payload.reason || !payload.reason.trim()) {
    throw new Error('BAD_REQUEST:A detailed reason is mandatory for score corrections.');
  }

  return await db.transaction(async (tx) => {
    const matchRows = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, payload.matchId))
      .for('update');

    if (matchRows.length === 0) {
      throw new Error('NOT_FOUND:Match not found.');
    }
    const match = matchRows[0];

    const eventRows = await tx.select().from(events).where(eq(events.id, match.eventId)).limit(1);
    if (eventRows.length === 0) {
      throw new Error('NOT_FOUND:Event not found.');
    }
    const event = eventRows[0];
    const rule = await getOrDefaultScoringRule(tx, event);

    const previousLedger = await tx
      .select()
      .from(housePointsLedger)
      .where(and(eq(housePointsLedger.matchId, match.id), eq(housePointsLedger.isActive, true)));

    // Deactivate previous ledger entries (never delete, preserve full audit history)
    await tx
      .update(housePointsLedger)
      .set({ isActive: false })
      .where(and(eq(housePointsLedger.matchId, match.id), eq(housePointsLedger.isActive, true)));

    const calc = computeLedgerEntriesForMatch(match, event, rule, {
      scoreA: payload.scoreA,
      scoreB: payload.scoreB,
      winnerHouseId: payload.winnerHouseId,
      winnerPlayerId: payload.winnerPlayerId,
      isDraw: payload.isDraw,
      placements: payload.placements,
    });

    const now = new Date();
    const updatedMatchRows = await tx
      .update(matches)
      .set({
        status: 'approved',
        scoreA: payload.scoreA,
        scoreB: payload.scoreB,
        winnerHouseId: calc.resolvedWinnerHouseId,
        winnerPlayerId: calc.resolvedWinnerPlayerId,
        isDraw: calc.resolvedIsDraw,
        placements: payload.placements || match.placements || [],
        sportState: payload.sportState || match.sportState || {},
        notes: payload.notes ?? match.notes,
        approvedByUid: payload.actorUid,
        approvedAt: now,
      })
      .where(eq(matches.id, match.id))
      .returning();

    if (calc.entries.length > 0) {
      await tx.insert(housePointsLedger).values(
        calc.entries.map((entry) => ({
          academicYear: event.academicYear,
          houseId: entry.houseId,
          eventId: event.id,
          matchId: match.id,
          sportId: event.sportId,
          playerId: entry.playerId,
          placement: entry.placement,
          medal: entry.medal,
          outcome: entry.outcome,
          basePoints: entry.basePoints,
          bonusPoints: entry.bonusPoints,
          penaltyPoints: entry.penaltyPoints,
          totalPoints: entry.totalPoints,
          isActive: true,
          approvedByUid: payload.actorUid,
          approvedByName: payload.actorName,
          reason: `Correction: ${payload.reason.trim()}`,
        })),
      );
    }

    // Update next match slot if applicable
    if (match.nextMatchId && calc.resolvedWinnerHouseId) {
      const slotUpdate =
        match.nextMatchSlot === 'B'
          ? { houseBId: calc.resolvedWinnerHouseId, playerBId: calc.resolvedWinnerPlayerId }
          : { houseAId: calc.resolvedWinnerHouseId, playerAId: calc.resolvedWinnerPlayerId };
      await tx.update(matches).set(slotUpdate).where(eq(matches.id, match.nextMatchId));
    }

    // Record immutable score correction log
    await tx.insert(scoreCorrectionLogs).values({
      matchId: match.id,
      eventId: event.id,
      changedByUid: payload.actorUid,
      changedByName: payload.actorName,
      reason: payload.reason.trim(),
      previousData: {
        scoreA: match.scoreA,
        scoreB: match.scoreB,
        winnerHouseId: match.winnerHouseId,
        isDraw: match.isDraw,
        placements: match.placements,
        ledger: previousLedger,
      },
      newData: {
        scoreA: payload.scoreA,
        scoreB: payload.scoreB,
        winnerHouseId: calc.resolvedWinnerHouseId,
        isDraw: calc.resolvedIsDraw,
        placements: payload.placements,
        ledger: calc.entries,
      },
    });

    await tx.insert(auditLogs).values({
      actorUid: payload.actorUid,
      actorEmail: payload.actorEmail,
      actorRole: payload.actorRole,
      action: 'CORRECT_APPROVED_SCORE',
      entityType: 'match',
      entityId: String(match.id),
      details: {
        reason: payload.reason.trim(),
        previousScores: [match.scoreA, match.scoreB],
        newScores: [payload.scoreA, payload.scoreB],
      },
    });

    await tx.insert(notifications).values({
      type: 'ranking_change',
      title: `Score Corrected: ${event.name}`,
      message: `An official score correction was applied to ${match.roundName}. Reason: ${payload.reason.trim()}`,
      targetRole: 'all',
      relatedEventId: event.id,
      relatedMatchId: match.id,
      createdByUid: payload.actorUid,
    });

    return {
      match: updatedMatchRows[0],
      awardedEntries: calc.entries,
    };
  });
}

export interface LeaderboardFilters {
  academicYear?: string;
  sportId?: number;
  eventId?: number;
  date?: string;
}

export async function computeLeaderboard(filters: LeaderboardFilters = {}) {
  const [allHouses, allSports, allEvents, allPlayers, allRegistrations, settingsRows] =
    await Promise.all([
      db.select().from(houses).orderBy(houses.id),
      db.select().from(sports),
      db.select().from(events),
      db.select().from(players),
      db.select().from(eventRegistrations),
      db.select().from(schoolSettings).limit(1),
    ]);

  const settings = settingsRows[0];
  const academicYear = filters.academicYear || settings?.activeAcademicYear || '2026-2027';
  const tieOrder = settings?.tieBreakerOrder || [
    'gold_medals',
    'silver_medals',
    'bronze_medals',
    'events_won',
  ];

  // Filter events matching criteria
  const filteredEvents = allEvents.filter((ev) => {
    if (ev.academicYear !== academicYear) return false;
    if (filters.sportId && ev.sportId !== filters.sportId) return false;
    if (filters.eventId && ev.id !== filters.eventId) return false;
    if (filters.date && ev.eventDate !== filters.date) return false;
    return true;
  });

  const filteredEventIds = new Set(filteredEvents.map((e) => e.id));
  const ledgerRows = await db
    .select()
    .from(housePointsLedger)
    .where(
      and(
        eq(housePointsLedger.isActive, true),
        eq(housePointsLedger.academicYear, academicYear),
      ),
    );

  const sportMap = new Map(allSports.map((s) => [s.id, s]));

  const standings = allHouses.map((house) => {
    const houseLedger = ledgerRows.filter(
      (row) => row.houseId === house.id && filteredEventIds.has(row.eventId),
    );

    let totalPoints = 0;
    let goldMedals = 0;
    let silverMedals = 0;
    let bronzeMedals = 0;
    const wonEventIds = new Set<number>();
    const participatedEventIds = new Set<number>();
    const sportBreakdownMap = new Map<
      number,
      {
        sportId: number;
        sportName: string;
        points: number;
        gold: number;
        silver: number;
        bronze: number;
        wins: number;
      }
    >();

    for (const row of houseLedger) {
      totalPoints += row.totalPoints;
      if (row.medal === 'gold') goldMedals += 1;
      if (row.medal === 'silver') silverMedals += 1;
      if (row.medal === 'bronze') bronzeMedals += 1;
      if (row.outcome === '1st' || row.outcome === 'win') {
        wonEventIds.add(row.eventId);
      }
      participatedEventIds.add(row.eventId);

      const sp = sportMap.get(row.sportId);
      const current = sportBreakdownMap.get(row.sportId) || {
        sportId: row.sportId,
        sportName: sp?.name || `Sport #${row.sportId}`,
        points: 0,
        gold: 0,
        silver: 0,
        bronze: 0,
        wins: 0,
      };
      current.points += row.totalPoints;
      if (row.medal === 'gold') current.gold += 1;
      if (row.medal === 'silver') current.silver += 1;
      if (row.medal === 'bronze') current.bronze += 1;
      if (row.outcome === '1st' || row.outcome === 'win') current.wins += 1;
      sportBreakdownMap.set(row.sportId, current);
    }

    // Also include registered events participated in even before final approval
    for (const ev of filteredEvents) {
      if (ev.participatingHouseIds.includes(house.id)) {
        const hasReg = allRegistrations.some(
          (r) => r.eventId === ev.id && r.houseId === house.id,
        );
        if (hasReg) participatedEventIds.add(ev.id);
      }
    }

    const housePlayers = allPlayers.filter((p) => p.houseId === house.id && p.isActive);

    return {
      houseId: house.id,
      name: house.name,
      slug: house.slug,
      colorHex: house.colorHex,
      logoUrl: house.logoUrl,
      motto: house.motto,
      captainName: house.captainName,
      viceCaptainName: house.viceCaptainName,
      coordinatorName: house.coordinatorName,
      coordinatorEmail: house.coordinatorEmail,
      totalPoints,
      goldMedals,
      silverMedals,
      bronzeMedals,
      totalMedals: goldMedals + silverMedals + bronzeMedals,
      eventsWon: wonEventIds.size,
      eventsParticipated: participatedEventIds.size,
      registeredPlayers: housePlayers.length,
      sportBreakdown: Array.from(sportBreakdownMap.values()),
      rank: 1,
    };
  });

  standings.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    for (const criterion of tieOrder) {
      if (criterion === 'gold_medals' && b.goldMedals !== a.goldMedals) {
        return b.goldMedals - a.goldMedals;
      }
      if (criterion === 'silver_medals' && b.silverMedals !== a.silverMedals) {
        return b.silverMedals - a.silverMedals;
      }
      if (criterion === 'bronze_medals' && b.bronzeMedals !== a.bronzeMedals) {
        return b.bronzeMedals - a.bronzeMedals;
      }
      if (criterion === 'events_won' && b.eventsWon !== a.eventsWon) {
        return b.eventsWon - a.eventsWon;
      }
    }
    return a.name.localeCompare(b.name);
  });

  standings.forEach((row, idx) => {
    if (
      idx > 0 &&
      row.totalPoints === standings[idx - 1].totalPoints &&
      row.goldMedals === standings[idx - 1].goldMedals &&
      row.silverMedals === standings[idx - 1].silverMedals &&
      row.bronzeMedals === standings[idx - 1].bronzeMedals &&
      row.eventsWon === standings[idx - 1].eventsWon
    ) {
      row.rank = standings[idx - 1].rank;
    } else {
      row.rank = idx + 1;
    }
  });

  // Also compute historical timeline points per date for charts
  const timelineMap = new Map<string, Record<string, number | string>>();
  const sortedLedger = [...ledgerRows]
    .filter((r) => filteredEventIds.has(r.eventId))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const cumulative: Record<number, number> = {};
  for (const h of allHouses) cumulative[h.id] = 0;

  for (const row of sortedLedger) {
    const dayKey = new Date(row.createdAt).toISOString().slice(0, 10);
    cumulative[row.houseId] = (cumulative[row.houseId] || 0) + row.totalPoints;
    const snap: Record<string, number | string> = { date: dayKey };
    for (const h of allHouses) {
      snap[h.name] = cumulative[h.id];
    }
    timelineMap.set(dayKey, snap);
  }

  return {
    academicYear,
    standings,
    timeline: Array.from(timelineMap.values()),
    sports: allSports,
    events: filteredEvents,
  };
}

export async function generateFixturesForEvent(
  eventId: number,
  options: {
    actorUid: string;
    actorEmail: string;
    actorRole: string;
  },
) {
  return await db.transaction(async (tx) => {
    const eventRows = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (eventRows.length === 0) throw new Error('NOT_FOUND:Event not found.');
    const event = eventRows[0];

    const existingMatches = await tx
      .select()
      .from(matches)
      .where(eq(matches.eventId, eventId));
    if (existingMatches.length > 0) {
      throw new Error(
        'CONFLICT:Fixtures already exist for this event. Remove unstarted fixtures before regenerating.',
      );
    }

    const houseIds = event.participatingHouseIds;
    if (!houseIds || houseIds.length < 2) {
      throw new Error('BAD_REQUEST:At least 2 participating houses are required to generate fixtures.');
    }

    const regs = await tx
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.eventId, eventId));

    const firstPlayerByHouse = new Map<number, number | null>();
    if (event.format === 'individual') {
      for (const r of regs) {
        if (!firstPlayerByHouse.has(r.houseId)) {
          firstPlayerByHouse.set(r.houseId, r.playerId);
        }
      }
    }

    const createdMatches: Array<typeof matches.$inferSelect> = [];

    if (event.tournamentType === 'heats_final' || event.tournamentType === 'single_event') {
      if (event.tournamentType === 'heats_final' || houseIds.length > 2) {
        // Multi-house single event (Athletics, Swimming, Relay, etc.)
        const inserted = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 1,
            roundName: 'Final',
            bracketSlot: 1,
            houseAId: houseIds[0] || null,
            houseBId: houseIds[1] || null,
            participantHouseIds: houseIds,
            scheduledDate: event.eventDate,
            scheduledTime: event.eventTime,
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
            placements: houseIds.map((hid, idx) => ({
              houseId: hid,
              playerId: firstPlayerByHouse.get(hid) ?? null,
              rank: idx + 1,
              metric: '',
            })),
          })
          .returning();
        createdMatches.push(inserted[0]);
      } else {
        const inserted = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 1,
            roundName: 'Final',
            bracketSlot: 1,
            houseAId: houseIds[0],
            houseBId: houseIds[1],
            playerAId: firstPlayerByHouse.get(houseIds[0]) ?? null,
            playerBId: firstPlayerByHouse.get(houseIds[1]) ?? null,
            participantHouseIds: houseIds,
            scheduledDate: event.eventDate,
            scheduledTime: event.eventTime,
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
          })
          .returning();
        createdMatches.push(inserted[0]);
      }
    } else if (event.tournamentType === 'league') {
      // Full round-robin schedule
      let matchNum = 1;
      const baseHour = Number(event.eventTime.split(':')[0] || 9);
      const baseMin = Number(event.eventTime.split(':')[1] || 0);
      for (let i = 0; i < houseIds.length; i++) {
        for (let j = i + 1; j < houseIds.length; j++) {
          const totalMin = baseHour * 60 + baseMin + (matchNum - 1) * 45;
          const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
          const mm = String(totalMin % 60).padStart(2, '0');
          const inserted = await tx
            .insert(matches)
            .values({
              eventId: event.id,
              matchNumber: matchNum,
              roundName: `League Round ${matchNum}`,
              bracketSlot: matchNum,
              houseAId: houseIds[i],
              houseBId: houseIds[j],
              playerAId: firstPlayerByHouse.get(houseIds[i]) ?? null,
              playerBId: firstPlayerByHouse.get(houseIds[j]) ?? null,
              participantHouseIds: [houseIds[i], houseIds[j]],
              scheduledDate: event.eventDate,
              scheduledTime: `${hh}:${mm}`,
              venue: event.venue,
              status: 'upcoming',
              refereeUserId: event.refereeUserId,
              refereeName: event.refereeName,
            })
            .returning();
          createdMatches.push(inserted[0]);
          matchNum++;
        }
      }
    } else {
      // Knockout bracket (Semi-Finals -> 3rd Place + Final)
      const baseHour = Number(event.eventTime.split(':')[0] || 9);
      const baseMin = Number(event.eventTime.split(':')[1] || 0);
      const formatOffset = (offsetMins: number) => {
        const totalMin = baseHour * 60 + baseMin + offsetMins;
        const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
        const mm = String(totalMin % 60).padStart(2, '0');
        return `${hh}:${mm}`;
      };

      if (houseIds.length <= 2) {
        const finalRow = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 1,
            roundName: 'Final',
            bracketSlot: 1,
            houseAId: houseIds[0],
            houseBId: houseIds[1],
            playerAId: firstPlayerByHouse.get(houseIds[0]) ?? null,
            playerBId: firstPlayerByHouse.get(houseIds[1]) ?? null,
            participantHouseIds: houseIds,
            scheduledDate: event.eventDate,
            scheduledTime: event.eventTime,
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
          })
          .returning();
        createdMatches.push(finalRow[0]);
      } else {
        // Create Final and 3rd Place first so Semi-Finals can link nextMatchId
        const finalRows = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 4,
            roundName: 'Final',
            bracketSlot: 4,
            participantHouseIds: [],
            scheduledDate: event.eventDate,
            scheduledTime: formatOffset(180),
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
          })
          .returning();

        const thirdRows = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 3,
            roundName: '3rd Place',
            bracketSlot: 3,
            participantHouseIds: [],
            scheduledDate: event.eventDate,
            scheduledTime: formatOffset(120),
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
          })
          .returning();

        const sf1Rows = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 1,
            roundName: 'Semi-Final',
            bracketSlot: 1,
            nextMatchId: finalRows[0].id,
            nextMatchSlot: 'A',
            houseAId: houseIds[0],
            houseBId: houseIds[1],
            playerAId: firstPlayerByHouse.get(houseIds[0]) ?? null,
            playerBId: firstPlayerByHouse.get(houseIds[1]) ?? null,
            participantHouseIds: [houseIds[0], houseIds[1]],
            scheduledDate: event.eventDate,
            scheduledTime: formatOffset(0),
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
          })
          .returning();

        const sf2HouseA = houseIds[2];
        const sf2HouseB = houseIds[3] || null;
        const sf2Rows = await tx
          .insert(matches)
          .values({
            eventId: event.id,
            matchNumber: 2,
            roundName: 'Semi-Final',
            bracketSlot: 2,
            nextMatchId: finalRows[0].id,
            nextMatchSlot: 'B',
            houseAId: sf2HouseA,
            houseBId: sf2HouseB,
            playerAId: sf2HouseA ? (firstPlayerByHouse.get(sf2HouseA) ?? null) : null,
            playerBId: sf2HouseB ? (firstPlayerByHouse.get(sf2HouseB) ?? null) : null,
            participantHouseIds: sf2HouseB ? [sf2HouseA, sf2HouseB] : [sf2HouseA],
            scheduledDate: event.eventDate,
            scheduledTime: formatOffset(60),
            venue: event.venue,
            status: 'upcoming',
            refereeUserId: event.refereeUserId,
            refereeName: event.refereeName,
          })
          .returning();

        createdMatches.push(sf1Rows[0], sf2Rows[0], thirdRows[0], finalRows[0]);
      }
    }

    await tx.insert(auditLogs).values({
      actorUid: options.actorUid,
      actorEmail: options.actorEmail,
      actorRole: options.actorRole,
      action: 'GENERATE_FIXTURES',
      entityType: 'event',
      entityId: String(event.id),
      details: {
        tournamentType: event.tournamentType,
        matchCount: createdMatches.length,
      },
    });

    await tx.insert(notifications).values({
      type: 'upcoming_match',
      title: `Fixtures Published: ${event.name}`,
      message: `${createdMatches.length} match fixture(s) scheduled at ${event.venue} on ${event.eventDate}.`,
      targetRole: 'all',
      relatedEventId: event.id,
      createdByUid: options.actorUid,
    });

    return createdMatches;
  });
}

export async function checkVenueConflict(params: {
  venue: string;
  scheduledDate: string;
  scheduledTime: string;
  excludeMatchId?: number;
}) {
  const sameSlot = await db
    .select({
      id: matches.id,
      eventId: matches.eventId,
      roundName: matches.roundName,
      scheduledTime: matches.scheduledTime,
      venue: matches.venue,
    })
    .from(matches)
    .where(
      and(
        eq(matches.venue, params.venue),
        eq(matches.scheduledDate, params.scheduledDate),
        eq(matches.scheduledTime, params.scheduledTime),
        sql`${matches.status} NOT IN ('cancelled', 'postponed')`,
      ),
    );

  return sameSlot.filter((m) => m.id !== params.excludeMatchId);
}
