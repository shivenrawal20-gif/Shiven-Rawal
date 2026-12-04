import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  schoolName: text('school_name').notNull().default('Meridian Collegiate Academy'),
  competitionTitle: text('competition_title').notNull().default('Annual Inter-House Championship'),
  logoUrl: text('logo_url'),
  primaryColor: text('primary_color').notNull().default('#1E3A8A'),
  activeAcademicYear: text('active_academic_year').notNull().default('2026-2027'),
  tieBreakerOrder: jsonb('tie_breaker_order')
    .$type<string[]>()
    .notNull()
    .default(['gold_medals', 'silver_medals', 'bronze_medals', 'events_won']),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const academicYears = pgTable('academic_years', {
  id: serial('id').primaryKey(),
  yearLabel: text('year_label').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  isArchived: boolean('is_archived').notNull().default(false),
  startDate: text('start_date'),
  endDate: text('end_date'),
  archivedSummary: jsonb('archived_summary').$type<Record<string, unknown> | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const houses = pgTable('houses', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  colorHex: text('color_hex').notNull(),
  logoUrl: text('logo_url'),
  motto: text('motto'),
  captainName: text('captain_name'),
  viceCaptainName: text('vice_captain_name'),
  coordinatorName: text('coordinator_name'),
  coordinatorEmail: text('coordinator_email'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('viewer'),
  houseId: integer('house_id').references(() => houses.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const players = pgTable('players', {
  id: serial('id').primaryKey(),
  studentId: text('student_id').notNull().unique(),
  name: text('name').notNull(),
  houseId: integer('house_id')
    .references(() => houses.id, { onDelete: 'restrict' })
    .notNull(),
  className: text('class_name').notNull(),
  section: text('section').notNull(),
  gender: text('gender').notNull(),
  ageGroup: text('age_group').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export interface SportEventConfigDb {
  scorerTemplate: string;
  periodLabel: string;
  periodCount: number;
  durationMinutes: number;
  scoreUnit: string;
  statFields: string[];
  quickActions: Array<{ label: string; points: number; statKey?: string }>;
}

export const sports = pgTable('sports', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  sportType: text('sport_type').notNull(),
  sportCategory: text('sport_category').notNull().default('Team & Ball Sports'),
  category: text('category').notNull(), // 'Team' | 'Individual' | 'Both'
  environment: text('environment').notNull().default('Outdoor'), // 'Indoor' | 'Outdoor' | 'Both'
  scoringFormat: text('scoring_format').notNull(),
  iconName: text('icon_name').notNull().default('Trophy'),
  description: text('description'),
  ageGroups: jsonb('age_groups')
    .$type<string[]>()
    .notNull()
    .default(['U-12', 'U-14', 'U-16', 'U-19', 'Open']),
  genderCategories: jsonb('gender_categories')
    .$type<string[]>()
    .notNull()
    .default(['Boys', 'Girls', 'Mixed']),
  eventConfig: jsonb('event_config')
    .$type<SportEventConfigDb>()
    .notNull()
    .default({
      scorerTemplate: 'custom',
      periodLabel: 'Period',
      periodCount: 2,
      durationMinutes: 30,
      scoreUnit: 'Points',
      statFields: [],
      quickActions: [{ label: '+1 Point', points: 1 }],
    }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scoringRules = pgTable(
  'scoring_rules',
  {
    id: serial('id').primaryKey(),
    sportId: integer('sport_id')
      .references(() => sports.id, { onDelete: 'cascade' })
      .notNull(),
    format: text('format').notNull(), // 'individual' | 'team'
    firstPlacePoints: integer('first_place_points').notNull().default(10),
    secondPlacePoints: integer('second_place_points').notNull().default(7),
    thirdPlacePoints: integer('third_place_points').notNull().default(5),
    fourthPlacePoints: integer('fourth_place_points').notNull().default(3),
    winPoints: integer('win_points').notNull().default(10),
    drawPoints: integer('draw_points').notNull().default(5),
    lossPoints: integer('loss_points').notNull().default(2),
    participationPoints: integer('participation_points').notNull().default(1),
    enableParticipationPoints: boolean('enable_participation_points').notNull().default(true),
    bonusPoints: integer('bonus_points').notNull().default(0),
    penaltyDeduction: integer('penalty_deduction').notNull().default(2),
    disqualificationDeduction: integer('disqualification_deduction').notNull().default(5),
    tieBreakerRule: text('tie_breaker_rule').notNull().default('shared_points'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('scoring_rules_sport_format_idx').on(table.sportId, table.format)],
);

export const events = pgTable('events', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  sportId: integer('sport_id')
    .references(() => sports.id, { onDelete: 'restrict' })
    .notNull(),
  academicYear: text('academic_year').notNull().default('2026-2027'),
  ageGroup: text('age_group').notNull(),
  genderCategory: text('gender_category').notNull(),
  format: text('format').notNull(), // 'individual' | 'team'
  tournamentType: text('tournament_type').notNull().default('knockout'),
  participatingHouseIds: jsonb('participating_house_ids').$type<number[]>().notNull(),
  eventDate: text('event_date').notNull(),
  eventTime: text('event_time').notNull(),
  venue: text('venue').notNull(),
  status: text('status').notNull().default('scheduled'),
  refereeUserId: integer('referee_user_id').references(() => users.id, { onDelete: 'set null' }),
  refereeName: text('referee_name'),
  scoringRuleId: integer('scoring_rule_id').references(() => scoringRules.id, { onDelete: 'set null' }),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const eventRegistrations = pgTable(
  'event_registrations',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .references(() => events.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: integer('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    houseId: integer('house_id')
      .references(() => houses.id, { onDelete: 'restrict' })
      .notNull(),
    teamLabel: text('team_label'),
    checkedIn: boolean('checked_in').notNull().default(false),
    checkedInAt: timestamp('checked_in_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('event_registrations_event_player_idx').on(table.eventId, table.playerId)],
);

export interface MatchPlacementEntry {
  houseId: number;
  playerId?: number | null;
  rank: number;
  metric?: string;
  disqualified?: boolean;
  penaltyPoints?: number;
  bonusPoints?: number;
}

export const matches = pgTable('matches', {
  id: serial('id').primaryKey(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  matchNumber: integer('match_number').notNull(),
  roundName: text('round_name').notNull(),
  bracketSlot: integer('bracket_slot'),
  nextMatchId: integer('next_match_id'),
  nextMatchSlot: text('next_match_slot'),
  houseAId: integer('house_a_id').references(() => houses.id, { onDelete: 'set null' }),
  houseBId: integer('house_b_id').references(() => houses.id, { onDelete: 'set null' }),
  playerAId: integer('player_a_id').references(() => players.id, { onDelete: 'set null' }),
  playerBId: integer('player_b_id').references(() => players.id, { onDelete: 'set null' }),
  participantHouseIds: jsonb('participant_house_ids').$type<number[]>().default([]),
  scheduledDate: text('scheduled_date').notNull(),
  scheduledTime: text('scheduled_time').notNull(),
  venue: text('venue').notNull(),
  status: text('status').notNull().default('upcoming'),
  refereeUserId: integer('referee_user_id').references(() => users.id, { onDelete: 'set null' }),
  refereeName: text('referee_name'),
  scoreA: integer('score_a').notNull().default(0),
  scoreB: integer('score_b').notNull().default(0),
  currentPeriod: text('current_period').notNull().default('1'),
  timerSeconds: integer('timer_seconds').notNull().default(0),
  timerRunning: boolean('timer_running').notNull().default(false),
  timerUpdatedAt: timestamp('timer_updated_at'),
  sportState: jsonb('sport_state').$type<Record<string, unknown>>().notNull().default({}),
  winnerHouseId: integer('winner_house_id').references(() => houses.id, { onDelete: 'set null' }),
  winnerPlayerId: integer('winner_player_id').references(() => players.id, { onDelete: 'set null' }),
  isDraw: boolean('is_draw').notNull().default(false),
  placements: jsonb('placements').$type<MatchPlacementEntry[]>().default([]),
  submittedByUid: text('submitted_by_uid'),
  submittedAt: timestamp('submitted_at'),
  approvedByUid: text('approved_by_uid'),
  approvedAt: timestamp('approved_at'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const matchEvents = pgTable('match_events', {
  id: serial('id').primaryKey(),
  matchId: integer('match_id')
    .references(() => matches.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull(),
  houseId: integer('house_id').references(() => houses.id, { onDelete: 'set null' }),
  playerId: integer('player_id').references(() => players.id, { onDelete: 'set null' }),
  period: text('period'),
  matchClock: text('match_clock'),
  pointsDelta: integer('points_delta').notNull().default(0),
  description: text('description').notNull(),
  recordedByUid: text('recorded_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const housePointsLedger = pgTable('house_points_ledger', {
  id: serial('id').primaryKey(),
  academicYear: text('academic_year').notNull().default('2026-2027'),
  houseId: integer('house_id')
    .references(() => houses.id, { onDelete: 'restrict' })
    .notNull(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  matchId: integer('match_id').references(() => matches.id, { onDelete: 'cascade' }),
  sportId: integer('sport_id')
    .references(() => sports.id, { onDelete: 'restrict' })
    .notNull(),
  playerId: integer('player_id').references(() => players.id, { onDelete: 'set null' }),
  placement: integer('placement'),
  medal: text('medal'),
  outcome: text('outcome').notNull(),
  basePoints: integer('base_points').notNull().default(0),
  bonusPoints: integer('bonus_points').notNull().default(0),
  penaltyPoints: integer('penalty_points').notNull().default(0),
  totalPoints: integer('total_points').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  approvedByUid: text('approved_by_uid').notNull(),
  approvedByName: text('approved_by_name').notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scoreCorrectionLogs = pgTable('score_correction_logs', {
  id: serial('id').primaryKey(),
  matchId: integer('match_id')
    .references(() => matches.id, { onDelete: 'cascade' })
    .notNull(),
  eventId: integer('event_id')
    .references(() => events.id, { onDelete: 'cascade' })
    .notNull(),
  changedByUid: text('changed_by_uid').notNull(),
  changedByName: text('changed_by_name').notNull(),
  reason: text('reason').notNull(),
  previousData: jsonb('previous_data').$type<Record<string, unknown>>().notNull(),
  newData: jsonb('new_data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: jsonb('details').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  targetRole: text('target_role').notNull().default('all'),
  relatedEventId: integer('related_event_id'),
  relatedMatchId: integer('related_match_id'),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationReads = pgTable(
  'notification_reads',
  {
    id: serial('id').primaryKey(),
    notificationId: integer('notification_id')
      .references(() => notifications.id, { onDelete: 'cascade' })
      .notNull(),
    userUid: text('user_uid').notNull(),
    readAt: timestamp('read_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('notification_reads_notif_user_idx').on(table.notificationId, table.userUid)],
);

export const housesRelations = relations(houses, ({ many }) => ({
  players: many(players),
  users: many(users),
}));

export const sportsRelations = relations(sports, ({ many }) => ({
  scoringRules: many(scoringRules),
  events: many(events),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  sport: one(sports, { fields: [events.sportId], references: [sports.id] }),
  matches: many(matches),
  registrations: many(eventRegistrations),
}));

export const matchesRelations = relations(matches, ({ one, many }) => ({
  event: one(events, { fields: [matches.eventId], references: [events.id] }),
  eventsLog: many(matchEvents),
}));
