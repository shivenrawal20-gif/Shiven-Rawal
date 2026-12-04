import React, { useEffect, useState } from 'react';
import { AlertTriangle, Play, Radio, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { HouseColorDot } from '../lib/houseStyles.tsx';
import { SportIcon } from '../lib/sportIcons.tsx';
import { Match, Sport } from '../types/competition.ts';

interface Props {
  sport: Sport | null;
  onClose: () => void;
  onMatchStarted: (matchId: number) => void;
}

export function QuickMatchModal({ sport, onClose, onMatchStarted }: Props) {
  const { apiFetch, dbUser, signInWithGoogle } = useAuth();
  const { houses, selectedYear, refreshAll } = useCompetition();

  const [eventName, setEventName] = useState('');
  const [roundName, setRoundName] = useState('Final');
  const [academicYear, setAcademicYear] = useState(selectedYear || '2026-2027');
  const [ageGroup, setAgeGroup] = useState('Open');
  const [genderCategory, setGenderCategory] = useState('Mixed');
  const [format, setFormat] = useState<'team' | 'individual'>('team');
  const [multiHouse, setMultiHouse] = useState(false);
  const [houseAId, setHouseAId] = useState('');
  const [houseBId, setHouseBId] = useState('');
  const [playerAName, setPlayerAName] = useState('');
  const [playerBName, setPlayerBName] = useState('');
  const [venue, setVenue] = useState('Main Arena');
  const [refereeName, setRefereeName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!sport) return;
    const defaultMulti =
      sport.scoringFormat === 'timed_races' || sport.scoringFormat === 'placement';
    setEventName(`${sport.name} Match`);
    setRoundName(defaultMulti ? 'Final Heat' : 'Match 1');
    setAcademicYear(selectedYear || '2026-2027');
    setAgeGroup(sport.ageGroups?.[0] || 'Open');
    setGenderCategory(sport.genderCategories?.[0] || 'Mixed');
    setFormat(sport.category === 'Individual' ? 'individual' : 'team');
    setMultiHouse(defaultMulti);
    setHouseAId(houses[0] ? String(houses[0].id) : '');
    setHouseBId(houses[1] ? String(houses[1].id) : '');
    setPlayerAName('');
    setPlayerBName('');
    setRefereeName(dbUser?.displayName || '');
    setErr(null);
  }, [sport, houses, selectedYear, dbUser]);

  if (!sport) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dbUser) {
      setErr('Please sign in with Google first to create matches and score live.');
      return;
    }
    if (!multiHouse && houseAId === houseBId) {
      setErr('Please choose two different houses for Side A and Side B.');
      return;
    }

    setBusy(true);
    setErr(null);
    try {
      const res = await apiFetch<{ match: Match }>(`/api/sports/${sport.id}/quick-match`, {
        method: 'POST',
        body: JSON.stringify({
          eventName: eventName.trim() || `${sport.name} Match`,
          roundName: roundName.trim() || 'Match 1',
          academicYear: academicYear.trim() || '2026-2027',
          ageGroup: ageGroup.trim() || 'Open',
          genderCategory: genderCategory.trim() || 'Mixed',
          format,
          multiHouse,
          houseAId: houseAId ? Number(houseAId) : undefined,
          houseBId: houseBId ? Number(houseBId) : undefined,
          playerAName: playerAName.trim() || undefined,
          playerBName: playerBName.trim() || undefined,
          venue: venue.trim() || 'Main Arena',
          refereeName: refereeName.trim() || undefined,
        }),
      });
      await refreshAll();
      onClose();
      onMatchStarted(res.match.id);
    } catch (error: any) {
      setErr(error.message || 'Failed to start match.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide flex items-center gap-1.5">
              <SportIcon name={sport.iconName} className="w-3.5 h-3.5" />
              <span>
                {sport.name} · {sport.sportCategory}
              </span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              Create Match &amp; Count Live Score
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!dbUser && (
          <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-3 text-xs">
            <span className="text-blue-900 dark:text-blue-200">
              Sign in with Google to save matches and live scores.
            </span>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-3 py-1.5 rounded-md bg-blue-700 text-white font-semibold whitespace-nowrap"
            >
              Sign In
            </button>
          </div>
        )}

        {err && (
          <div className="px-3 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{err}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Event / Match Title
            </label>
            <input
              type="text"
              required
              placeholder={`e.g. ${sport.name} Cup`}
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Round / Stage
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Semi-Final, Match 1"
              value={roundName}
              onChange={(e) => setRoundName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 py-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={multiHouse}
              onChange={(e) => setMultiHouse(e.target.checked)}
              className="w-4 h-4 accent-blue-700"
            />
            All 4 Houses Race / Multi-Lane Final
          </label>

          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as 'team' | 'individual')}
            className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="team">Team Format</option>
            <option value="individual">Individual Format</option>
          </select>
        </div>

        {!multiHouse && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  <HouseColorDot house={houses.find((h) => String(h.id) === houseAId)} />
                  <span>Home / Side A House</span>
                </label>
                <select
                  value={houseAId}
                  onChange={(e) => setHouseAId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  <HouseColorDot house={houses.find((h) => String(h.id) === houseBId)} />
                  <span>Away / Side B House</span>
                </label>
                <select
                  value={houseBId}
                  onChange={(e) => setHouseBId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Side A Player / Captain (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Type player name"
                  value={playerAName}
                  onChange={(e) => setPlayerAName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Side B Player / Captain (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Type player name"
                  value={playerBName}
                  onChange={(e) => setPlayerBName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Year</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Age Group</label>
            <input
              type="text"
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
            <input
              type="text"
              value={genderCategory}
              onChange={(e) => setGenderCategory(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Venue</label>
            <input
              type="text"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            Scorer / Referee Name (Optional)
          </label>
          <input
            type="text"
            placeholder="Type official name"
            value={refereeName}
            onChange={(e) => setRefereeName(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5 inline mr-1.5" />
            {busy ? 'Starting Match...' : 'Start Match & Live Score'}
          </button>
        </div>
      </form>
    </div>
  );
}
