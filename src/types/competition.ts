export type UserRole = 'super_admin' | 'sports_coordinator' | 'coach' | 'referee' | 'viewer';

export type SportCategoryName =
  | 'Team & Ball Sports'
  | 'Racket Sports'
  | 'Athletics & Gymnastics'
  | 'Combat Sports'
  | 'Water Sports'
  | 'Motor & Cycling Sports'
  | 'Target & Cue Sports'
  | 'Winter Sports'
  | 'Mind & Board Sports'
  | string;

export type ScorerTemplate =
  | 'cricket'
  | 'goals_assists_cards'
  | 'basketball'
  | 'sets_points'
  | 'tennis'
  | 'timed_race'
  | 'distance_height'
  | 'judged_score'
  | 'combat'
  | 'target_rounds'
  | 'cue_frames'
  | 'bowling'
  | 'motorsport'
  | 'kabaddi_khokho'
  | 'chess'
  | 'esports'
  | 'rugby_gridiron'
  | 'baseball'
  | 'tug_of_war'
  | 'custom';

export interface SportQuickAction {
  label: string;
  points: number;
  statKey?: string;
}

export interface SportEventConfig {
  scorerTemplate: ScorerTemplate;
  periodLabel: string;
  periodCount: number;
  durationMinutes: number;
  scoreUnit: string;
  statFields: string[];
  quickActions: SportQuickAction[];
}

export type SportType =
  | 'cricket'
  | 'football'
  | 'basketball'
  | 'field_hockey'
  | 'volleyball'
  | 'rugby'
  | 'baseball'
  | 'american_football'
  | 'handball'
  | 'kabaddi'
  | 'kho_kho'
  | 'badminton'
  | 'tennis'
  | 'table_tennis'
  | 'squash'
  | 'pickleball'
  | 'padel'
  | 'athletics'
  | 'sprinting'
  | 'marathon'
  | 'hurdles'
  | 'long_jump'
  | 'high_jump'
  | 'shot_put'
  | 'javelin'
  | 'artistic_gymnastics'
  | 'rhythmic_gymnastics'
  | 'weightlifting'
  | 'boxing'
  | 'wrestling'
  | 'judo'
  | 'karate'
  | 'taekwondo'
  | 'mma'
  | 'fencing'
  | 'swimming'
  | 'diving'
  | 'water_polo'
  | 'rowing'
  | 'surfing'
  | 'sailing'
  | 'kayaking'
  | 'formula_1'
  | 'motogp'
  | 'go_karting'
  | 'road_cycling'
  | 'bmx'
  | 'archery'
  | 'shooting'
  | 'golf'
  | 'snooker'
  | 'billiards'
  | 'darts'
  | 'bowling'
  | 'ice_hockey'
  | 'figure_skating'
  | 'skiing'
  | 'snowboarding'
  | 'curling'
  | 'chess'
  | 'esports'
  | 'relay_race'
  | 'tug_of_war'
  | 'custom';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  houseId: number | null;
  isActive: boolean;
}

export interface SchoolSettings {
  id: number;
  schoolName: string;
  competitionTitle: string;
  logoUrl: string | null;
  primaryColor: string;
  activeAcademicYear: string;
  tieBreakerOrder: string[];
  updatedAt: string;
}

export interface AcademicYear {
  id: number;
  yearLabel: string;
  isActive: boolean;
  isArchived: boolean;
  startDate: string | null;
  endDate: string | null;
  archivedSummary: {
    archivedAt?: string;
    standings?: HouseStanding[];
  } | null;
}

export interface House {
  id: number;
  name: string;
  slug: string;
  colorHex: string;
  logoUrl: string | null;
  motto: string | null;
  captainName: string | null;
  viceCaptainName: string | null;
  coordinatorName: string | null;
  coordinatorEmail: string | null;
  updatedAt: string;
}

export interface Player {
  id: number;
  studentId: string;
  name: string;
  houseId: number;
  className: string;
  section: string;
  gender: string;
  ageGroup: string;
  isActive: boolean;
  createdAt: string;
}

export interface Sport {
  id: number;
  name: string;
  sportType: SportType;
  sportCategory: SportCategoryName;
  category: 'Team' | 'Individual' | 'Both';
  environment: 'Indoor' | 'Outdoor' | 'Both';
  scoringFormat: 'head_to_head' | 'placement' | 'sets' | 'innings' | 'timed_races';
  iconName: string;
  description: string | null;
  ageGroups: string[];
  genderCategories: string[];
  eventConfig: SportEventConfig;
  isActive: boolean;
}

export interface ScoringRule {
  id: number;
  sportId: number;
  format: 'individual' | 'team';
  firstPlacePoints: number;
  secondPlacePoints: number;
  thirdPlacePoints: number;
  fourthPlacePoints: number;
  winPoints: number;
  drawPoints: number;
  lossPoints: number;
  participationPoints: number;
  enableParticipationPoints: boolean;
  bonusPoints: number;
  penaltyDeduction: number;
  disqualificationDeduction: number;
  tieBreakerRule: 'shared_points' | 'head_to_head' | 'goal_diff' | 'playoff';
}

export interface CompetitionEvent {
  id: number;
  name: string;
  sportId: number;
  academicYear: string;
  ageGroup: string;
  genderCategory: string;
  format: 'individual' | 'team';
  tournamentType: 'knockout' | 'league' | 'heats_final' | 'single_event';
  participatingHouseIds: number[];
  eventDate: string;
  eventTime: string;
  venue: string;
  status: 'scheduled' | 'ongoing' | 'completed' | 'postponed';
  refereeUserId: number | null;
  refereeName: string | null;
  scoringRuleId: number | null;
}

export interface EventRegistration {
  id: number;
  eventId: number;
  playerId: number;
  houseId: number;
  teamLabel: string | null;
  checkedIn: boolean;
  checkedInAt: string | null;
}

export interface MatchPlacement {
  houseId: number;
  playerId?: number | null;
  rank: number;
  metric?: string;
  disqualified?: boolean;
  penaltyPoints?: number;
  bonusPoints?: number;
}

export interface Match {
  id: number;
  eventId: number;
  matchNumber: number;
  roundName: string;
  bracketSlot: number | null;
  nextMatchId: number | null;
  nextMatchSlot: 'A' | 'B' | null;
  houseAId: number | null;
  houseBId: number | null;
  playerAId: number | null;
  playerBId: number | null;
  participantHouseIds: number[];
  scheduledDate: string;
  scheduledTime: string;
  venue: string;
  status: 'upcoming' | 'live' | 'submitted' | 'approved' | 'postponed' | 'cancelled';
  refereeUserId: number | null;
  refereeName: string | null;
  scoreA: number;
  scoreB: number;
  currentPeriod: string;
  timerSeconds: number;
  timerRunning: boolean;
  sportState: Record<string, any>;
  winnerHouseId: number | null;
  winnerPlayerId: number | null;
  isDraw: boolean;
  placements: MatchPlacement[];
  submittedByUid: string | null;
  submittedAt: string | null;
  approvedByUid: string | null;
  approvedAt: string | null;
  notes: string | null;
}

export interface MatchEventLog {
  id: number;
  matchId: number;
  eventType: string;
  houseId: number | null;
  playerId: number | null;
  period: string | null;
  matchClock: string | null;
  pointsDelta: number;
  description: string;
  createdAt: string;
}

export interface LedgerEntry {
  id: number;
  academicYear: string;
  houseId: number;
  eventId: number;
  matchId: number | null;
  sportId: number;
  playerId: number | null;
  placement: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  outcome: string;
  basePoints: number;
  bonusPoints: number;
  penaltyPoints: number;
  totalPoints: number;
  isActive: boolean;
  approvedByName: string;
  reason: string | null;
  createdAt: string;
}

export interface ScoreCorrectionLog {
  id: number;
  matchId: number;
  eventId: number;
  changedByUid: string;
  changedByName: string;
  reason: string;
  previousData: Record<string, any>;
  newData: Record<string, any>;
  createdAt: string;
}

export interface HouseStanding {
  houseId: number;
  name: string;
  slug: string;
  colorHex: string;
  logoUrl: string | null;
  motto: string | null;
  captainName: string | null;
  viceCaptainName: string | null;
  coordinatorName: string | null;
  coordinatorEmail: string | null;
  totalPoints: number;
  goldMedals: number;
  silverMedals: number;
  bronzeMedals: number;
  totalMedals: number;
  eventsWon: number;
  eventsParticipated: number;
  registeredPlayers: number;
  sportBreakdown: Array<{
    sportId: number;
    sportName: string;
    points: number;
    gold: number;
    silver: number;
    bronze: number;
    wins: number;
  }>;
  rank: number;
}

export interface LeaderboardPayload {
  academicYear: string;
  standings: HouseStanding[];
  timeline: Array<Record<string, number | string>>;
  sports: Sport[];
  events: CompetitionEvent[];
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  targetRole: string;
  relatedEventId: number | null;
  relatedMatchId: number | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, any> | null;
  createdAt: string;
}
