import React from 'react';
import { Maximize2, Minimize2, Trophy } from 'lucide-react';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { getHouseTheme, HouseColorDot, HouseEmblem } from '../lib/houseStyles.tsx';

export function ProjectorMode({ onExit }: { onExit: () => void }) {
  const { settings, leaderboard, matches, getEvent, getSport, getHouse } = useCompetition();

  const standings = leaderboard?.standings || [];
  const liveMatches = matches.filter((m) => m.status === 'live');
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming').slice(0, 4);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white overflow-y-auto p-6 md:p-10 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm font-medium text-blue-400">
              InterLeague · {settings?.schoolName || 'Meridian Collegiate Academy'} ·{' '}
              {leaderboard?.academicYear || '2026-2027'}
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight mt-1">
              {settings?.competitionTitle || 'Annual Inter-House Championship'} — Live Leaderboard
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 whitespace-nowrap"
        >
          <Minimize2 className="w-4 h-4 inline mr-1.5" />
          Exit Display Mode
        </button>
      </div>

      {/* Main 4-House Standings */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 my-8">
        {standings.map((h) => {
          const theme = getHouseTheme(h);
          return (
            <div
              key={h.houseId}
              className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div className="h-2 w-full" style={{ backgroundColor: theme.hex }} />
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <HouseEmblem house={h} size="lg" />
                    <div>
                      <div className="flex items-center gap-2 text-sm font-mono text-slate-400">
                        <HouseColorDot house={h} />
                        <span>RANK #{h.rank}</span>
                      </div>
                      <div className="text-2xl font-bold">{h.name}</div>
                    </div>
                  </div>
                  {h.rank === 1 && h.totalPoints > 0 && <Trophy className="w-8 h-8 text-amber-400" />}
                </div>

                <div className="mt-8 pt-6 border-t border-slate-800 flex items-end justify-between">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-slate-400">Total Points</div>
                    <div className="text-5xl font-mono font-extrabold tabular-nums text-blue-400 mt-1">
                      {h.totalPoints}
                    </div>
                  </div>
                  <div className="text-right font-mono text-sm space-y-1 text-slate-300 tabular-nums">
                    <div>Gold: {h.goldMedals}</div>
                    <div>Silver: {h.silverMedals}</div>
                    <div>Bronze: {h.bronzeMedals}</div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live & Upcoming Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6 border-t border-slate-800">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-red-400 mb-3">
            Live Matches In Progress ({liveMatches.length})
          </h2>
          {liveMatches.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-400">
              No matches currently active on the field.
            </div>
          ) : (
            <div className="space-y-3">
              {liveMatches.map((m) => {
                const ev = getEvent(m.eventId);
                const sp = ev ? getSport(ev.sportId) : undefined;
                const hA = getHouse(m.houseAId);
                const hB = getHouse(m.houseBId);
                return (
                  <div
                    key={m.id}
                    className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-xs text-slate-400">
                        {sp?.name} · {ev?.name} · {m.roundName}
                      </div>
                      <div className="text-lg font-bold mt-0.5">
                        {hA?.name || 'TBD'} vs {hB?.name || 'TBD'}
                      </div>
                    </div>
                    <div className="text-3xl font-mono font-bold tabular-nums text-white">
                      {m.scoreA} – {m.scoreB}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-blue-400 mb-3">
            Upcoming Schedule
          </h2>
          {upcomingMatches.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-400">
              All scheduled fixtures have been completed.
            </div>
          ) : (
            <div className="space-y-2.5">
              {upcomingMatches.map((m) => {
                const ev = getEvent(m.eventId);
                const hA = getHouse(m.houseAId);
                const hB = getHouse(m.houseBId);
                return (
                  <div
                    key={m.id}
                    className="px-4 py-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between text-sm"
                  >
                    <div>
                      <span className="font-semibold">{ev?.name}</span> ·{' '}
                      <span className="text-slate-400">
                        {m.participantHouseIds.length > 2
                          ? 'Multi-House'
                          : `${hA?.name || 'TBD'} vs ${hB?.name || 'TBD'}`}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-blue-300">
                      {m.scheduledTime} · {m.venue}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 text-xs text-slate-500 flex items-center justify-between">
        <span>Real-time synchronized championship display</span>
        <span>
          <Maximize2 className="w-3 h-3 inline mr-1" />
          Press F11 for full browser kiosk view
        </span>
      </div>
    </div>
  );
}
