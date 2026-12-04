import React, { useEffect, useMemo, useState } from 'react';
import { Play, Plus, Radio, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { HouseColorDot } from '../lib/houseStyles.tsx';
import { SportIcon } from '../lib/sportIcons.tsx';
import { Sport } from '../types/competition.ts';
import { QuickMatchModal } from './QuickMatchModal.tsx';
import { SportScorerPanel } from './SportScorerPanel.tsx';

export function LiveScoringView({ initialMatchId }: { initialMatchId?: number | null }) {
  const { effectiveRole, dbUser } = useAuth();
  const { matches, sports, getEvent, getSport, getHouse, refreshAll } = useCompetition();
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(initialMatchId || null);
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [search, setSearch] = useState('');
  const [quickMatchSport, setQuickMatchSport] = useState<Sport | null>(null);
  const [showSportPicker, setShowSportPicker] = useState(false);
  const [pickerCategory, setPickerCategory] = useState('All');

  const activeSports = useMemo(() => sports.filter((s) => s.isActive), [sports]);
  const pickerCategories = useMemo(
    () => ['All', ...Array.from(new Set(activeSports.map((s) => s.sportCategory)))],
    [activeSports],
  );
  const pickerSports = useMemo(
    () =>
      pickerCategory === 'All'
        ? activeSports
        : activeSports.filter((s) => s.sportCategory === pickerCategory),
    [activeSports, pickerCategory],
  );

  useEffect(() => {
    if (initialMatchId) {
      setSelectedMatchId(initialMatchId);
    }
  }, [initialMatchId]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (effectiveRole === 'referee' && m.refereeUserId && m.refereeUserId !== dbUser?.id) {
        return false;
      }
      if (statusFilter === 'active' && !['live', 'upcoming', 'submitted'].includes(m.status)) {
        return false;
      }
      if (statusFilter !== 'all' && statusFilter !== 'active' && m.status !== statusFilter) {
        return false;
      }
      if (search.trim()) {
        const ev = getEvent(m.eventId);
        const sp = ev ? getSport(ev.sportId) : undefined;
        const hA = getHouse(m.houseAId);
        const hB = getHouse(m.houseBId);
        const hay = `${ev?.name || ''} ${sp?.name || ''} ${hA?.name || ''} ${hB?.name || ''} ${m.roundName}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [matches, statusFilter, search, effectiveRole, dbUser, getEvent, getSport, getHouse]);

  const activeMatch = useMemo(() => {
    if (selectedMatchId) {
      const found = matches.find((m) => m.id === selectedMatchId);
      if (found) return found;
    }
    return (
      filteredMatches.find((m) => m.status === 'live') ||
      filteredMatches.find((m) => m.status === 'submitted') ||
      filteredMatches[0] ||
      matches[0] ||
      null
    );
  }, [selectedMatchId, matches, filteredMatches]);

  const activeEvent = activeMatch ? getEvent(activeMatch.eventId) : undefined;
  const activeSport = activeEvent ? getSport(activeEvent.sportId) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Live Match Scoring</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Click any sport to create a live match or select an existing fixture to count scores
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSportPicker((v) => !v)}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 inline mr-1" />
            New Match by Sport
          </button>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search matches..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { id: 'active', label: 'Active' },
              { id: 'live', label: 'Live' },
              { id: 'submitted', label: 'Pending Approval' },
              { id: 'approved', label: 'Approved' },
              { id: 'all', label: 'All' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Sport Quick-Pick Bar (Always accessible via New Match by Sport, or shown when no matches yet) */}
      {(showSportPicker || matches.length === 0) && activeSports.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Choose a Sport to Start a Live Match &amp; Count Score
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={pickerCategory}
                onChange={(e) => setPickerCategory(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {pickerCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {showSportPicker && matches.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSportPicker(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                >
                  Hide
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {pickerSports.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setQuickMatchSport(sp)}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 text-left transition-colors"
              >
                <div className="font-semibold text-xs text-slate-900 dark:text-white flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 truncate">
                    <SportIcon name={sp.iconName} className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{sp.name}</span>
                  </span>
                  <Play className="w-3 h-3 text-blue-700 shrink-0" />
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  {sp.eventConfig?.scoreUnit || sp.scoringFormat.replace('_', ' ')}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {matches.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <Radio className="w-9 h-9 text-slate-300 mx-auto mb-2" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Select Any Sport Above to Start Your First Live Match
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Pick any sport above to choose houses, type player names if needed, and immediately
            count live scores.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Match Selector Rail */}
          <div className="xl:col-span-4 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
            {filteredMatches.length === 0 ? (
              <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-500 text-center">
                No matches match this filter.
              </div>
            ) : (
              filteredMatches.map((m) => {
                const ev = getEvent(m.eventId);
                const sp = ev ? getSport(ev.sportId) : undefined;
                const hA = getHouse(m.houseAId);
                const hB = getHouse(m.houseBId);
                const selected = activeMatch?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMatchId(m.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors ${
                      selected
                        ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-600 dark:border-blue-500'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {sp?.name || 'Sport'} · {m.roundName}
                      </span>
                      <span
                        className={`font-semibold uppercase ${
                          m.status === 'live'
                            ? 'text-red-600 dark:text-red-400'
                            : m.status === 'submitted'
                              ? 'text-amber-600 dark:text-amber-400'
                              : m.status === 'approved'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500'
                        }`}
                      >
                        {m.status}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {m.participantHouseIds && m.participantHouseIds.length > 2 ? (
                          ev?.name || 'Multi-House Final'
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <HouseColorDot house={hA} />
                            <span>{hA?.name || 'TBD'}</span>
                            <span className="text-slate-400 font-normal">vs</span>
                            <HouseColorDot house={hB} />
                            <span>{hB?.name || 'TBD'}</span>
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {m.scoreA} – {m.scoreB}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {m.scheduledDate} · {m.scheduledTime} · {m.venue}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Active Sport Scorer */}
          <div className="xl:col-span-8">
            {activeMatch && activeEvent && activeSport ? (
              <SportScorerPanel
                match={activeMatch}
                event={activeEvent}
                sport={activeSport}
                onRefresh={refreshAll}
              />
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
                Select a match from the list to open its sport-specific scoreboard.
              </div>
            )}
          </div>
        </div>
      )}

      <QuickMatchModal
        sport={quickMatchSport}
        onClose={() => setQuickMatchSport(null)}
        onMatchStarted={(matchId) => {
          setSelectedMatchId(matchId);
          setStatusFilter('active');
          setShowSportPicker(false);
        }}
      />
    </div>
  );
}
