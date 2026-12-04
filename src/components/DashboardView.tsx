import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Play,
  PlusCircle,
  Radio,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { getHouseTheme, HouseColorDot, HouseEmblem } from '../lib/houseStyles.tsx';
import { SportIcon } from '../lib/sportIcons.tsx';
import { Sport } from '../types/competition.ts';
import { QuickMatchModal } from './QuickMatchModal.tsx';

export function DashboardView({
  onNavigate,
  onOpenMatchScorer,
}: {
  onNavigate: (view: string) => void;
  onOpenMatchScorer: (matchId: number) => void;
}) {
  const { effectiveRole, dbUser } = useAuth();
  const {
    settings,
    sports,
    events,
    players,
    matches,
    leaderboard,
    recentLedger,
    getHouse,
    getEvent,
    getSport,
  } = useCompetition();

  const [quickMatchSport, setQuickMatchSport] = useState<Sport | null>(null);
  const [dashCategory, setDashCategory] = useState<string>('All');
  const standings = leaderboard?.standings || [];
  const leadingHouse = standings[0];

  const activeSports = useMemo(() => sports.filter((s) => s.isActive), [sports]);
  const sportCategories = useMemo(
    () => ['All', ...Array.from(new Set(activeSports.map((s) => s.sportCategory)))],
    [activeSports],
  );
  const displayedSports = useMemo(
    () =>
      dashCategory === 'All'
        ? activeSports
        : activeSports.filter((s) => s.sportCategory === dashCategory),
    [activeSports, dashCategory],
  );

  const completedCount = matches.filter((m) => m.status === 'approved').length;
  const liveMatches = matches.filter((m) => m.status === 'live');
  const pendingApprovalMatches = matches.filter((m) => m.status === 'submitted');
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming');

  const assignedHouse = dbUser?.houseId ? getHouse(dbUser.houseId) : undefined;
  const assignedHouseStanding = assignedHouse
    ? standings.find((s) => s.houseId === assignedHouse.id)
    : undefined;

  const refereeMatches =
    effectiveRole === 'referee'
      ? matches.filter(
          (m) =>
            (!m.refereeUserId || m.refereeUserId === dbUser?.id) &&
            ['upcoming', 'live', 'submitted'].includes(m.status),
        )
      : [];

  return (
    <div className="space-y-6">
      {/* Asymmetric Split Hero + Action Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[260px]">
          <img
            src="/src/assets/images/stadium_hero_banner_1796401262182.jpg"
            alt="Collegiate Sports Stadium"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover absolute inset-0"
          />
          <div className="relative z-10 h-full bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/40 p-6 md:p-8 flex flex-col justify-between">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-blue-300">
                  {settings?.schoolName || 'Meridian Collegiate Academy'} ·{' '}
                  {leaderboard?.academicYear || '2026-2027'}
                </div>
                <h1 className="text-2xl md:text-3xl font-extrabold text-white mt-1 max-w-xl">
                  {settings?.competitionTitle || 'Annual Inter-House Championship'}
                </h1>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-white text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                Live Leaderboard
                <ArrowRight className="w-3.5 h-3.5 inline ml-1.5" />
              </button>
            </div>

            <div className="pt-8 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {leadingHouse && <HouseEmblem house={leadingHouse} size="md" />}
                <div>
                  <div className="text-xs text-slate-300">Current Leading House</div>
                  <div className="text-lg font-bold text-white flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    {leadingHouse && leadingHouse.totalPoints > 0
                      ? `${leadingHouse.name} House (${leadingHouse.totalPoints} pts)`
                      : 'Season Opening — Ready for First Results'}
                  </div>
                </div>
              </div>
              <div className="text-xs font-mono text-slate-300 capitalize">
                Workspace: {effectiveRole.replace('_', ' ')}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Command & Quick Actions Panel */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Tournament Operations
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jump directly to adding players, creating events, or scoring live matches.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('players')}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left transition-colors"
            >
              <UserPlus className="w-4 h-4 text-blue-700 dark:text-blue-400 mb-1.5" />
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Add Players</div>
              <div className="text-[11px] text-slate-500">{players.length} registered</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left transition-colors"
            >
              <PlusCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 mb-1.5" />
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Events &amp; Fixtures
              </div>
              <div className="text-[11px] text-slate-500">{events.length} scheduled</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('houses')}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left transition-colors"
            >
              <Users className="w-4 h-4 text-blue-700 dark:text-blue-400 mb-1.5" />
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                House Details
              </div>
              <div className="text-[11px] text-slate-500">Captains &amp; Logos</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="p-3 rounded-xl bg-blue-700 text-white hover:bg-blue-800 text-left transition-colors"
            >
              <Radio className="w-4 h-4 mb-1.5" />
              <div className="text-xs font-semibold">Live Scorer</div>
              <div className="text-[11px] text-blue-100">{liveMatches.length} active now</div>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[11px] text-slate-500">Active Sports</div>
              <div className="text-base font-mono font-bold tabular-nums">{activeSports.length}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Completed</div>
              <div className="text-base font-mono font-bold tabular-nums">{completedCount}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Upcoming</div>
              <div className="text-base font-mono font-bold tabular-nums">
                {upcomingMatches.length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Four Houses Live Standings Strip (Unity #2563EB, Freedom #DC2626, Equality #16A34A, Peace #FFFFFF) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {standings.map((h) => {
          const theme = getHouseTheme(h);
          return (
            <button
              key={h.houseId}
              type="button"
              onClick={() => onNavigate('houses')}
              className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl overflow-hidden transition-colors"
            >
              <div className="h-1.5 w-full border-b border-slate-200 dark:border-slate-700" style={theme.topBarStyle} />
              <div className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <HouseEmblem house={h} size="md" />
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 font-mono">Rank #{h.rank}</div>
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {h.name}
                      </div>
                    </div>
                  </div>
                  <HouseColorDot house={h} />
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
                  <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {h.totalPoints}{' '}
                    <span className="text-xs font-normal text-slate-500">pts</span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    G {h.goldMedals} · S {h.silverMedals} · B {h.bronzeMedals}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* All Sports Quick Launcher: Click Any Sport to Create Match & Count Live Score */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Sports Directory Quick Launch — Click Any Sport to Create Match &amp; Score Live
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeSports.length} active sports across {sportCategories.length - 1} categories
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sports')}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Open Full Directory &amp; Rules
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {sportCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setDashCategory(cat)}
              className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                dashCategory === cat
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 max-h-[380px] overflow-y-auto pr-1">
          {displayedSports.map((sp) => {
            const spLiveCount = matches.filter((m) => {
              const ev = getEvent(m.eventId);
              return ev?.sportId === sp.id && m.status === 'live';
            }).length;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => setQuickMatchSport(sp)}
                className="group p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 text-left transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <SportIcon
                      name={sp.iconName}
                      className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0"
                    />
                    <span className="font-bold text-xs text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-400 truncate">
                      {sp.name}
                    </span>
                  </div>
                  <Play className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0 mt-0.5" />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="truncate">{sp.eventConfig?.scoreUnit || sp.scoringFormat.replace('_', ' ')}</span>
                  {spLiveCount > 0 && (
                    <span className="font-mono font-semibold text-red-600 dark:text-red-400">
                      {spLiveCount} live
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Role-Specific Panels */}
      {effectiveRole === 'coach' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {assignedHouse?.logoUrl && (
              <img
                src={assignedHouse.logoUrl}
                alt={assignedHouse.name}
                className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white"
              />
            )}
            <div>
              <div className="text-xs text-slate-500">Assigned Coach Portal</div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {assignedHouse ? `${assignedHouse.name} House` : 'No House Assigned Yet'}
              </h2>
              <p className="text-xs text-slate-500">
                {assignedHouseStanding
                  ? `Rank #${assignedHouseStanding.rank} · ${assignedHouseStanding.totalPoints} pts · ${assignedHouseStanding.registeredPlayers} athletes`
                  : 'Assign your house in Admin & Settings -> Users & Roles.'}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigate('players')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
            >
              Manage Roster
            </button>
          </div>
        </div>
      )}

      {effectiveRole === 'referee' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Assigned Officiating Queue ({refereeMatches.length})
          </h2>
          {refereeMatches.length === 0 ? (
            <p className="text-sm text-slate-500">No active matches assigned for scoring.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {refereeMatches.map((m) => {
                const ev = getEvent(m.eventId);
                const hA = getHouse(m.houseAId);
                const hB = getHouse(m.houseBId);
                return (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs text-slate-500">
                        {ev?.name} · {m.roundName}
                      </div>
                      <div className="font-semibold text-sm">
                        {hA?.name || 'TBD'} vs {hB?.name || 'TBD'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMatchScorer(m.id)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                    >
                      Open Scorer
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Pending Approvals Alert (Super Admin) */}
      {effectiveRole === 'super_admin' && pendingApprovalMatches.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Submitted Results Awaiting Approval ({pendingApprovalMatches.length})
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingApprovalMatches.map((m) => {
              const ev = getEvent(m.eventId);
              const hA = getHouse(m.houseAId);
              const hB = getHouse(m.houseBId);
              return (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="text-sm">
                    <span className="font-semibold">{ev?.name}</span> · {m.roundName} —{' '}
                    <span className="font-mono">
                      {hA?.name || 'TBD'} {m.scoreA} : {m.scoreB} {hB?.name || 'TBD'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMatchScorer(m.id)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                  >
                    Review &amp; Approve
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom 2-Column Feed: Upcoming Fixtures & Latest Points */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              <Calendar className="w-4 h-4 inline mr-1.5 text-blue-700 dark:text-blue-400" />
              Active &amp; Upcoming Fixtures
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              All Fixtures
            </button>
          </div>
          {liveMatches.length === 0 && upcomingMatches.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No fixtures scheduled yet. Create an event to generate matches.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[...liveMatches, ...upcomingMatches].slice(0, 6).map((m) => {
                const ev = getEvent(m.eventId);
                const hA = getHouse(m.houseAId);
                const hB = getHouse(m.houseBId);
                return (
                  <div
                    key={m.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {m.participantHouseIds.length > 2
                          ? ev?.name || 'Multi-House Final'
                          : `${hA?.name || 'TBD'} vs ${hB?.name || 'TBD'}`}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {ev?.name} · {m.scheduledDate} {m.scheduledTime} · {m.venue}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMatchScorer(m.id)}
                      className="px-3 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {m.status === 'live' ? `Live (${m.scoreA}-${m.scoreB})` : 'Score'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              <CheckCircle2 className="w-4 h-4 inline mr-1.5 text-emerald-600" />
              Latest Verified Points
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sports')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              Full Ledger
            </button>
          </div>
          {recentLedger.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No approved results recorded yet. Once matches are approved, points appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {recentLedger.slice(0, 8).map((l) => {
                const h = getHouse(l.houseId);
                const ev = getEvent(l.eventId);
                const sp = getSport(l.sportId);
                return (
                  <div key={l.id} className="px-5 py-3 flex items-center justify-between text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white truncate">
                        {h?.name} — {l.outcome.toUpperCase()}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {sp?.name} · {ev?.name}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums shrink-0 ml-2">
                      +{l.totalPoints}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <QuickMatchModal
        sport={quickMatchSport}
        onClose={() => setQuickMatchSport(null)}
        onMatchStarted={(matchId) => onOpenMatchScorer(matchId)}
      />
    </div>
  );
}
