import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Edit3,
  Eye,
  History,
  Play,
  Plus,
  Power,
  Search,
  Settings2,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { HouseColorDot } from '../lib/houseStyles.tsx';
import { AVAILABLE_SPORT_ICONS, SportIcon } from '../lib/sportIcons.tsx';
import {
  ScorerTemplate,
  ScoringRule,
  Sport,
  SportEventConfig,
  SportQuickAction,
  SportType,
} from '../types/competition.ts';
import { QuickMatchModal } from './QuickMatchModal.tsx';

const DIRECTORY_CATEGORIES = [
  'Team & Ball Sports',
  'Racket Sports',
  'Athletics & Gymnastics',
  'Combat Sports',
  'Water Sports',
  'Motor & Cycling Sports',
  'Target & Cue Sports',
  'Winter Sports',
  'Mind & Board Sports',
  'Custom Sports',
];

const SCORER_TEMPLATE_OPTIONS: Array<{ value: ScorerTemplate; label: string }> = [
  { value: 'cricket', label: 'Cricket (Runs, Wickets, Overs, Innings)' },
  { value: 'goals_assists_cards', label: 'Goals, Assists & Cards (Football, Hockey, Handball, Water Polo)' },
  { value: 'basketball', label: 'Basketball (1PT/2PT/3PT, Rebounds, Assists, Fouls, Quarters)' },
  { value: 'sets_points', label: 'Sets & Rally Points (Volleyball, Badminton, Table Tennis, Squash)' },
  { value: 'tennis', label: 'Tennis (15/30/40/Ad, Games, Sets, Tie-Breaks)' },
  { value: 'timed_race', label: 'Timed Race / Heats (Sprinting, Swimming, Cycling, Rowing)' },
  { value: 'distance_height', label: 'Distance / Height / Weight (Jumps, Throws, Weightlifting)' },
  { value: 'judged_score', label: 'Judged Execution Score (Gymnastics, Diving, Figure Skating)' },
  { value: 'combat', label: 'Combat Rounds & Referee Decision (Boxing, Wrestling, Judo, MMA)' },
  { value: 'target_rounds', label: 'Target / Hole Rounds (Archery, Shooting, Golf, Darts)' },
  { value: 'cue_frames', label: 'Cue Frames & Ends (Snooker, Billiards, Curling)' },
  { value: 'bowling', label: 'Bowling (10 Frames & Pin Tally)' },
  { value: 'motorsport', label: 'Motorsport & Lap Timing (F1, MotoGP, Go-Karting)' },
  { value: 'kabaddi_khokho', label: 'Kabaddi / Kho Kho (Raids, Tackles, Innings)' },
  { value: 'rugby_gridiron', label: 'Rugby / American Football (Tries/TDs & Conversions)' },
  { value: 'baseball', label: 'Baseball (Innings, Runs, Hits, Errors)' },
  { value: 'chess', label: 'Chess (Moves, 1-0 / ½-½ / 0-1 Outcome)' },
  { value: 'esports', label: 'Esports (Rounds/Maps & Objectives)' },
  { value: 'tug_of_war', label: 'Tug of War (Best-of-3 Pulls)' },
  { value: 'custom', label: 'Custom Configurable Scoreboard' },
];

const EMPTY_CONFIG: SportEventConfig = {
  scorerTemplate: 'custom',
  periodLabel: 'Period',
  periodCount: 2,
  durationMinutes: 30,
  scoreUnit: 'Points',
  statFields: [],
  quickActions: [{ label: '+1 Point', points: 1 }],
};

export function SportsScoringView({
  onOpenMatchScorer,
}: {
  onOpenMatchScorer?: (matchId: number) => void;
}) {
  const { apiFetch, effectiveRole } = useAuth();
  const {
    sports,
    scoringRules,
    events,
    matches,
    houses,
    recentLedger,
    scoreCorrections,
    getHouse,
    getEvent,
    getSport,
    getPlayer,
    refreshAll,
  } = useCompetition();

  const [tab, setTab] = useState<'sports' | 'rules' | 'history'>('sports');
  const [quickMatchSport, setQuickMatchSport] = useState<Sport | null>(null);
  const [detailSport, setDetailSport] = useState<Sport | null>(null);

  // Directory filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [formatFilter, setFormatFilter] = useState<'All' | 'Team' | 'Individual'>('All');
  const [envFilter, setEnvFilter] = useState<'All' | 'Indoor' | 'Outdoor'>('All');
  const [ageFilter, setAgeFilter] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Create / Edit Sport modal
  const [showSportModal, setShowSportModal] = useState(false);
  const [editingSport, setEditingSport] = useState<Sport | null>(null);
  const [name, setName] = useState('');
  const [sportType, setSportType] = useState<SportType>('custom');
  const [sportCategory, setSportCategory] = useState('Team & Ball Sports');
  const [category, setCategory] = useState<'Team' | 'Individual' | 'Both'>('Team');
  const [environment, setEnvironment] = useState<'Indoor' | 'Outdoor' | 'Both'>('Outdoor');
  const [scoringFormat, setScoringFormat] = useState<
    'head_to_head' | 'placement' | 'sets' | 'innings' | 'timed_races'
  >('head_to_head');
  const [iconName, setIconName] = useState('Trophy');
  const [description, setDescription] = useState('');
  const [ageGroupsText, setAgeGroupsText] = useState('U-12, U-14, U-16, U-19, Open');
  const [genderText, setGenderText] = useState('Boys, Girls, Mixed');
  const [eventConfig, setEventConfig] = useState<SportEventConfig>(EMPTY_CONFIG);
  const [statFieldsText, setStatFieldsText] = useState('');
  const [quickActionsText, setQuickActionsText] = useState('+1 Point:1');

  // Rules editor state
  const [selectedRuleSportId, setSelectedRuleSportId] = useState<number>(sports[0]?.id || 0);
  const [selectedRuleFormat, setSelectedRuleFormat] = useState<'team' | 'individual'>('team');
  const [ruleDraft, setRuleDraft] = useState<Partial<ScoringRule>>({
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
  });

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canManageSports = effectiveRole === 'super_admin' || effectiveRole === 'sports_coordinator';
  const canEditRules = effectiveRole === 'super_admin';

  const allCategoryNames = useMemo(
    () =>
      Array.from(
        new Set([...DIRECTORY_CATEGORIES, ...sports.map((s) => s.sportCategory).filter(Boolean)]),
      ),
    [sports],
  );

  const allAgeOptions = useMemo(
    () =>
      Array.from(new Set(sports.flatMap((s) => s.ageGroups || []))).filter(Boolean),
    [sports],
  );

  const filteredSports = useMemo(() => {
    return sports.filter((sp) => {
      if (statusFilter === 'active' && !sp.isActive) return false;
      if (statusFilter === 'inactive' && sp.isActive) return false;
      if (categoryFilter !== 'All' && sp.sportCategory !== categoryFilter) return false;
      if (formatFilter !== 'All' && sp.category !== formatFilter && sp.category !== 'Both') {
        return false;
      }
      if (envFilter !== 'All' && sp.environment !== envFilter && sp.environment !== 'Both') {
        return false;
      }
      if (ageFilter !== 'All' && !(sp.ageGroups || []).includes(ageFilter)) return false;
      if (genderFilter !== 'All' && !(sp.genderCategories || []).includes(genderFilter)) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${sp.name} ${sp.sportCategory} ${sp.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    sports,
    statusFilter,
    categoryFilter,
    formatFilter,
    envFilter,
    ageFilter,
    genderFilter,
    search,
  ]);

  const loadRuleIntoEditor = (spId: number, fmt: 'team' | 'individual') => {
    setSelectedRuleSportId(spId);
    setSelectedRuleFormat(fmt);
    const existing = scoringRules.find((r) => r.sportId === spId && r.format === fmt);
    if (existing) {
      setRuleDraft(existing);
    } else {
      setRuleDraft({
        sportId: spId,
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
      });
    }
    setTab('rules');
  };

  const openCreateSportModal = () => {
    setEditingSport(null);
    setName('');
    setSportType('custom');
    setSportCategory('Team & Ball Sports');
    setCategory('Team');
    setEnvironment('Outdoor');
    setScoringFormat('head_to_head');
    setIconName('Trophy');
    setDescription('');
    setAgeGroupsText('U-12, U-14, U-16, U-19, Open');
    setGenderText('Boys, Girls, Mixed');
    setEventConfig({ ...EMPTY_CONFIG });
    setStatFieldsText('');
    setQuickActionsText('+1 Point:1');
    setErr(null);
    setShowSportModal(true);
  };

  const openEditSportModal = (sp: Sport) => {
    setEditingSport(sp);
    setName(sp.name);
    setSportType(sp.sportType);
    setSportCategory(sp.sportCategory || 'Custom Sports');
    setCategory(sp.category);
    setEnvironment(sp.environment || 'Outdoor');
    setScoringFormat(sp.scoringFormat);
    setIconName(sp.iconName || 'Trophy');
    setDescription(sp.description || '');
    setAgeGroupsText((sp.ageGroups || ['U-12', 'U-14', 'U-16', 'U-19', 'Open']).join(', '));
    setGenderText((sp.genderCategories || ['Boys', 'Girls', 'Mixed']).join(', '));
    const cfg = sp.eventConfig || EMPTY_CONFIG;
    setEventConfig(cfg);
    setStatFieldsText((cfg.statFields || []).join(', '));
    setQuickActionsText(
      (cfg.quickActions || [])
        .map((qa) => `${qa.label}:${qa.points}${qa.statKey ? `:${qa.statKey}` : ''}`)
        .join(', '),
    );
    setErr(null);
    setShowSportModal(true);
  };

  const parseQuickActions = (raw: string): SportQuickAction[] => {
    return raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [label, pts, statKey] = part.split(':').map((s) => s.trim());
        return {
          label: label || '+1',
          points: Number.isFinite(Number(pts)) ? Number(pts) : 1,
          ...(statKey ? { statKey } : {}),
        };
      });
  };

  const handleSaveSportModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const parsedAges = ageGroupsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedGenders = genderText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedStats = statFieldsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedActions = parseQuickActions(quickActionsText);

    const payload = {
      name: name.trim(),
      sportType,
      sportCategory: sportCategory.trim() || 'Custom Sports',
      category,
      environment,
      scoringFormat,
      iconName,
      description: description.trim() || null,
      ageGroups: parsedAges.length > 0 ? parsedAges : ['Open'],
      genderCategories: parsedGenders.length > 0 ? parsedGenders : ['Mixed'],
      eventConfig: {
        ...eventConfig,
        statFields: parsedStats,
        quickActions: parsedActions.length > 0 ? parsedActions : [{ label: '+1 Point', points: 1 }],
      },
    };

    try {
      if (editingSport) {
        await apiFetch(`/api/sports/${editingSport.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setMsg(`Updated "${payload.name}" configuration.`);
      } else {
        await apiFetch('/api/sports', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setMsg(`Added "${payload.name}" to the Sports Directory with default scoring rules.`);
      }
      setShowSportModal(false);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to save sport.');
    }
  };

  const handleToggleActive = async (sp: Sport) => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/sports/${sp.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !sp.isActive }),
      });
      setMsg(`${sp.name} ${sp.isActive ? 'deactivated' : 'activated'}.`);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to change sport status.');
    }
  };

  const handleBulkStatus = async (isActive: boolean) => {
    if (selectedIds.length === 0) return;
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/sports/bulk-status', {
        method: 'POST',
        body: JSON.stringify({ sportIds: selectedIds, isActive }),
      });
      setMsg(`${selectedIds.length} sport(s) ${isActive ? 'activated' : 'deactivated'}.`);
      setSelectedIds([]);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Bulk update failed.');
    }
  };

  const handleDeleteSport = async (sp: Sport) => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/sports/${sp.id}`, { method: 'DELETE' });
      setMsg(`Removed "${sp.name}" from Sports Directory.`);
      setSelectedIds((prev) => prev.filter((id) => id !== sp.id));
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to remove sport.');
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/scoring-rules', {
        method: 'PUT',
        body: JSON.stringify({
          ...ruleDraft,
          sportId: selectedRuleSportId,
          format: selectedRuleFormat,
        }),
      });
      setMsg('Scoring rule configuration saved and applied to leaderboard engine.');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to save scoring rule.');
    }
  };

  const activeRuleSport: Sport | undefined = useMemo(
    () => sports.find((s) => s.id === selectedRuleSportId) || sports[0],
    [sports, selectedRuleSportId],
  );

  // Sport detail statistics computation
  const detailStats = useMemo(() => {
    if (!detailSport) return null;
    const sportEvents = events.filter((e) => e.sportId === detailSport.id);
    const sportMatches = matches.filter((m) => sportEvents.some((e) => e.id === m.eventId));
    const sportLedger = recentLedger.filter((l) => l.sportId === detailSport.id);
    const houseStats = houses.map((h) => {
      const hLedger = sportLedger.filter((l) => l.houseId === h.id);
      return {
        house: h,
        points: hLedger.reduce((sum, x) => sum + x.totalPoints, 0),
        gold: hLedger.filter((x) => x.medal === 'gold').length,
        silver: hLedger.filter((x) => x.medal === 'silver').length,
        bronze: hLedger.filter((x) => x.medal === 'bronze').length,
        entries: sportEvents.filter((e) => e.participatingHouseIds.includes(h.id)).length,
      };
    });
    const playerTotals = new Map<number, { playerId: number; points: number; medals: number }>();
    for (const l of sportLedger) {
      if (!l.playerId) continue;
      const prev = playerTotals.get(l.playerId) || { playerId: l.playerId, points: 0, medals: 0 };
      prev.points += l.totalPoints;
      if (l.medal) prev.medals += 1;
      playerTotals.set(l.playerId, prev);
    }
    const topPlayers = Array.from(playerTotals.values()).sort((a, b) => b.points - a.points);
    return { sportEvents, sportMatches, houseStats, topPlayers };
  }, [detailSport, events, matches, recentLedger, houses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Sports Directory &amp; Advanced Scoring Engine
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {sports.filter((s) => s.isActive).length} active · {sports.length} total sports with
            sport-specific scoring templates, category filters, and audit history
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { id: 'sports', label: 'Sports Directory' },
              { id: 'rules', label: 'Scoring Rules' },
              { id: 'history', label: 'Score History' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {canManageSports && (
            <button
              type="button"
              onClick={openCreateSportModal}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 inline mr-1" />
              Add Custom Sport
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200">
          {err}
        </div>
      )}

      {/* TAB 1: FULL SPORTS DIRECTORY */}
      {tab === 'sports' && (
        <div className="space-y-4">
          {/* Category Pills & Multi-Criteria Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search sports (e.g. Cricket, Judo, F1, Archery)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Categories</option>
                {allCategoryNames.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value as any)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">Team &amp; Individual</option>
                <option value="Individual">Individual Sports</option>
                <option value="Team">Team Sports</option>
              </select>

              <select
                value={envFilter}
                onChange={(e) => setEnvFilter(e.target.value as any)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">Indoor &amp; Outdoor</option>
                <option value="Indoor">Indoor Sports</option>
                <option value="Outdoor">Outdoor Sports</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="active">Active Only</option>
                <option value="all">Active &amp; Inactive</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={ageFilter}
                  onChange={(e) => setAgeFilter(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="All">All Age Groups</option>
                  {allAgeOptions.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>

                <select
                  value={genderFilter}
                  onChange={(e) => setGenderFilter(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="All">Boys, Girls &amp; Mixed</option>
                  <option value="Boys">Boys</option>
                  <option value="Girls">Girls</option>
                  <option value="Mixed">Mixed</option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('All');
                    setFormatFilter('All');
                    setEnvFilter('All');
                    setAgeFilter('All');
                    setGenderFilter('All');
                    setStatusFilter('active');
                  }}
                  className="text-xs text-blue-700 dark:text-blue-400 hover:underline ml-1"
                >
                  Reset Filters
                </button>
                <span className="text-slate-500 font-mono ml-2">
                  Showing {filteredSports.length} of {sports.length}
                </span>
              </div>

              {canManageSports && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(
                        selectedIds.length === filteredSports.length
                          ? []
                          : filteredSports.map((s) => s.id),
                      )
                    }
                    className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <CheckSquare className="w-3.5 h-3.5 inline mr-1" />
                    {selectedIds.length === filteredSports.length && filteredSports.length > 0
                      ? 'Clear Selection'
                      : 'Select Visible'}
                  </button>
                  {selectedIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleBulkStatus(true)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        Activate ({selectedIds.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkStatus(false)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-700"
                      >
                        Deactivate ({selectedIds.length})
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {filteredSports.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
              <Sliders className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                No Matching Sports Found
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Try clearing your directory filters or add a custom sport to the platform.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredSports.map((sp) => {
                const spRules = scoringRules.filter((r) => r.sportId === sp.id);
                const spEventsCount = events.filter((e) => e.sportId === sp.id).length;
                const isSelected = selectedIds.includes(sp.id);

                return (
                  <div
                    key={sp.id}
                    className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col justify-between space-y-4 transition-colors ${
                      !sp.isActive
                        ? 'opacity-65 border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
                        : isSelected
                          ? 'border-blue-600'
                          : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                            <SportIcon name={sp.iconName} className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                              {sp.sportCategory} · {sp.environment}
                            </div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                              {sp.name}
                            </h3>
                          </div>
                        </div>

                        {canManageSports && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, sp.id] : prev.filter((id) => id !== sp.id),
                              );
                            }}
                            className="w-4 h-4 accent-blue-700 mt-1 shrink-0"
                            aria-label={`Select ${sp.name}`}
                          />
                        )}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {sp.category} · {sp.eventConfig?.periodCount || 2}{' '}
                        {sp.eventConfig?.periodLabel || 'Period'}(s) ·{' '}
                        {sp.eventConfig?.scoreUnit || 'Points'}
                        {!sp.isActive && (
                          <span className="ml-2 font-semibold text-amber-600">· INACTIVE</span>
                        )}
                      </div>

                      {sp.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {sp.description}
                        </p>
                      )}

                      <div className="text-[11px] text-slate-500 font-mono">
                        Ages: {(sp.ageGroups || []).join(', ')} ·{' '}
                        {(sp.genderCategories || []).join('/')} · {spEventsCount} event(s)
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {spRules.slice(0, 1).map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
                        >
                          <span className="capitalize font-medium">{r.format} Rule</span>
                          <span className="font-mono tabular-nums">
                            {r.firstPlacePoints}/{r.secondPlacePoints}/{r.thirdPlacePoints} pts ·
                            Win {r.winPoints}
                          </span>
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!sp.isActive}
                          onClick={() => setQuickMatchSport(sp)}
                          className="flex-1 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-45 whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 inline mr-1" />
                          Create Match
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailSport(sp)}
                          className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          title="View Details, History & Stats"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            loadRuleIntoEditor(
                              sp.id,
                              sp.category === 'Individual' ? 'individual' : 'team',
                            )
                          }
                          className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          title={canEditRules ? 'Configure Point Rules' : 'View Point Rules'}
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                        </button>
                        {canManageSports && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditSportModal(sp)}
                              className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                              title="Edit Sport & Event Config"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(sp)}
                              className={`px-2.5 py-2 text-xs font-medium rounded-lg border ${
                                sp.isActive
                                  ? 'border-amber-300 text-amber-700 hover:bg-amber-50'
                                  : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                              }`}
                              title={sp.isActive ? 'Deactivate Sport' : 'Activate Sport'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            {spEventsCount === 0 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteSport(sp)}
                                className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                title="Delete Unused Sport"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ADVANCED SCORING ENGINE CONFIGURATOR */}
      {tab === 'rules' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          {sports.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">
              Create at least one sport first to configure scoring rules.
            </p>
          ) : (
            <form onSubmit={handleSaveRule} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Select Sport
                  </label>
                  <select
                    value={activeRuleSport?.id || ''}
                    onChange={(e) => loadRuleIntoEditor(Number(e.target.value), selectedRuleFormat)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {allCategoryNames.map((cat) => {
                      const catSports = sports.filter((s) => s.sportCategory === cat);
                      if (catSports.length === 0) return null;
                      return (
                        <optgroup key={cat} label={cat}>
                          {catSports.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Competition Format
                  </label>
                  <div className="flex gap-2">
                    {(['team', 'individual'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() =>
                          loadRuleIntoEditor(activeRuleSport?.id || selectedRuleSportId, fmt)
                        }
                        className={`flex-1 py-2 text-xs font-semibold rounded-lg border capitalize ${
                          selectedRuleFormat === fmt
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {fmt} Scoring System
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Placement / Podium Points
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { key: 'firstPlacePoints', label: '1st Place (Gold)' },
                    { key: 'secondPlacePoints', label: '2nd Place (Silver)' },
                    { key: 'thirdPlacePoints', label: '3rd Place (Bronze)' },
                    { key: 'fourthPlacePoints', label: '4th Place' },
                  ].map((f) => (
                    <div key={f.key}>
                      <label className="block text-xs text-slate-500 mb-1">{f.label}</label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={(ruleDraft as any)[f.key] ?? 0}
                        onChange={(e) =>
                          setRuleDraft({ ...ruleDraft, [f.key]: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Head-to-Head Match Points &amp; Participation
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { key: 'winPoints', label: 'Match Win Points' },
                    { key: 'drawPoints', label: 'Draw / Tie Points' },
                    { key: 'lossPoints', label: 'Match Loss Points' },
                    { key: 'participationPoints', label: 'Participation Points' },
                  ].map((f) => (
                    <div key={f.key}>
                      <label className="block text-xs text-slate-500 mb-1">{f.label}</label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={(ruleDraft as any)[f.key] ?? 0}
                        onChange={(e) =>
                          setRuleDraft({ ...ruleDraft, [f.key]: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  ))}
                </div>

                <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    disabled={!canEditRules}
                    checked={Boolean(ruleDraft.enableParticipationPoints)}
                    onChange={(e) =>
                      setRuleDraft({ ...ruleDraft, enableParticipationPoints: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-700"
                  />
                  Enable automatic participation points for competing houses
                </label>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Bonuses, Penalties, Disqualifications &amp; Tie-Breaking
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">
                      Default Bonus Points
                    </label>
                    <input
                      type="number"
                      disabled={!canEditRules}
                      value={ruleDraft.bonusPoints ?? 0}
                      onChange={(e) =>
                        setRuleDraft({ ...ruleDraft, bonusPoints: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Penalty Deduction</label>
                    <input
                      type="number"
                      disabled={!canEditRules}
                      value={ruleDraft.penaltyDeduction ?? 2}
                      onChange={(e) =>
                        setRuleDraft({ ...ruleDraft, penaltyDeduction: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">
                      Disqualification Deduction
                    </label>
                    <input
                      type="number"
                      disabled={!canEditRules}
                      value={ruleDraft.disqualificationDeduction ?? 5}
                      onChange={(e) =>
                        setRuleDraft({
                          ...ruleDraft,
                          disqualificationDeduction: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Tie-Breaker Rule</label>
                    <select
                      disabled={!canEditRules}
                      value={ruleDraft.tieBreakerRule || 'shared_points'}
                      onChange={(e) =>
                        setRuleDraft({
                          ...ruleDraft,
                          tieBreakerRule: e.target.value as ScoringRule['tieBreakerRule'],
                        })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="shared_points">Share / Average Points</option>
                      <option value="head_to_head">Head-to-Head Priority</option>
                      <option value="goal_diff">Score / Goal Differential</option>
                      <option value="playoff">Require Tie-Breaker Playoff</option>
                    </select>
                  </div>
                </div>
              </div>

              {canEditRules && (
                <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                  >
                    Save Scoring Rule
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB 3: COMPLETE SCORE HISTORY & CORRECTIONS */}
      {tab === 'history' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                House Points Ledger (Verified Entries)
              </h3>
              <History className="w-4 h-4 text-slate-400" />
            </div>
            {recentLedger.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No approved points awarded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300 text-left">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">House</th>
                      <th className="px-4 py-3">Sport / Event</th>
                      <th className="px-4 py-3">Outcome</th>
                      <th className="px-4 py-3 text-right">Base</th>
                      <th className="px-4 py-3 text-right">Bonus</th>
                      <th className="px-4 py-3 text-right">Penalty</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3">Approved By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {recentLedger.map((row) => {
                      const h = getHouse(row.houseId);
                      const ev = getEvent(row.eventId);
                      const sp = getSport(row.sportId);
                      return (
                        <tr key={row.id}>
                          <td className="px-4 py-3 text-xs font-mono text-slate-500">
                            {new Date(row.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                            <span className="inline-flex items-center gap-2">
                              <HouseColorDot house={h} />
                              <span>{h?.name || `House #${row.houseId}`}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {sp?.name} · {ev?.name || `Event #${row.eventId}`}
                          </td>
                          <td className="px-4 py-3 uppercase text-xs font-semibold">
                            {row.outcome}
                            {row.medal ? ` (${row.medal})` : ''}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {row.basePoints}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600">
                            +{row.bonusPoints}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-red-600">
                            -{row.penaltyPoints}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                            {row.totalPoints}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">{row.approvedByName}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Score Corrections Audit Trail
              </h3>
            </div>
            {scoreCorrections.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No score corrections recorded.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {scoreCorrections.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Match #{c.matchId} · Changed by {c.changedByName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">Reason: {c.reason}</div>
                    </div>
                    <div className="text-right font-mono text-xs text-slate-500">
                      <div>
                        {c.previousData?.scoreA ?? '-'}–{c.previousData?.scoreB ?? '-'} →{' '}
                        {c.newData?.scoreA ?? '-'}–{c.newData?.scoreB ?? '-'}
                      </div>
                      <div>{new Date(c.createdAt).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SPORT DETAIL & STATS MODAL */}
      {detailSport && detailStats && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                  <SportIcon name={detailSport.iconName} className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xs text-slate-500">
                    {detailSport.sportCategory} · {detailSport.category} · {detailSport.environment}
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                    {detailSport.name}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailSport(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailSport.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300">{detailSport.description}</p>
            )}

            {/* Configuration Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500">Scorer Template</div>
                <div className="font-semibold mt-0.5 capitalize">
                  {(detailSport.eventConfig?.scorerTemplate || detailSport.scoringFormat).replace(/_/g, ' ')}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Periods &amp; Duration</div>
                <div className="font-semibold mt-0.5 font-mono">
                  {detailSport.eventConfig?.periodCount || 2} {detailSport.eventConfig?.periodLabel || 'Period'}s ·{' '}
                  {detailSport.eventConfig?.durationMinutes || 30}m
                </div>
              </div>
              <div>
                <div className="text-slate-500">Age Groups</div>
                <div className="font-semibold mt-0.5">
                  {(detailSport.ageGroups || []).join(', ')}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Categories</div>
                <div className="font-semibold mt-0.5">
                  {(detailSport.genderCategories || []).join(', ')}
                </div>
              </div>
            </div>

            {/* Participating Houses & Points */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Participating Houses &amp; Sport Standings
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {detailStats.houseStats.map((hs) => (
                  <div
                    key={hs.house.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <HouseColorDot house={hs.house} />
                      <span>{hs.house.name}</span>
                    </div>
                    <div className="mt-2 font-mono text-lg font-bold text-blue-700 dark:text-blue-400">
                      {hs.points} pts
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      G:{hs.gold} S:{hs.silver} B:{hs.bronze} · {hs.entries} ev
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Event History & Top Performers */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h4 className="text-sm font-semibold">
                  Event History ({detailStats.sportEvents.length})
                </h4>
                {detailStats.sportEvents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">No events held for {detailSport.name} yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto text-xs">
                    {detailStats.sportEvents.map((ev) => (
                      <div key={ev.id} className="py-2 flex justify-between gap-2">
                        <div>
                          <div className="font-semibold">{ev.name}</div>
                          <div className="text-slate-500">
                            {ev.ageGroup} · {ev.genderCategory} · {ev.eventDate}
                          </div>
                        </div>
                        <span className="uppercase font-mono text-blue-700 dark:text-blue-400">
                          {ev.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h4 className="text-sm font-semibold">
                  Player &amp; Contributor Statistics ({detailStats.topPlayers.length})
                </h4>
                {detailStats.topPlayers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No individual athlete statistics recorded for {detailSport.name} yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto text-xs">
                    {detailStats.topPlayers.slice(0, 6).map((tp) => {
                      const pl = getPlayer(tp.playerId);
                      const h = pl ? getHouse(pl.houseId) : undefined;
                      return (
                        <div key={tp.playerId} className="py-2 flex justify-between items-center">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <HouseColorDot house={h} />
                            {pl?.name || `Athlete #${tp.playerId}`}
                          </span>
                          <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                            {tp.points} pts · {tp.medals} medals
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT SPORT & CONFIGURABLE EVENT TEMPLATE MODAL */}
      {showSportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSportModal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {editingSport ? `Configure ${editingSport.name}` : 'Add Sport to Directory'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Sport Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ultimate Frisbee, Futsal"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Directory Category
                </label>
                <select
                  value={sportCategory}
                  onChange={(e) => setSportCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {DIRECTORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Format
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Team">Team</option>
                  <option value="Individual">Individual</option>
                  <option value="Both">Both</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Environment
                </label>
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Outdoor">Outdoor</option>
                  <option value="Indoor">Indoor</option>
                  <option value="Both">Both</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Scoring Format
                </label>
                <select
                  value={scoringFormat}
                  onChange={(e) => setScoringFormat(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="head_to_head">Head-to-Head</option>
                  <option value="sets">Sets / Games</option>
                  <option value="innings">Innings</option>
                  <option value="timed_races">Timed Races</option>
                  <option value="placement">Placement / Judged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Icon
                </label>
                <select
                  value={iconName}
                  onChange={(e) => setIconName(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {AVAILABLE_SPORT_ICONS.map((ic) => (
                    <option key={ic} value={ic}>
                      {ic}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Sport-Specific Event Configuration &amp; Live Scorer Template
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Live Scorer Template</label>
                <select
                  value={eventConfig.scorerTemplate}
                  onChange={(e) =>
                    setEventConfig({
                      ...eventConfig,
                      scorerTemplate: e.target.value as ScorerTemplate,
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {SCORER_TEMPLATE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Period Label</label>
                  <input
                    type="text"
                    value={eventConfig.periodLabel}
                    onChange={(e) => setEventConfig({ ...eventConfig, periodLabel: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Periods</label>
                  <input
                    type="number"
                    min={1}
                    value={eventConfig.periodCount}
                    onChange={(e) =>
                      setEventConfig({ ...eventConfig, periodCount: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Duration (mins)</label>
                  <input
                    type="number"
                    min={1}
                    value={eventConfig.durationMinutes}
                    onChange={(e) =>
                      setEventConfig({ ...eventConfig, durationMinutes: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Score Unit</label>
                  <input
                    type="text"
                    value={eventConfig.scoreUnit}
                    onChange={(e) => setEventConfig({ ...eventConfig, scoreUnit: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Stat Fields (comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Assists, Rebounds, Fouls"
                    value={statFieldsText}
                    onChange={(e) => setStatFieldsText(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Quick Score Buttons (Label:Points)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +1 Goal:1, +3 Bonus:3"
                    value={quickActionsText}
                    onChange={(e) => setQuickActionsText(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Available Age Groups
                </label>
                <input
                  type="text"
                  value={ageGroupsText}
                  onChange={(e) => setAgeGroupsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Gender Categories
                </label>
                <input
                  type="text"
                  value={genderText}
                  onChange={(e) => setGenderText(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Description &amp; Rules Summary
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSportModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                {editingSport ? 'Save Sport Configuration' : 'Create Sport'}
              </button>
            </div>
          </form>
        </div>
      )}

      <QuickMatchModal
        sport={quickMatchSport}
        onClose={() => setQuickMatchSport(null)}
        onMatchStarted={(matchId) => onOpenMatchScorer?.(matchId)}
      />
    </div>
  );
}
