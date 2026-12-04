import React, { useEffect, useState } from 'react';
import { Maximize2, Medal, Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { getHouseTheme, HouseColorDot, HouseEmblem } from '../lib/houseStyles.tsx';
import { LeaderboardPayload } from '../types/competition.ts';

export function LeaderboardView({ onOpenProjector }: { onOpenProjector: () => void }) {
  const { apiFetch } = useAuth();
  const { academicYears, sports, events, leaderboard, selectedYear, setSelectedYear } =
    useCompetition();

  const [sportId, setSportId] = useState<string>('');
  const [eventId, setEventId] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [filteredData, setFilteredData] = useState<LeaderboardPayload | null>(leaderboard);
  const [loadingFilter, setLoadingFilter] = useState(false);

  useEffect(() => {
    setFilteredData(leaderboard);
  }, [leaderboard]);

  useEffect(() => {
    let active = true;
    const fetchFiltered = async () => {
      if (!sportId && !eventId && !dateFilter && selectedYear === leaderboard?.academicYear) {
        setFilteredData(leaderboard);
        return;
      }
      setLoadingFilter(true);
      try {
        const params = new URLSearchParams();
        if (selectedYear) params.set('academicYear', selectedYear);
        if (sportId) params.set('sportId', sportId);
        if (eventId) params.set('eventId', eventId);
        if (dateFilter) params.set('date', dateFilter);
        const data = await apiFetch<LeaderboardPayload>(`/api/leaderboard?${params.toString()}`);
        if (active) setFilteredData(data);
      } catch {
        // keep existing
      } finally {
        if (active) setLoadingFilter(false);
      }
    };
    fetchFiltered();
    return () => {
      active = false;
    };
  }, [selectedYear, sportId, eventId, dateFilter, leaderboard, apiFetch]);

  const standings = filteredData?.standings || [];
  const timeline = filteredData?.timeline || [];

  const availableDates = Array.from(new Set(events.map((e) => e.eventDate))).sort();

  const barData = standings.map((s) => ({
    name: s.name,
    slug: s.slug,
    Points: s.totalPoints,
    Gold: s.goldMedals,
    Silver: s.silverMedals,
    Bronze: s.bronzeMedals,
    colorHex: s.colorHex,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Overall House Leaderboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live standings, medal tally, and sport-wise points breakdown · Academic Year{' '}
            {selectedYear}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenProjector}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-700 text-white hover:bg-slate-800 dark:hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5 inline mr-1.5" />
          Projector Display Mode
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Academic Year (Type or Select)
          </label>
          <input
            type="text"
            list="leaderboard-academic-years"
            value={selectedYear}
            placeholder="e.g. 2026-2027"
            onChange={(e) => setSelectedYear(e.target.value)}
            className="w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <datalist id="leaderboard-academic-years">
            {Array.from(
              new Set([
                ...academicYears.map((y) => y.yearLabel),
                ...events.map((ev) => ev.academicYear),
              ]),
            ).map((yr) => (
              <option key={yr} value={yr} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Filter by Sport
          </label>
          <select
            value={sportId}
            onChange={(e) => {
              setSportId(e.target.value);
              setEventId('');
            }}
            className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All Sports</option>
            {sports.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Filter by Event
          </label>
          <select
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All Events</option>
            {events
              .filter((ev) => !sportId || ev.sportId === Number(sportId))
              .map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({ev.ageGroup})
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Filter by Competition Day
          </label>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="">All Days</option>
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              setSportId('');
              setEventId('');
              setDateFilter('');
            }}
            className="w-full px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* Animated Podium Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {standings.map((house) => {
          const theme = getHouseTheme(house);
          return (
            <motion.div
              key={house.houseId}
              layout
              transition={{ type: 'spring', stiffness: 280, damping: 28 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div className="h-1.5 w-full border-b border-slate-200 dark:border-slate-700" style={theme.topBarStyle} />
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <HouseEmblem house={house} size="md" />
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <HouseColorDot house={house} />
                        <span>Rank #{house.rank}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">{house.name}</h3>
                    </div>
                  </div>
                  {house.rank === 1 && house.totalPoints > 0 && (
                    <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Total Points</div>
                    <div className="text-3xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {house.totalPoints}
                    </div>
                  </div>
                  <div className="text-right text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    <div>
                      G {house.goldMedals} · S {house.silverMedals} · B {house.bronzeMedals}
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      {house.eventsWon} won · {house.eventsParticipated} entered
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Main Standings Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Official Championship Standings
          </h2>
          {loadingFilter && (
            <span className="text-xs text-slate-500">Recalculating standings...</span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300 text-left">
              <tr>
                <th className="px-5 py-3">Rank</th>
                <th className="px-5 py-3">House</th>
                <th className="px-5 py-3 text-right">Gold</th>
                <th className="px-5 py-3 text-right">Silver</th>
                <th className="px-5 py-3 text-right">Bronze</th>
                <th className="px-5 py-3 text-right">Total Medals</th>
                <th className="px-5 py-3 text-right">Events Won</th>
                <th className="px-5 py-3 text-right">Participated</th>
                <th className="px-5 py-3 text-right">Total Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {standings.map((h) => (
                <tr key={h.houseId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3.5 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    #{h.rank}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <HouseEmblem house={h} size="sm" />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>{h.name}</span>
                          <HouseColorDot house={h} />
                        </div>
                        <div className="text-xs text-slate-500">
                          {h.registeredPlayers} registered athletes
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                    {h.goldMedals}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {h.silverMedals}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-orange-700 dark:text-orange-400">
                    {h.bronzeMedals}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums font-medium">
                    {h.totalMedals}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums">{h.eventsWon}</td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                    {h.eventsParticipated}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-base font-bold text-blue-700 dark:text-blue-400">
                    {h.totalPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Points Comparison & Performance Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            House Points Comparison
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="Points" radius={[6, 6, 0, 0]}>
                  {barData.map((entry) => {
                    const theme = getHouseTheme(entry);
                    return (
                      <Cell
                        key={entry.name}
                        fill={theme.chartFill}
                        stroke={theme.chartStroke}
                        strokeWidth={1.5}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Cumulative Points Progression
          </h3>
          {timeline.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-sm text-slate-500">
              <Medal className="w-8 h-8 text-slate-300 mb-2" />
              <span>Progression graph populates as match results are approved.</span>
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  {standings.map((h) => {
                    const theme = getHouseTheme(h);
                    return (
                      <Area
                        key={h.houseId}
                        type="monotone"
                        dataKey={h.name}
                        stroke={theme.chartStroke}
                        fill={theme.chartFill}
                        fillOpacity={theme.isPeaceWhite ? 0.35 : 0.14}
                        strokeWidth={2}
                      />
                    );
                  })}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Sport-wise Points Breakdown Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Sport-Wise House Points Breakdown
          </h2>
        </div>
        {sports.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No sports created yet. Points per sport will appear here once sports and events are scored.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300 text-left">
                <tr>
                  <th className="px-5 py-3">Sport</th>
                  {standings.map((h) => (
                    <th key={h.houseId} className="px-5 py-3 text-right">
                      {h.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sports.map((sp) => (
                  <tr key={sp.id}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                      {sp.name}
                      <span className="text-xs text-slate-500 ml-2">· {sp.category}</span>
                    </td>
                    {standings.map((h) => {
                      const entry = h.sportBreakdown.find((sb) => sb.sportId === sp.id);
                      return (
                        <td
                          key={h.houseId}
                          className="px-5 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200"
                        >
                          {entry ? `${entry.points} pts` : '0 pts'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
