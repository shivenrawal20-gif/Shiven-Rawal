import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { academicYears, houses, schoolSettings, scoringRules, sports } from './schema.ts';
import { MASTER_SPORTS_CATALOG } from './sportsCatalog.ts';

let bootstrapPromise: Promise<void> | null = null;

const DEFAULT_HOUSES = [
  {
    name: 'Unity',
    slug: 'unity',
    colorHex: '#2563EB',
    logoUrl: null,
    motto: 'Together We Triumph',
    captainName: '',
    viceCaptainName: '',
    coordinatorName: '',
    coordinatorEmail: '',
  },
  {
    name: 'Freedom',
    slug: 'freedom',
    colorHex: '#DC2626',
    logoUrl: null,
    motto: 'Courage Without Bounds',
    captainName: '',
    viceCaptainName: '',
    coordinatorName: '',
    coordinatorEmail: '',
  },
  {
    name: 'Equality',
    slug: 'equality',
    colorHex: '#16A34A',
    logoUrl: null,
    motto: 'Fair Play, True Honor',
    captainName: '',
    viceCaptainName: '',
    coordinatorName: '',
    coordinatorEmail: '',
  },
  {
    name: 'Peace',
    slug: 'peace',
    colorHex: '#FFFFFF',
    logoUrl: null,
    motto: 'Strength in Harmony',
    captainName: '',
    viceCaptainName: '',
    coordinatorName: '',
    coordinatorEmail: '',
  },
];

export async function runBootstrap(): Promise<void> {
  try {
    // 1. Ensure the 4 mandatory Houses exist (no fake results or players)
    for (const h of DEFAULT_HOUSES) {
      await db
        .insert(houses)
        .values(h)
        .onConflictDoNothing({ target: houses.slug });
    }

    // 2. Ensure school settings exist
    const existingSettings = await db.select().from(schoolSettings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(schoolSettings).values({
        schoolName: 'Meridian Collegiate Academy',
        competitionTitle: 'Annual Inter-House Championship',
        primaryColor: '#1E3A8A',
        activeAcademicYear: '2026-2027',
        tieBreakerOrder: ['gold_medals', 'silver_medals', 'bronze_medals', 'events_won'],
      });
    }

    // 3. Ensure active academic year exists
    const existingYears = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.yearLabel, '2026-2027'))
      .limit(1);
    if (existingYears.length === 0) {
      await db.insert(academicYears).values({
        yearLabel: '2026-2027',
        isActive: true,
        isArchived: false,
        startDate: '2026-08-01',
        endDate: '2027-05-31',
      });
    }

    // 4. Normalize legacy sport names if safe so no duplicates occur
    const legacyRenames: Array<[string, string]> = [
      ['Football', 'Football (Soccer)'],
      ['Table Tennis', 'Table Tennis (Ping Pong)'],
      ['Kho-Kho', 'Kho Kho'],
    ];
    for (const [oldName, newName] of legacyRenames) {
      const oldRow = await db.select().from(sports).where(eq(sports.name, oldName)).limit(1);
      const newRow = await db.select().from(sports).where(eq(sports.name, newName)).limit(1);
      if (oldRow.length > 0 && newRow.length === 0) {
        await db.update(sports).set({ name: newName }).where(eq(sports.id, oldRow[0].id));
      }
    }

    // 5. Ensure all 59+ Master Directory Sports exist (no fake events/matches)
    for (const sp of MASTER_SPORTS_CATALOG) {
      const existing = await db.select().from(sports).where(eq(sports.name, sp.name)).limit(1);
      if (existing.length === 0) {
        await db.insert(sports).values({
          name: sp.name,
          sportType: sp.sportType,
          sportCategory: sp.sportCategory,
          category: sp.category,
          environment: sp.environment,
          scoringFormat: sp.scoringFormat,
          iconName: sp.iconName,
          description: sp.description,
          ageGroups: sp.ageGroups,
          genderCategories: sp.genderCategories,
          eventConfig: sp.eventConfig,
          isActive: true,
        });
      } else if (existing[0].eventConfig?.scorerTemplate === 'custom') {
        // Hydrate new directory columns on pre-existing seeded sports without overwriting custom admin edits
        await db
          .update(sports)
          .set({
            sportType: sp.sportType,
            sportCategory: sp.sportCategory,
            environment: sp.environment,
            iconName: sp.iconName,
            description: existing[0].description || sp.description,
            ageGroups: sp.ageGroups,
            genderCategories: sp.genderCategories,
            eventConfig: sp.eventConfig,
          })
          .where(eq(sports.id, existing[0].id));
      }
    }

    // 6. Ensure default scoring rules exist for every sport
    const allSports = await db.select().from(sports);
    for (const sp of allSports) {
      const formats: Array<'team' | 'individual'> =
        sp.category === 'Individual'
          ? ['individual']
          : sp.category === 'Team'
            ? ['team']
            : ['team', 'individual'];
      for (const fmt of formats) {
        await db
          .insert(scoringRules)
          .values({
            sportId: sp.id,
            format: fmt,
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
          .onConflictDoNothing({ target: [scoringRules.sportId, scoringRules.format] });
      }
    }
  } catch (error) {
    console.error('Database bootstrap failed:', error);
    bootstrapPromise = null;
    throw new Error('Failed to initialize platform base configuration.', { cause: error });
  }
}

export function ensureBootstrapped(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap();
  }
  return bootstrapPromise;
}
