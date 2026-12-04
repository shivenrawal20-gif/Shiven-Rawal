import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { getHouseTheme, HouseColorDot } from '../lib/houseStyles.tsx';

export function AnalyticsView() {
  const {
    settings,
    academicYears,
    houses,
    sports,
    events,
    matches,
    players,
    registrations,
    recentLedger,
    leaderboard,
    getHouse,
    getSport,
  } = useCompetition();

  const [selectedEventId, setSelectedEventId] = useState<string>(
    events[0] ? String(events[0].id) : '',
  );

  const standings = leaderboard?.standings || [];

  const sportPerformanceData = useMemo(() => {
    return sports.map((sp) => {
      const row: Record<string, string | number> = { sport: sp.name };
      for (const h of houses) {
        const entry = standings
          .find((s) => s.houseId === h.id)
          ?.sportBreakdown.find((b) => b.sportId === sp.id);
        row[h.name] = entry?.points || 0;
      }
      return row;
    });
  }, [sports, houses, standings]);

  const participationData = useMemo(() => {
    return houses.map((h) => ({
      name: h.name,
      Athletes: players.filter((p) => p.houseId === h.id && p.isActive).length,
      Registrations: registrations.filter((r) => r.houseId === h.id).length,
      color: h.colorHex,
    }));
  }, [houses, players, registrations]);

  const pointsPieData = useMemo(() => {
    return standings
      .filter((s) => s.totalPoints > 0)
      .map((s) => ({
        name: s.name,
        slug: s.slug,
        value: s.totalPoints,
        colorHex: s.colorHex,
      }));
  }, [standings]);

  const playerLeaderboard = useMemo(() => {
    const map = new Map<
      number,
      { playerId: number; name: string; studentId: string; houseName: string; points: number; medals: number }
    >();
    for (const l of recentLedger) {
      if (!l.playerId) continue;
      const p = players.find((x) => x.id === l.playerId);
      if (!p) continue;
      const h = getHouse(p.houseId);
      const cur = map.get(p.id) || {
        playerId: p.id,
        name: p.name,
        studentId: p.studentId,
        houseName: h?.name || '-',
        points: 0,
        medals: 0,
      };
      cur.points += l.totalPoints;
      if (l.medal) cur.medals += 1;
      map.set(p.id, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.points - a.points);
  }, [recentLedger, players, getHouse]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(settings?.schoolName || 'Meridian Collegiate Academy', 14, 18);
    doc.setFontSize(11);
    doc.text(
      `${settings?.competitionTitle || 'Inter-House Championship'} — Official Analytics Report (${leaderboard?.academicYear || '2026-2027'})`,
      14,
      25,
    );

    autoTable(doc, {
      startY: 32,
      head: [['Rank', 'House', 'Gold', 'Silver', 'Bronze', 'Events Won', 'Total Points']],
      body: standings.map((s) => [
        `#${s.rank}`,
        s.name,
        s.goldMedals,
        s.silverMedals,
        s.bronzeMedals,
        s.eventsWon,
        s.totalPoints,
      ]),
    });

    const afterStandingsY = (doc as any).lastAutoTable?.finalY || 80;
    doc.setFontSize(12);
    doc.text('Approved Event Results Summary', 14, afterStandingsY + 12);

    const approvedMatches = matches.filter((m) => m.status === 'approved');
    autoTable(doc, {
      startY: afterStandingsY + 16,
      head: [['Event', 'Round', 'Matchup', 'Score', 'Winner']],
      body: approvedMatches.map((m) => {
        const ev = events.find((e) => e.id === m.eventId);
        const hA = getHouse(m.houseAId);
        const hB = getHouse(m.houseBId);
        const w = getHouse(m.winnerHouseId);
        return [
          ev?.name || `Event #${m.eventId}`,
          m.roundName,
          m.participantHouseIds.length > 2
            ? 'Multi-House'
            : `${hA?.name || '-'} vs ${hB?.name || '-'}`,
          `${m.scoreA} - ${m.scoreB}`,
          m.isDraw ? 'Draw' : w?.name || 'Placed',
        ];
      }),
    });

    doc.save(`InterHouse_Report_${leaderboard?.academicYear || '2026-2027'}.pdf`);
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();

    const standingsSheet = XLSX.utils.json_to_sheet(
      standings.map((s) => ({
        Rank: s.rank,
        House: s.name,
        TotalPoints: s.totalPoints,
        Gold: s.goldMedals,
        Silver: s.silverMedals,
        Bronze: s.bronzeMedals,
        EventsWon: s.eventsWon,
        EventsParticipated: s.eventsParticipated,
        RegisteredAthletes: s.registeredPlayers,
      })),
    );
    XLSX.utils.book_append_sheet(wb, standingsSheet, 'House Standings');

    const matchesSheet = XLSX.utils.json_to_sheet(
      matches.map((m) => {
        const ev = events.find((e) => e.id === m.eventId);
        return {
          MatchID: m.id,
          Event: ev?.name || '',
          Sport: ev ? getSport(ev.sportId)?.name || '' : '',
          Round: m.roundName,
          Date: m.scheduledDate,
          Time: m.scheduledTime,
          Venue: m.venue,
          Status: m.status,
          HouseA: getHouse(m.houseAId)?.name || '',
          HouseB: getHouse(m.houseBId)?.name || '',
          ScoreA: m.scoreA,
          ScoreB: m.scoreB,
          Winner: m.isDraw ? 'Draw' : getHouse(m.winnerHouseId)?.name || '',
        };
      }),
    );
    XLSX.utils.book_append_sheet(wb, matchesSheet, 'Matches & Results');

    const ledgerSheet = XLSX.utils.json_to_sheet(
      recentLedger.map((l) => ({
        Date: l.createdAt,
        House: getHouse(l.houseId)?.name || '',
        Sport: getSport(l.sportId)?.name || '',
        Event: events.find((e) => e.id === l.eventId)?.name || '',
        Outcome: l.outcome,
        Medal: l.medal || '',
        BasePoints: l.basePoints,
        Bonus: l.bonusPoints,
        Penalty: l.penaltyPoints,
        TotalPoints: l.totalPoints,
        ApprovedBy: l.approvedByName,
      })),
    );
    XLSX.utils.book_append_sheet(wb, ledgerSheet, 'Points Ledger');

    const playersSheet = XLSX.utils.json_to_sheet(
      players.map((p) => ({
        StudentID: p.studentId,
        Name: p.name,
        House: getHouse(p.houseId)?.name || '',
        Class: p.className,
        Section: p.section,
        Gender: p.gender,
        AgeGroup: p.ageGroup,
      })),
    );
    XLSX.utils.book_append_sheet(wb, playersSheet, 'Players');

    XLSX.writeFile(wb, `InterHouse_Analytics_${leaderboard?.academicYear || '2026-2027'}.xlsx`);
  };

  const selectedEvent = events.find((e) => String(e.id) === selectedEventId) || events[0];
  const selectedEventMatches = selectedEvent
    ? matches.filter((m) => m.eventId === selectedEvent.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Analytics &amp; Official Reports
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            House performance, sport distribution, participation metrics, and PDF / Excel exports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={exportPDF}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 inline mr-1.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 inline mr-1.5 text-emerald-600" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 inline mr-1.5" />
            Print Result Sheet
          </button>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Sport-Wise House Points Distribution
          </h3>
          {sportPerformanceData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Add sports and approve match results to view sport-wise analytics.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sportPerformanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="sport" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  {houses.map((h) => {
                    const theme = getHouseTheme(h);
                    return (
                      <Bar
                        key={h.id}
                        dataKey={h.name}
                        fill={theme.chartFill}
                        stroke={theme.chartStroke}
                        strokeWidth={1.2}
                        radius={[4, 4, 0, 0]}
                      />
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Athlete Roster &amp; Event Participation by House
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={participationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Athletes" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Registrations" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Points Share & Top Individual Performers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Overall Points Share
          </h3>
          {pointsPieData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-sm text-slate-500">
              No points awarded yet.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pointsPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {pointsPieData.map((entry) => {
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
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Top Individual Point Contributors
          </h3>
          {playerLeaderboard.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Individual athlete statistics appear once individual events are scored.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {playerLeaderboard.slice(0, 8).map((p, idx) => {
                const houseObj = houses.find((x) => x.name === p.houseName);
                return (
                  <div key={p.playerId} className="py-2.5 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-slate-400">#{idx + 1}</span>
                      <HouseColorDot house={houseObj} />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">{p.name}</span>
                      <span className="text-xs text-slate-500 truncate">
                        · {p.houseName} ({p.studentId})
                      </span>
                    </div>
                    <div className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400 tabular-nums shrink-0 ml-2">
                      {p.points} pts · {p.medals} medals
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Printable Event Result Sheet */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Official Event Result Sheet
          </h3>
          {events.length > 0 && (
            <select
              value={selectedEvent?.id || ''}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 no-print"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({ev.ageGroup})
                </option>
              ))}
            </select>
          )}
        </div>

        {!selectedEvent ? (
          <p className="text-sm text-slate-500 py-4">No events available.</p>
        ) : (
          <div className="space-y-3">
            <div className="text-xs text-slate-500">
              {getSport(selectedEvent.sportId)?.name} · {selectedEvent.ageGroup}{' '}
              {selectedEvent.genderCategory} · {selectedEvent.eventDate} · {selectedEvent.venue}
            </div>
            {selectedEventMatches.length === 0 ? (
              <p className="text-sm text-slate-500">No matches generated for this event yet.</p>
            ) : (
              <table className="w-full text-sm border border-slate-200 dark:border-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-left">
                  <tr>
                    <th className="px-4 py-2.5">Match / Round</th>
                    <th className="px-4 py-2.5">Participants</th>
                    <th className="px-4 py-2.5">Score</th>
                    <th className="px-4 py-2.5">Outcome</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {selectedEventMatches.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 font-medium">
                        #{m.matchNumber} · {m.roundName}
                      </td>
                      <td className="px-4 py-2.5">
                        {m.participantHouseIds.length > 2
                          ? `${m.participantHouseIds.length} Houses`
                          : `${getHouse(m.houseAId)?.name || 'TBD'} vs ${getHouse(m.houseBId)?.name || 'TBD'}`}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums">
                        {m.scoreA} – {m.scoreB}
                      </td>
                      <td className="px-4 py-2.5">
                        {m.status !== 'approved'
                          ? 'Pending'
                          : m.isDraw
                            ? 'Draw'
                            : getHouse(m.winnerHouseId)?.name || 'Placements Recorded'}
                      </td>
                      <td className="px-4 py-2.5 uppercase text-xs font-semibold">{m.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Historical Academic Year Archives */}
      {academicYears.some((y) => y.isArchived && y.archivedSummary?.standings) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Previous Academic Year Archives
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {academicYears
              .filter((y) => y.isArchived && y.archivedSummary?.standings)
              .map((y) => (
                <div
                  key={y.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="font-bold text-slate-900 dark:text-white">{y.yearLabel}</div>
                  {y.archivedSummary?.standings?.map((st) => (
                    <div key={st.houseId} className="flex justify-between text-xs font-mono">
                      <span>
                        #{st.rank} {st.name}
                      </span>
                      <span>
                        {st.totalPoints} pts (G:{st.goldMedals} S:{st.silverMedals} B:{st.bronzeMedals})
                      </span>
                    </div>
                  ))}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
