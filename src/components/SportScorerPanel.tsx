import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Flag,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Timer,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { getHouseTheme, HouseColorDot, HouseEmblem } from '../lib/houseStyles.tsx';
import { SportIcon } from '../lib/sportIcons.tsx';
import {
  CompetitionEvent,
  Match,
  MatchEventLog,
  MatchPlacement,
  ScoreCorrectionLog,
  ScorerTemplate,
  ScoringRule,
  Sport,
} from '../types/competition.ts';

interface Props {
  match: Match;
  event: CompetitionEvent;
  sport: Sport;
  onRefresh: () => Promise<void>;
}

function formatClock(totalSeconds: number) {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function resolveScorerTemplate(sport: Sport): ScorerTemplate {
  if (sport.eventConfig?.scorerTemplate) {
    return sport.eventConfig.scorerTemplate;
  }
  switch (sport.sportType) {
    case 'cricket':
      return 'cricket';
    case 'football':
    case 'field_hockey':
    case 'handball':
    case 'water_polo':
    case 'ice_hockey':
      return 'goals_assists_cards';
    case 'basketball':
      return 'basketball';
    case 'tennis':
    case 'padel':
      return 'tennis';
    case 'volleyball':
    case 'badminton':
    case 'table_tennis':
    case 'squash':
    case 'pickleball':
      return 'sets_points';
    case 'kabaddi':
    case 'kho_kho':
      return 'kabaddi_khokho';
    case 'rugby':
    case 'american_football':
      return 'rugby_gridiron';
    case 'baseball':
      return 'baseball';
    case 'boxing':
    case 'wrestling':
    case 'judo':
    case 'karate':
    case 'taekwondo':
    case 'mma':
    case 'fencing':
      return 'combat';
    case 'archery':
    case 'shooting':
    case 'golf':
    case 'darts':
      return 'target_rounds';
    case 'snooker':
    case 'billiards':
    case 'curling':
      return 'cue_frames';
    case 'bowling':
      return 'bowling';
    case 'formula_1':
    case 'motogp':
    case 'go_karting':
      return 'motorsport';
    case 'chess':
      return 'chess';
    case 'esports':
      return 'esports';
    case 'tug_of_war':
      return 'tug_of_war';
    case 'long_jump':
    case 'high_jump':
    case 'shot_put':
    case 'javelin':
    case 'weightlifting':
      return 'distance_height';
    case 'artistic_gymnastics':
    case 'rhythmic_gymnastics':
    case 'diving':
    case 'surfing':
    case 'figure_skating':
    case 'snowboarding':
      return 'judged_score';
    default:
      if (sport.scoringFormat === 'sets') return 'sets_points';
      if (sport.scoringFormat === 'timed_races') return 'timed_race';
      if (sport.scoringFormat === 'placement') return 'distance_height';
      return 'custom';
  }
}

const TENNIS_POINT_STEPS = ['0', '15', '30', '40', 'Ad'] as const;

export function SportScorerPanel({ match, event, sport, onRefresh }: Props) {
  const { apiFetch, effectiveRole, dbUser } = useAuth();
  const { houses, scoringRules, getHouse, getPlayer, registrations } = useCompetition();

  const template = useMemo(() => resolveScorerTemplate(sport), [sport]);
  const eventConfig = sport.eventConfig;

  const [scoreA, setScoreA] = useState(match.scoreA);
  const [scoreB, setScoreB] = useState(match.scoreB);
  const [currentPeriod, setCurrentPeriod] = useState(match.currentPeriod || '1');
  const [timerSeconds, setTimerSeconds] = useState(match.timerSeconds || 0);
  const [timerRunning, setTimerRunning] = useState(match.timerRunning || false);
  const [countdownMode, setCountdownMode] = useState(true);
  const [timerPresetMins, setTimerPresetMins] = useState(eventConfig?.durationMinutes || 15);
  const [sportState, setSportState] = useState<Record<string, any>>(match.sportState || {});
  const [placements, setPlacements] = useState<MatchPlacement[]>(match.placements || []);
  const [matchEvents, setMatchEvents] = useState<MatchEventLog[]>([]);
  const [corrections, setCorrections] = useState<ScoreCorrectionLog[]>([]);
  const [notes, setNotes] = useState(match.notes || '');
  const [isDraw, setIsDraw] = useState(match.isDraw || false);
  const [winnerHouseId, setWinnerHouseId] = useState<number | null>(match.winnerHouseId || null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [customIncidentText, setCustomIncidentText] = useState('');

  const houseA = getHouse(match.houseAId);
  const houseB = getHouse(match.houseBId);
  const playerA = getPlayer(match.playerAId);
  const playerB = getPlayer(match.playerBId);
  const themeA = getHouseTheme(houseA);
  const themeB = getHouseTheme(houseB);

  const isMultiPlacement =
    ['timed_race', 'distance_height', 'judged_score', 'motorsport'].includes(template) ||
    sport.scoringFormat === 'placement' ||
    sport.scoringFormat === 'timed_races' ||
    (match.participantHouseIds && match.participantHouseIds.length > 2);

  const activeRule: ScoringRule | undefined = useMemo(() => {
    return (
      scoringRules.find((r) => r.id === event.scoringRuleId) ||
      scoringRules.find((r) => r.sportId === sport.id && r.format === event.format) ||
      scoringRules.find((r) => r.sportId === sport.id)
    );
  }, [scoringRules, event, sport]);

  const canScore =
    match.status !== 'approved' &&
    (effectiveRole === 'super_admin' ||
      effectiveRole === 'sports_coordinator' ||
      (effectiveRole === 'referee' &&
        (!match.refereeUserId || match.refereeUserId === dbUser?.id)));

  const canApprove = effectiveRole === 'super_admin' && match.status !== 'approved';
  const canCorrect = effectiveRole === 'super_admin' && match.status === 'approved';

  useEffect(() => {
    setTimerPresetMins(eventConfig?.durationMinutes || 15);
  }, [sport.id, eventConfig?.durationMinutes]);

  useEffect(() => {
    setScoreA(match.scoreA);
    setScoreB(match.scoreB);
    setCurrentPeriod(match.currentPeriod || '1');
    setTimerSeconds(match.timerSeconds || 0);
    setTimerRunning(match.timerRunning || false);
    setSportState(match.sportState || {});
    setIsDraw(match.isDraw || false);
    setWinnerHouseId(match.winnerHouseId || null);
    setNotes(match.notes || '');

    if (match.placements && match.placements.length > 0) {
      setPlacements(match.placements);
    } else if (isMultiPlacement) {
      const ids =
        match.participantHouseIds && match.participantHouseIds.length > 0
          ? match.participantHouseIds
          : event.participatingHouseIds;
      setPlacements(
        ids.map((hid, idx) => {
          const reg = registrations.find((r) => r.eventId === event.id && r.houseId === hid);
          return {
            houseId: hid,
            playerId: reg?.playerId ?? null,
            rank: idx + 1,
            metric: '',
            disqualified: false,
            penaltyPoints: 0,
            bonusPoints: 0,
          };
        }),
      );
    }
  }, [match, isMultiPlacement, event, registrations]);

  const loadMatchLogs = async () => {
    try {
      const data = await apiFetch<{
        matchEvents: MatchEventLog[];
        corrections: ScoreCorrectionLog[];
      }>(`/api/matches/${match.id}`);
      setMatchEvents(data.matchEvents || []);
      setCorrections(data.corrections || []);
    } catch {
      // silent
    }
  };

  useEffect(() => {
    loadMatchLogs();
  }, [match.id, match.status, match.scoreA, match.scoreB]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (countdownMode) {
          if (prev <= 1) {
            setTimerRunning(false);
            return 0;
          }
          return prev - 1;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning, countdownMode]);

  const persistLiveUpdate = async (
    next: {
      scoreA?: number;
      scoreB?: number;
      currentPeriod?: string;
      timerSeconds?: number;
      timerRunning?: boolean;
      sportState?: Record<string, any>;
      placements?: MatchPlacement[];
      status?: string;
      logEvent?: {
        eventType: string;
        houseId?: number | null;
        pointsDelta?: number;
        description: string;
      };
    } = {},
  ) => {
    if (!canScore && !correctionOpen) return;
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/matches/${match.id}/live-update`, {
        method: 'POST',
        body: JSON.stringify({
          scoreA: next.scoreA ?? scoreA,
          scoreB: next.scoreB ?? scoreB,
          currentPeriod: next.currentPeriod ?? currentPeriod,
          timerSeconds: next.timerSeconds ?? timerSeconds,
          timerRunning: next.timerRunning ?? timerRunning,
          sportState: next.sportState ?? sportState,
          placements: next.placements ?? placements,
          status: next.status,
          logEvent: next.logEvent,
        }),
      });
      await loadMatchLogs();
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Failed to update score.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitResult = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/matches/${match.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          scoreA,
          scoreB,
          winnerHouseId,
          isDraw,
          placements,
          sportState,
          notes,
        }),
      });
      setFeedback({
        type: 'ok',
        text: 'Result submitted to Super Admin for verification and point publication.',
      });
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Failed to submit result.' });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveResult = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/matches/${match.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          scoreA,
          scoreB,
          winnerHouseId,
          isDraw,
          placements,
          sportState,
          notes,
        }),
      });
      setFeedback({
        type: 'ok',
        text: 'Result approved! House points awarded and live leaderboard updated.',
      });
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Failed to approve result.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCorrectScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionReason.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a reason for the score correction.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/matches/${match.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({
          scoreA,
          scoreB,
          winnerHouseId,
          isDraw,
          placements,
          sportState,
          notes,
          reason: correctionReason.trim(),
        }),
      });
      setCorrectionOpen(false);
      setCorrectionReason('');
      setFeedback({
        type: 'ok',
        text: 'Score correction saved, audit trail logged, and leaderboard recalculated.',
      });
      await loadMatchLogs();
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Score correction failed.' });
    } finally {
      setBusy(false);
    }
  };

  // ================= PER-SIDE STAT HELPERS =================
  const sideStats: { A: Record<string, number>; B: Record<string, number> } = {
    A: sportState.sideStats?.A || {},
    B: sportState.sideStats?.B || {},
  };

  const getSideStat = (side: 'A' | 'B', key: string) => Number(sideStats[side]?.[key] || 0);

  const incrementSideStat = (
    side: 'A' | 'B',
    key: string,
    delta = 1,
    pointsDelta = 0,
    label?: string,
    eventType = 'stat',
  ) => {
    const curVal = getSideStat(side, key);
    const nextSide = {
      ...sideStats[side],
      [key]: Math.max(0, curVal + delta),
    };
    const nextState = {
      ...sportState,
      sideStats: {
        ...sideStats,
        [side]: nextSide,
      },
    };
    const nextA = side === 'A' ? Math.max(0, scoreA + pointsDelta) : scoreA;
    const nextB = side === 'B' ? Math.max(0, scoreB + pointsDelta) : scoreB;
    setSportState(nextState);
    setScoreA(nextA);
    setScoreB(nextB);
    const h = side === 'A' ? houseA : houseB;
    persistLiveUpdate({
      scoreA: nextA,
      scoreB: nextB,
      sportState: nextState,
      logEvent: {
        eventType,
        houseId: h?.id ?? null,
        pointsDelta,
        description: `${h?.name || `Side ${side}`} — ${label || key}${
          pointsDelta !== 0 ? ` (${pointsDelta >= 0 ? '+' : ''}${pointsDelta})` : ''
        }`,
      },
    });
  };

  const addPoints = (side: 'A' | 'B', delta: number, label: string, eventType = 'score', statKey?: string) => {
    if (statKey) {
      incrementSideStat(side, statKey, delta >= 0 ? 1 : -1, delta, label, eventType);
      return;
    }
    const nextA = side === 'A' ? Math.max(0, scoreA + delta) : scoreA;
    const nextB = side === 'B' ? Math.max(0, scoreB + delta) : scoreB;
    setScoreA(nextA);
    setScoreB(nextB);
    const house = side === 'A' ? houseA : houseB;
    persistLiveUpdate({
      scoreA: nextA,
      scoreB: nextB,
      logEvent: {
        eventType,
        houseId: house?.id ?? null,
        pointsDelta: delta,
        description: `${house?.name || 'Team'} — ${label} (${delta >= 0 ? '+' : ''}${delta})`,
      },
    });
  };

  // ================= CRICKET HELPERS =================
  const cricketState = {
    innings: sportState.innings || 1,
    battingSide: sportState.battingSide || 'A',
    wicketsA: sportState.wicketsA || 0,
    wicketsB: sportState.wicketsB || 0,
    ballsA: sportState.ballsA || 0,
    ballsB: sportState.ballsB || 0,
    maxOvers: sportState.maxOvers || 10,
  };

  const formatOvers = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

  const cricketAction = (runs: number, isLegalBall: boolean, isWicket: boolean, label: string) => {
    const side = cricketState.battingSide as 'A' | 'B';
    const nextA = side === 'A' ? scoreA + runs : scoreA;
    const nextB = side === 'B' ? scoreB + runs : scoreB;
    const curSideStats = { ...sideStats[side] };
    if (runs === 4) curSideStats.Fours = Number(curSideStats.Fours || 0) + 1;
    if (runs === 6) curSideStats.Sixes = Number(curSideStats.Sixes || 0) + 1;
    if (!isLegalBall) curSideStats.Extras = Number(curSideStats.Extras || 0) + runs;

    const nextState = {
      ...sportState,
      ...cricketState,
      ballsA: side === 'A' && isLegalBall ? cricketState.ballsA + 1 : cricketState.ballsA,
      ballsB: side === 'B' && isLegalBall ? cricketState.ballsB + 1 : cricketState.ballsB,
      wicketsA:
        side === 'A' && isWicket ? Math.min(10, cricketState.wicketsA + 1) : cricketState.wicketsA,
      wicketsB:
        side === 'B' && isWicket ? Math.min(10, cricketState.wicketsB + 1) : cricketState.wicketsB,
      sideStats: {
        ...sideStats,
        [side]: curSideStats,
      },
    };
    setScoreA(nextA);
    setScoreB(nextB);
    setSportState(nextState);
    const battingHouse = side === 'A' ? houseA : houseB;
    persistLiveUpdate({
      scoreA: nextA,
      scoreB: nextB,
      sportState: nextState,
      currentPeriod: `Innings ${cricketState.innings}`,
      logEvent: {
        eventType: isWicket ? 'wicket' : runs >= 4 ? 'boundary' : 'score',
        houseId: battingHouse?.id ?? null,
        pointsDelta: runs,
        description: `${battingHouse?.name || 'Batting'} — ${label}`,
      },
    });
  };

  // ================= SETS / FRAMES / TENNIS HELPERS =================
  const setsList: Array<{ a: number; b: number }> = Array.isArray(sportState.sets)
    ? sportState.sets
    : [{ a: 0, b: 0 }];
  const activeSetIdx = Math.min(setsList.length - 1, Math.max(0, Number(sportState.activeSetIdx ?? 0)));
  const servingSide = (sportState.servingSide as 'A' | 'B') || 'A';
  const periodNoun = eventConfig?.periodLabel || (template === 'esports' ? 'Map' : 'Set');

  const setSportPoint = (side: 'A' | 'B', delta: number) => {
    const updatedSets = setsList.map((s, idx) =>
      idx === activeSetIdx
        ? {
            a: side === 'A' ? Math.max(0, s.a + delta) : s.a,
            b: side === 'B' ? Math.max(0, s.b + delta) : s.b,
          }
        : s,
    );
    const nextState = {
      ...sportState,
      sets: updatedSets,
      activeSetIdx,
      servingSide: delta > 0 ? side : servingSide,
    };
    setSportState(nextState);
    persistLiveUpdate({
      sportState: nextState,
      currentPeriod: `${periodNoun} ${activeSetIdx + 1}`,
      logEvent: {
        eventType: 'score',
        houseId: side === 'A' ? houseA?.id : houseB?.id,
        pointsDelta: delta,
        description: `${periodNoun} ${activeSetIdx + 1}: ${
          side === 'A' ? houseA?.name : houseB?.name
        } ${delta > 0 ? `+${delta}` : delta}`,
      },
    });
  };

  const awardCurrentSet = (winnerSide: 'A' | 'B') => {
    const nextA = winnerSide === 'A' ? scoreA + 1 : scoreA;
    const nextB = winnerSide === 'B' ? scoreB + 1 : scoreB;
    const nextSets = [...setsList, { a: 0, b: 0 }];
    const nextIdx = nextSets.length - 1;
    const nextState = {
      ...sportState,
      sets: nextSets,
      activeSetIdx: nextIdx,
      tennisPtsA: '0',
      tennisPtsB: '0',
      tennisTieBreakA: 0,
      tennisTieBreakB: 0,
    };
    setScoreA(nextA);
    setScoreB(nextB);
    setSportState(nextState);
    setCurrentPeriod(`${periodNoun} ${nextIdx + 1}`);
    persistLiveUpdate({
      scoreA: nextA,
      scoreB: nextB,
      currentPeriod: `${periodNoun} ${nextIdx + 1}`,
      sportState: nextState,
      logEvent: {
        eventType: 'period_change',
        houseId: winnerSide === 'A' ? houseA?.id : houseB?.id,
        pointsDelta: 1,
        description: `${winnerSide === 'A' ? houseA?.name : houseB?.name} won ${periodNoun} ${
          activeSetIdx + 1
        }`,
      },
    });
  };

  // Tennis point progression (0 -> 15 -> 30 -> 40 -> Ad -> Game Won)
  const tennisPtsA = String(sportState.tennisPtsA ?? '0');
  const tennisPtsB = String(sportState.tennisPtsB ?? '0');
  const tennisTieBreak = Boolean(sportState.tennisTieBreak);
  const tennisTieA = Number(sportState.tennisTieBreakA ?? 0);
  const tennisTieB = Number(sportState.tennisTieBreakB ?? 0);

  const tennisWinGame = (side: 'A' | 'B', extraState: Record<string, any> = {}) => {
    const updatedSets = setsList.map((s, idx) =>
      idx === activeSetIdx
        ? {
            a: side === 'A' ? s.a + 1 : s.a,
            b: side === 'B' ? s.b + 1 : s.b,
          }
        : s,
    );
    const nextState = {
      ...sportState,
      ...extraState,
      sets: updatedSets,
      activeSetIdx,
      tennisPtsA: '0',
      tennisPtsB: '0',
      tennisTieBreak: false,
      tennisTieBreakA: 0,
      tennisTieBreakB: 0,
      servingSide: servingSide === 'A' ? 'B' : 'A',
    };
    setSportState(nextState);
    persistLiveUpdate({
      sportState: nextState,
      currentPeriod: `Set ${activeSetIdx + 1}`,
      logEvent: {
        eventType: 'score',
        houseId: side === 'A' ? houseA?.id : houseB?.id,
        pointsDelta: 1,
        description: `Set ${activeSetIdx + 1}: ${
          side === 'A' ? houseA?.name : houseB?.name
        } won Game (${updatedSets[activeSetIdx].a}–${updatedSets[activeSetIdx].b})`,
      },
    });
  };

  const tennisPoint = (side: 'A' | 'B') => {
    if (tennisTieBreak) {
      const nextTB_A = side === 'A' ? tennisTieA + 1 : tennisTieA;
      const nextTB_B = side === 'B' ? tennisTieB + 1 : tennisTieB;
      if ((nextTB_A >= 7 || nextTB_B >= 7) && Math.abs(nextTB_A - nextTB_B) >= 2) {
        tennisWinGame(side);
        return;
      }
      const nextState = {
        ...sportState,
        tennisTieBreakA: nextTB_A,
        tennisTieBreakB: nextTB_B,
      };
      setSportState(nextState);
      persistLiveUpdate({
        sportState: nextState,
        logEvent: {
          eventType: 'score',
          houseId: side === 'A' ? houseA?.id : houseB?.id,
          description: `Tie-Break: ${nextTB_A}–${nextTB_B}`,
        },
      });
      return;
    }

    const myPt = side === 'A' ? tennisPtsA : tennisPtsB;
    const oppPt = side === 'A' ? tennisPtsB : tennisPtsA;

    let nextMy = myPt;
    let nextOpp = oppPt;
    if (myPt === '0') nextMy = '15';
    else if (myPt === '15') nextMy = '30';
    else if (myPt === '30') nextMy = '40';
    else if (myPt === '40') {
      if (oppPt === 'Ad') {
        nextMy = '40';
        nextOpp = '40';
      } else if (oppPt === '40') {
        nextMy = 'Ad';
      } else {
        tennisWinGame(side);
        return;
      }
    } else if (myPt === 'Ad') {
      tennisWinGame(side);
      return;
    }

    const nextState = {
      ...sportState,
      tennisPtsA: side === 'A' ? nextMy : nextOpp,
      tennisPtsB: side === 'B' ? nextMy : nextOpp,
    };
    setSportState(nextState);
    persistLiveUpdate({
      sportState: nextState,
      logEvent: {
        eventType: 'score',
        houseId: side === 'A' ? houseA?.id : houseB?.id,
        description: `Point ${side === 'A' ? houseA?.name : houseB?.name} (${nextState.tennisPtsA}–${nextState.tennisPtsB})`,
      },
    });
  };

  // ================= BOWLING HELPERS =================
  const framesA: number[] = Array.isArray(sportState.framesA)
    ? [...sportState.framesA, ...Array(10).fill(0)].slice(0, 10)
    : Array(10).fill(0);
  const framesB: number[] = Array.isArray(sportState.framesB)
    ? [...sportState.framesB, ...Array(10).fill(0)].slice(0, 10)
    : Array(10).fill(0);

  const updateBowlingFrame = (side: 'A' | 'B', frameIdx: number, val: number) => {
    const clamped = Math.max(0, Math.min(30, Number.isFinite(val) ? val : 0));
    const nextFramesA = side === 'A' ? framesA.map((f, i) => (i === frameIdx ? clamped : f)) : framesA;
    const nextFramesB = side === 'B' ? framesB.map((f, i) => (i === frameIdx ? clamped : f)) : framesB;
    const nextScoreA = nextFramesA.reduce((s, n) => s + n, 0);
    const nextScoreB = nextFramesB.reduce((s, n) => s + n, 0);
    const nextState = { ...sportState, framesA: nextFramesA, framesB: nextFramesB };
    setSportState(nextState);
    setScoreA(nextScoreA);
    setScoreB(nextScoreB);
  };

  const editable = canScore || correctionOpen;

  const metricColumnMeta = useMemo(() => {
    if (template === 'motorsport') {
      return { header: 'Lap Time / Gap / Pos', placeholder: 'e.g. 1:24.310 / P1' };
    }
    if (template === 'distance_height') {
      return { header: 'Distance / Height / Kg', placeholder: 'e.g. 6.84m / 110kg' };
    }
    if (template === 'judged_score') {
      return { header: 'Judges Score (D+E)', placeholder: 'e.g. 14.650 pts' };
    }
    return { header: 'Finish Time / Metric', placeholder: 'e.g. 11.42s / 58.10s' };
  }, [template]);

  const periodOptions = useMemo(() => {
    if (template === 'goals_assists_cards') {
      if (eventConfig?.periodCount === 4 || eventConfig?.periodLabel === 'Quarter') {
        return ['Q1', 'Q2', 'Half-Time', 'Q3', 'Q4', 'OT'];
      }
      if (eventConfig?.periodCount === 3 || sport.sportType === 'ice_hockey') {
        return ['1st Period', '2nd Period', '3rd Period', 'OT', 'Shootout'];
      }
      return ['1st Half', 'Half-Time', '2nd Half', 'Extra Time', 'Penalties'];
    }
    if (template === 'basketball') return ['Q1', 'Q2', 'Q3', 'Q4', 'OT'];
    if (template === 'kabaddi_khokho') {
      return sport.sportType === 'kho_kho'
        ? ['Inning 1', 'Half-Time', 'Inning 2']
        : ['1st Half', 'Half-Time', '2nd Half'];
    }
    if (template === 'rugby_gridiron') {
      return eventConfig?.periodCount === 4
        ? ['Q1', 'Q2', 'Half-Time', 'Q3', 'Q4', 'OT']
        : ['1st Half', 'Half-Time', '2nd Half', 'Extra Time'];
    }
    if (template === 'combat') {
      const cnt = Math.max(1, eventConfig?.periodCount || 3);
      return Array.from({ length: cnt }, (_, i) => `${eventConfig?.periodLabel || 'Round'} ${i + 1}`);
    }
    if (template === 'target_rounds' || template === 'cue_frames') {
      const cnt = Math.max(1, eventConfig?.periodCount || 6);
      const label = eventConfig?.periodLabel || 'Round';
      return Array.from({ length: cnt }, (_, i) => `${label} ${i + 1}`);
    }
    if (template === 'tug_of_war') return ['Pull 1', 'Pull 2', 'Pull 3'];
    const cnt = Math.max(1, eventConfig?.periodCount || 2);
    const label = eventConfig?.periodLabel || 'Period';
    return Array.from({ length: cnt }, (_, i) => `${label} ${i + 1}`);
  }, [template, eventConfig, sport.sportType]);

  const statFields = eventConfig?.statFields || [];

  const renderStatCounterButtons = (side: 'A' | 'B', fields: string[]) => {
    if (fields.length === 0) return null;
    const h = side === 'A' ? houseA : houseB;
    return (
      <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
        {fields.map((field) => {
          const val = getSideStat(side, field);
          return (
            <button
              key={field}
              type="button"
              disabled={busy}
              onClick={() => incrementSideStat(side, field, 1, 0, `${field} (+1)`)}
              className="px-2 py-1 text-[11px] font-medium rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
              title={`Increment ${field} for ${h?.name || `Side ${side}`}`}
            >
              <span>+{field}</span>
              <span className="font-mono font-bold text-blue-700 dark:text-blue-400">{val}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Match Header & Clock Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400">
                <SportIcon name={sport.iconName} className="w-3.5 h-3.5" />
                {sport.name}
              </span>
              <span aria-hidden="true">·</span>
              <span>{sport.sportCategory}</span>
              <span aria-hidden="true">·</span>
              <span>{event.name}</span>
              <span aria-hidden="true">·</span>
              <span>{match.roundName}</span>
              <span aria-hidden="true">·</span>
              <span>{match.venue}</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1 flex items-center gap-2 flex-wrap">
              {isMultiPlacement ? (
                <span>{event.name} — Multi-House Heat / Final</span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <HouseColorDot house={houseA} />
                    {houseA?.name || 'TBD'}
                  </span>
                  <span className="text-slate-400 text-base font-normal">vs</span>
                  <span className="inline-flex items-center gap-1.5">
                    <HouseColorDot house={houseB} />
                    {houseB?.name || 'TBD'}
                  </span>
                </>
              )}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Clock Display */}
            <div className="flex items-center gap-3 bg-slate-900 text-white px-4 py-2 rounded-lg">
              <Timer className="w-4 h-4 text-blue-400" />
              <span className="font-mono text-lg font-semibold tracking-wider tabular-nums">
                {formatClock(timerSeconds)}
              </span>
              {editable && (
                <div className="flex items-center gap-1 ml-2 border-l border-slate-700 pl-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !timerRunning;
                      setTimerRunning(next);
                      persistLiveUpdate({ timerRunning: next, timerSeconds });
                    }}
                    className="p-1 rounded hover:bg-slate-800 text-slate-200"
                    title={timerRunning ? 'Pause Clock' : 'Start Clock'}
                  >
                    {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const resetVal = countdownMode ? timerPresetMins * 60 : 0;
                      setTimerRunning(false);
                      setTimerSeconds(resetVal);
                      persistLiveUpdate({ timerRunning: false, timerSeconds: resetVal });
                    }}
                    className="p-1 rounded hover:bg-slate-800 text-slate-200"
                    title="Reset Clock"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {editable && (
              <div className="flex items-center gap-1.5 text-xs">
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={timerPresetMins}
                  onChange={(e) => setTimerPresetMins(Math.max(1, Number(e.target.value)))}
                  className="w-14 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono text-xs"
                  title="Preset minutes"
                />
                <button
                  type="button"
                  onClick={() => {
                    const sec = timerPresetMins * 60;
                    setCountdownMode(true);
                    setTimerSeconds(sec);
                    setTimerRunning(false);
                    persistLiveUpdate({ timerSeconds: sec, timerRunning: false });
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Set {timerPresetMins}m
                </button>
                <button
                  type="button"
                  onClick={() => setCountdownMode((prev) => !prev)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  title="Toggle Count-Up vs Countdown"
                >
                  {countdownMode ? 'Down' : 'Up'}
                </button>
              </div>
            )}

            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Status: {match.status}
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 px-4 py-3 rounded-lg border text-sm flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* ==================== MODE 1: MULTI-HOUSE PLACEMENT / TIMED / JUDGED / MOTORSPORT ==================== */}
        {isMultiPlacement ? (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {template === 'motorsport'
                    ? `Race Grid, Lap Times & Championship Positions (${sport.name})`
                    : template === 'distance_height'
                      ? `Field Attempts, Measured Marks & Rankings (${sport.name})`
                      : template === 'judged_score'
                        ? `Judging Panel Totals & Rankings (${sport.name})`
                        : `Lane Placements, Timings & Penalties (${sport.name})`}
                </h3>
                {statFields.length > 0 && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tracked metrics: {statFields.join(' · ')}
                  </p>
                )}
              </div>
              {editable && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => persistLiveUpdate({ placements })}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors"
                >
                  Save Live Placements
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">House</th>
                    <th className="px-4 py-2.5">Athlete / Team</th>
                    <th className="px-4 py-2.5">{metricColumnMeta.header}</th>
                    <th className="px-4 py-2.5">Rank</th>
                    <th className="px-4 py-2.5 text-right">Bonus</th>
                    <th className="px-4 py-2.5 text-right">Penalty</th>
                    <th className="px-4 py-2.5 text-center">DQ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {placements.map((entry, idx) => {
                    const h = getHouse(entry.houseId) || houses.find((x) => x.id === entry.houseId);
                    const p = getPlayer(entry.playerId);
                    const hTheme = getHouseTheme(h);
                    return (
                      <tr
                        key={entry.houseId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 border-l-4"
                        style={hTheme.accentBorderStyle}
                      >
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                          <div className="flex items-center gap-2.5">
                            <HouseEmblem house={h} size="xs" />
                            <span>{h?.name || `House #${entry.houseId}`}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {p ? `${p.name} (${p.studentId})` : `${h?.name} Squad`}
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            disabled={!editable}
                            placeholder={metricColumnMeta.placeholder}
                            value={entry.metric || ''}
                            onChange={(e) => {
                              const next = [...placements];
                              next[idx] = { ...entry, metric: e.target.value };
                              setPlacements(next);
                            }}
                            className="w-44 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <select
                            disabled={!editable || entry.disqualified}
                            value={entry.rank}
                            onChange={(e) => {
                              const next = [...placements];
                              next[idx] = { ...entry, rank: Number(e.target.value) };
                              setPlacements(next);
                            }}
                            className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
                          >
                            <option value={1}>1st (Gold)</option>
                            <option value={2}>2nd (Silver)</option>
                            <option value={3}>3rd (Bronze)</option>
                            <option value={4}>4th</option>
                            <option value={5}>Participant</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <input
                            type="number"
                            disabled={!editable}
                            min={0}
                            value={entry.bonusPoints ?? 0}
                            onChange={(e) => {
                              const next = [...placements];
                              next[idx] = { ...entry, bonusPoints: Number(e.target.value) };
                              setPlacements(next);
                            }}
                            className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <input
                            type="number"
                            disabled={!editable}
                            min={0}
                            value={entry.penaltyPoints ?? 0}
                            onChange={(e) => {
                              const next = [...placements];
                              next[idx] = { ...entry, penaltyPoints: Number(e.target.value) };
                              setPlacements(next);
                            }}
                            className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!editable}
                            checked={Boolean(entry.disqualified)}
                            onChange={(e) => {
                              const next = [...placements];
                              next[idx] = { ...entry, disqualified: e.target.checked };
                              setPlacements(next);
                            }}
                            className="w-4 h-4 accent-red-600"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* ==================== MODE 2: HEAD-TO-HEAD SPORT-SPECIFIC SCOREBOARDS ==================== */
          <div className="mt-5 space-y-6">
            {/* Primary Scoreboard Banner with Official House Colors */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {/* Side A */}
              <div className="h-full flex flex-col justify-center">
                <div className="h-1.5 w-full" style={themeA.topBarStyle} />
                <div className="p-4 flex items-center gap-3.5">
                  <HouseEmblem house={houseA} size="lg" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Home / Side A
                    </div>
                    <div className="text-lg font-bold text-slate-900 dark:text-white truncate">
                      {houseA?.name || 'TBD'}
                    </div>
                    {playerA && (
                      <div className="text-xs text-slate-500 truncate">{playerA.name}</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Center Score */}
              <div className="text-center py-4 px-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {template === 'cricket'
                    ? `Innings ${cricketState.innings} · ${cricketState.maxOvers} Overs`
                    : `${currentPeriod}${eventConfig?.scoreUnit ? ` · ${eventConfig.scoreUnit}` : ''}`}
                </div>
                <div className="flex items-center justify-center gap-4 font-mono text-4xl font-bold text-slate-900 dark:text-white tabular-nums">
                  <span>
                    {template === 'chess' && isDraw ? '½' : scoreA}
                    {template === 'cricket' ? `/${cricketState.wicketsA}` : ''}
                  </span>
                  <span className="text-slate-400 text-2xl">:</span>
                  <span>
                    {template === 'chess' && isDraw ? '½' : scoreB}
                    {template === 'cricket' ? `/${cricketState.wicketsB}` : ''}
                  </span>
                </div>
                {template === 'cricket' && (
                  <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                    Overs: {formatOvers(cricketState.ballsA)} vs {formatOvers(cricketState.ballsB)}
                  </div>
                )}
                {template === 'tennis' && (
                  <div className="mt-1.5 inline-flex items-center gap-2 px-3 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono">
                    <span className="text-slate-500">
                      {tennisTieBreak ? 'Tie-Break:' : 'Game:'}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {tennisTieBreak ? `${tennisTieA} – ${tennisTieB}` : `${tennisPtsA} – ${tennisPtsB}`}
                    </span>
                  </div>
                )}
                {template === 'combat' && sportState.decisionType && (
                  <div className="mt-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
                    Outcome: {sportState.decisionType}
                  </div>
                )}
              </div>

              {/* Side B */}
              <div className="h-full flex flex-col justify-center">
                <div className="h-1.5 w-full" style={themeB.topBarStyle} />
                <div className="p-4 flex items-center justify-end gap-3.5 text-right">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Away / Side B
                    </div>
                    <div className="text-lg font-bold text-slate-900 dark:text-white truncate">
                      {houseB?.name || 'TBD'}
                    </div>
                    {playerB && (
                      <div className="text-xs text-slate-500 truncate">{playerB.name}</div>
                    )}
                  </div>
                  <HouseEmblem house={houseB} size="lg" />
                </div>
              </div>
            </div>

            {/* SPORT-SPECIFIC INTERACTIVE CONTROLS */}
            {editable && (
              <div className="space-y-4">
                {/* 1. CRICKET */}
                {template === 'cricket' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Batting Team:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...sportState, ...cricketState, battingSide: 'A', innings: 1 };
                            setSportState(next);
                            persistLiveUpdate({ sportState: next, currentPeriod: 'Innings 1' });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                            cricketState.battingSide === 'A'
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {houseA?.name || 'Side A'} (1st Inn)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...sportState, ...cricketState, battingSide: 'B', innings: 2 };
                            setSportState(next);
                            persistLiveUpdate({ sportState: next, currentPeriod: 'Innings 2' });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                            cricketState.battingSide === 'B'
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {houseB?.name || 'Side B'} (2nd Inn)
                        </button>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                        <label className="inline-flex items-center gap-1.5">
                          Overs:
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={cricketState.maxOvers}
                            onChange={(e) => {
                              const next = {
                                ...sportState,
                                ...cricketState,
                                maxOvers: Math.max(1, Number(e.target.value)),
                              };
                              setSportState(next);
                            }}
                            className="w-12 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center"
                          />
                        </label>
                        {cricketState.innings === 2 && scoreA > 0 && (
                          <span>
                            Target: {scoreA + 1} · Need {Math.max(0, scoreA + 1 - scoreB)} runs
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'Dot Ball (0)', runs: 0, legal: true, wicket: false },
                        { label: '+1 Run', runs: 1, legal: true, wicket: false },
                        { label: '+2 Runs', runs: 2, legal: true, wicket: false },
                        { label: '+3 Runs', runs: 3, legal: true, wicket: false },
                        { label: 'FOUR (+4)', runs: 4, legal: true, wicket: false },
                        { label: 'SIX (+6)', runs: 6, legal: true, wicket: false },
                        { label: 'Wide (+1)', runs: 1, legal: false, wicket: false },
                        { label: 'No-Ball (+1)', runs: 1, legal: false, wicket: false },
                        { label: 'WICKET', runs: 0, legal: true, wicket: true },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          disabled={busy}
                          onClick={() => cricketAction(btn.runs, btn.legal, btn.wicket, btn.label)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                            btn.wicket
                              ? 'bg-red-600 text-white hover:bg-red-700'
                              : btn.runs >= 4
                                ? 'bg-blue-700 text-white hover:bg-blue-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        return (
                          <div
                            key={side}
                            className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                          >
                            <span className="font-semibold flex items-center gap-1.5">
                              <HouseColorDot house={h} />
                              {h?.name}
                            </span>
                            <span className="font-mono">
                              4s: {getSideStat(side, 'Fours')} · 6s: {getSideStat(side, 'Sixes')} · Extras:{' '}
                              {getSideStat(side, 'Extras')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. GOALS / ASSISTS / CARDS (Football, Field Hockey, Handball, Water Polo, Ice Hockey) */}
                {template === 'goals_assists_cards' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Match Period:
                      </span>
                      {periodOptions.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            setCurrentPeriod(p);
                            persistLiveUpdate({
                              currentPeriod: p,
                              logEvent: { eventType: 'period_change', description: `Period changed to ${p}` },
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                            currentPeriod === p
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                              <HouseColorDot house={h} />
                              {h?.name || `Side ${side}`} Controls
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => addPoints(side, 1, 'Goal Scored', 'goal')}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                              >
                                +1 Goal
                              </button>
                              <button
                                type="button"
                                onClick={() => addPoints(side, -1, 'Goal Disallowed', 'score')}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                              >
                                -1 Goal
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  incrementSideStat(side, 'Yellow Cards', 1, 0, 'Yellow Card issued', 'card')
                                }
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200"
                              >
                                Yellow Card ({getSideStat(side, 'Yellow Cards')})
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  incrementSideStat(side, 'Red Cards', 1, 0, 'Red Card issued', 'card')
                                }
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-red-100 text-red-900 hover:bg-red-200"
                              >
                                Red Card ({getSideStat(side, 'Red Cards')})
                              </button>
                            </div>
                            {renderStatCounterButtons(
                              side,
                              statFields.filter((f) => f !== 'Yellow Cards' && f !== 'Red Cards'),
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. BASKETBALL */}
                {template === 'basketball' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Quarter:
                      </span>
                      {periodOptions.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => {
                            setCurrentPeriod(q);
                            persistLiveUpdate({
                              currentPeriod: q,
                              logEvent: { eventType: 'period_change', description: `Quarter ${q} started` },
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                            currentPeriod === q
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const foulsKey = side === 'A' ? 'foulsA' : 'foulsB';
                        const fouls = Number(sportState[foulsKey] || 0);
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold flex items-center gap-1.5">
                                <HouseColorDot house={h} />
                                {h?.name || `Side ${side}`}
                              </span>
                              <span className="text-xs font-mono text-slate-500">Team Fouls: {fouls}</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => addPoints(side, 1, 'Free Throw (+1)')}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-200 dark:bg-slate-700"
                              >
                                +1 FT
                              </button>
                              <button
                                type="button"
                                onClick={() => addPoints(side, 2, 'Field Goal (+2)')}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
                              >
                                +2 FG
                              </button>
                              <button
                                type="button"
                                onClick={() => addPoints(side, 3, 'Three-Pointer (+3)', 'score', '3-Pointers')}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white"
                              >
                                +3 3PT
                              </button>
                              <button
                                type="button"
                                onClick={() => addPoints(side, -1, 'Score Adjustment (-1)')}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600"
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextState = { ...sportState, [foulsKey]: fouls + 1 };
                                  setSportState(nextState);
                                  persistLiveUpdate({
                                    sportState: nextState,
                                    logEvent: {
                                      eventType: 'foul',
                                      houseId: h?.id,
                                      description: `${h?.name} — Personal/Team Foul (#${fouls + 1})`,
                                    },
                                  });
                                }}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-100 text-amber-900"
                              >
                                +1 Foul
                              </button>
                            </div>
                            {renderStatCounterButtons(side, ['Rebounds', 'Assists'])}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 4. TENNIS / PADEL */}
                {template === 'tennis' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {sport.name} Set, Game &amp; Point Scorer (Main Score = Sets Won)
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const nextState = { ...sportState, tennisTieBreak: !tennisTieBreak };
                            setSportState(nextState);
                            persistLiveUpdate({ sportState: nextState });
                          }}
                          className={`px-2.5 py-1 text-xs font-medium rounded-lg border ${
                            tennisTieBreak
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {tennisTieBreak ? 'Tie-Break Active' : 'Enable Tie-Break'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextServe = servingSide === 'A' ? 'B' : 'A';
                            const nextState = { ...sportState, servingSide: nextServe };
                            setSportState(nextState);
                            persistLiveUpdate({ sportState: nextState });
                          }}
                          className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          Serving: {servingSide === 'A' ? houseA?.name : houseB?.name}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {setsList.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setSportState({ ...sportState, sets: setsList, activeSetIdx: idx })
                          }
                          className={`px-3 py-2 rounded-lg border text-xs font-mono ${
                            idx === activeSetIdx
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Set {idx + 1}: {s.a} – {s.b} Games
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const gamesWon =
                          side === 'A' ? setsList[activeSetIdx]?.a || 0 : setsList[activeSetIdx]?.b || 0;
                        const curPoint = tennisTieBreak
                          ? side === 'A'
                            ? tennisTieA
                            : tennisTieB
                          : side === 'A'
                            ? tennisPtsA
                            : tennisPtsB;
                        return (
                          <div
                            key={side}
                            className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-3"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-xs font-semibold flex items-center gap-1.5">
                                  <HouseColorDot house={h} />
                                  {h?.name} {servingSide === side ? '● Serving' : ''}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 font-mono">
                                  Set {activeSetIdx + 1} Games: <strong>{gamesWon}</strong> · Point:{' '}
                                  <strong>{curPoint}</strong>
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => tennisPoint(side)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                              >
                                +1 Point ({TENNIS_POINT_STEPS.includes(String(curPoint) as any) ? curPoint : curPoint})
                              </button>
                              <button
                                type="button"
                                onClick={() => setSportPoint(side, 1)}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                              >
                                +1 Game
                              </button>
                              <button
                                type="button"
                                onClick={() => awardCurrentSet(side)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
                              >
                                Win Set
                              </button>
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. SETS & POINTS (Volleyball, Badminton, Table Tennis, Squash, Pickleball) */}
                {template === 'sets_points' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {periodNoun}-by-{periodNoun} Scoreboard (Main Score = {periodNoun}s Won)
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextServe = servingSide === 'A' ? 'B' : 'A';
                          const nextState = { ...sportState, servingSide: nextServe };
                          setSportState(nextState);
                          persistLiveUpdate({ sportState: nextState });
                        }}
                        className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      >
                        Serving: {servingSide === 'A' ? houseA?.name : houseB?.name} (Switch)
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {setsList.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setSportState({ ...sportState, sets: setsList, activeSetIdx: idx })
                          }
                          className={`px-3 py-2 rounded-lg border text-xs font-mono ${
                            idx === activeSetIdx
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {periodNoun} {idx + 1}: {s.a} – {s.b}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const curPts =
                          side === 'A' ? setsList[activeSetIdx]?.a || 0 : setsList[activeSetIdx]?.b || 0;
                        const rotKey = `rotation${side}`;
                        const rotation = Number(sportState[rotKey] || 1);
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                  <HouseColorDot house={h} />
                                  {h?.name} ({periodNoun} {activeSetIdx + 1})
                                  {servingSide === side ? ' · Serving' : ''}
                                </div>
                                <div className="text-2xl font-mono font-bold mt-0.5">{curPts}</div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSportPoint(side, -1)}
                                  className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600"
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSportPoint(side, 1)}
                                  className="px-3 py-1.5 text-xs font-semibold rounded bg-blue-700 text-white"
                                >
                                  +1 Point
                                </button>
                                <button
                                  type="button"
                                  onClick={() => awardCurrentSet(side)}
                                  className="px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 text-white"
                                >
                                  Win {periodNoun}
                                </button>
                              </div>
                            </div>
                            {sport.sportType === 'volleyball' && (
                              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-700">
                                <span className="text-slate-500">Court Rotation: #{rotation}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextRot = (rotation % 6) + 1;
                                    const nextState = { ...sportState, [rotKey]: nextRot };
                                    setSportState(nextState);
                                    persistLiveUpdate({ sportState: nextState });
                                  }}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                                >
                                  Rotate → #{(rotation % 6) + 1}
                                </button>
                              </div>
                            )}
                            {renderStatCounterButtons(
                              side,
                              statFields.filter((f) => f !== 'Rotation'),
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 6. KABADDI / KHO-KHO */}
                {template === 'kabaddi_khokho' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {periodOptions.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            setCurrentPeriod(p);
                            persistLiveUpdate({ currentPeriod: p });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                            currentPeriod === p
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const actions =
                          eventConfig?.quickActions && eventConfig.quickActions.length > 0
                            ? eventConfig.quickActions
                            : [
                                { label: '+1 Raid/Touch', points: 1 },
                                { label: '+2 Super/All-Out', points: 2 },
                                { label: '+1 Bonus', points: 1 },
                              ];
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="text-xs font-semibold flex items-center gap-1.5">
                              <HouseColorDot house={h} />
                              {h?.name}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {actions.map((act, i) => (
                                <button
                                  key={act.label}
                                  type="button"
                                  onClick={() =>
                                    addPoints(side, act.points, act.label, 'score', act.statKey)
                                  }
                                  className={`px-3 py-1.5 text-xs font-semibold rounded ${
                                    i === 0
                                      ? 'bg-blue-700 text-white'
                                      : act.points >= 2
                                        ? 'bg-slate-900 text-white'
                                        : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {act.label}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => addPoints(side, -1, 'Point Deduction (-1)')}
                                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600"
                              >
                                -1
                              </button>
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 7. RUGBY & AMERICAN FOOTBALL */}
                {template === 'rugby_gridiron' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Period:
                      </span>
                      {periodOptions.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            setCurrentPeriod(p);
                            persistLiveUpdate({
                              currentPeriod: p,
                              logEvent: { eventType: 'period_change', description: `Switched to ${p}` },
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                            currentPeriod === p
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const actions = eventConfig?.quickActions || [
                          { label: '+5 Try', points: 5 },
                          { label: '+2 Conversion', points: 2 },
                          { label: '+3 Penalty', points: 3 },
                        ];
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="text-xs font-semibold flex items-center gap-1.5">
                              <HouseColorDot house={h} />
                              {h?.name}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {actions.map((act, i) => (
                                <button
                                  key={act.label}
                                  type="button"
                                  onClick={() =>
                                    addPoints(side, act.points, act.label, 'score', act.statKey)
                                  }
                                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                                    i === 0
                                      ? 'bg-blue-700 text-white'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {act.label}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => addPoints(side, -1, 'Score Correction (-1)')}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600"
                              >
                                -1
                              </button>
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 8. BASEBALL */}
                {template === 'baseball' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
                          Inning:
                        </span>
                        {['Top 1', 'Bot 1', 'Top 2', 'Bot 2', 'Top 3', 'Bot 3', 'Top 4', 'Bot 4', 'Top 5', 'Bot 5', 'Top 6', 'Bot 6', 'Top 7', 'Bot 7'].map(
                          (inn) => (
                            <button
                              key={inn}
                              type="button"
                              onClick={() => {
                                setCurrentPeriod(inn);
                                persistLiveUpdate({ currentPeriod: inn });
                              }}
                              className={`px-2 py-1 text-[11px] font-mono rounded ${
                                currentPeriod === inn
                                  ? 'bg-blue-700 text-white font-semibold'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {inn}
                            </button>
                          ),
                        )}
                      </div>
                    </div>

                    {/* Balls / Strikes / Outs */}
                    <div className="flex flex-wrap items-center gap-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                      {[
                        { key: 'ballsCount', label: 'Balls', max: 3 },
                        { key: 'strikesCount', label: 'Strikes', max: 2 },
                        { key: 'outsCount', label: 'Outs', max: 2 },
                      ].map((counter) => {
                        const val = Number(sportState[counter.key] || 0);
                        return (
                          <div key={counter.key} className="flex items-center gap-2">
                            <span className="font-semibold">{counter.label}:</span>
                            <button
                              type="button"
                              onClick={() => {
                                const nextVal = val >= counter.max ? 0 : val + 1;
                                const nextState = { ...sportState, [counter.key]: nextVal };
                                setSportState(nextState);
                                persistLiveUpdate({ sportState: nextState });
                              }}
                              className="px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono font-bold"
                            >
                              {val} / {counter.max} (+1)
                            </button>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          const nextState = {
                            ...sportState,
                            ballsCount: 0,
                            strikesCount: 0,
                            outsCount: 0,
                          };
                          setSportState(nextState);
                          persistLiveUpdate({ sportState: nextState });
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300"
                      >
                        Reset Count
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="text-xs font-semibold flex items-center gap-1.5">
                              <HouseColorDot house={h} />
                              {h?.name}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => addPoints(side, 1, 'Run Scored (+1)')}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
                              >
                                +1 Run
                              </button>
                              <button
                                type="button"
                                onClick={() => addPoints(side, 1, 'Home Run (+1)', 'score', 'Home Runs')}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white"
                              >
                                Home Run (+1)
                              </button>
                              <button
                                type="button"
                                onClick={() => addPoints(side, -1, 'Run Adjusted (-1)')}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600"
                              >
                                -1
                              </button>
                            </div>
                            {renderStatCounterButtons(side, ['Hits', 'Home Runs', 'Errors'])}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 9. COMBAT SPORTS (Boxing, Wrestling, Judo, Karate, Taekwondo, MMA, Fencing) */}
                {template === 'combat' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {eventConfig?.periodLabel || 'Round'}:
                        </span>
                        {periodOptions.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              setCurrentPeriod(r);
                              persistLiveUpdate({
                                currentPeriod: r,
                                logEvent: { eventType: 'period_change', description: `${r} started` },
                              });
                            }}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                              currentPeriod === r
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500">Decision:</span>
                        <select
                          value={sportState.decisionType || 'Points Decision'}
                          onChange={(e) => {
                            const nextState = { ...sportState, decisionType: e.target.value };
                            setSportState(nextState);
                            persistLiveUpdate({
                              sportState: nextState,
                              logEvent: {
                                eventType: 'note',
                                description: `Bout outcome set to ${e.target.value}`,
                              },
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        >
                          <option value="Points Decision">Points Decision</option>
                          <option value="KO / TKO">KO / TKO</option>
                          <option value="Submission / Ippon">Submission / Ippon</option>
                          <option value="Referee Stoppage (RSC)">Referee Stoppage (RSC)</option>
                          <option value="Disqualification">Disqualification</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const actions =
                          eventConfig?.quickActions && eventConfig.quickActions.length > 0
                            ? eventConfig.quickActions
                            : [
                                { label: '+1 Point / Touch', points: 1 },
                                { label: '+2 Takedown', points: 2 },
                                { label: '+3 Ippon / High', points: 3 },
                              ];
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold flex items-center gap-1.5">
                                <HouseColorDot house={h} />
                                {h?.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setWinnerHouseId(h?.id || null);
                                  setIsDraw(false);
                                  persistLiveUpdate({
                                    logEvent: {
                                      eventType: 'finish',
                                      houseId: h?.id,
                                      description: `${h?.name} declared winner (${
                                        sportState.decisionType || 'Points Decision'
                                      })`,
                                    },
                                  });
                                }}
                                className={`px-2 py-1 text-[11px] font-semibold rounded border ${
                                  winnerHouseId === h?.id
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {winnerHouseId === h?.id ? 'Winner Selected' : 'Declare Winner'}
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {actions.map((act, i) => (
                                <button
                                  key={act.label}
                                  type="button"
                                  onClick={() =>
                                    addPoints(side, act.points, act.label, 'score', act.statKey)
                                  }
                                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                                    i === 0
                                      ? 'bg-blue-700 text-white'
                                      : 'bg-slate-900 text-white'
                                  }`}
                                >
                                  {act.label}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => addPoints(side, -1, 'Deduction / Caution (-1)')}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600"
                              >
                                -1 Caution
                              </button>
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 10. BOWLING (10-FRAME SCOREBOARD) */}
                {template === 'bowling' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        10-Frame Pinfall Scoreboard (Auto-Sums Total Pins)
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => persistLiveUpdate({ scoreA, scoreB, sportState })}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                      >
                        Save Frame Totals
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border border-slate-200 dark:border-slate-700 rounded-lg">
                        <thead className="bg-slate-50 dark:bg-slate-800/60">
                          <tr>
                            <th className="px-3 py-2 text-left">House</th>
                            {Array.from({ length: 10 }, (_, i) => (
                              <th key={i} className="px-1.5 py-2 text-center font-mono">
                                F{i + 1}
                              </th>
                            ))}
                            <th className="px-3 py-2 text-right font-mono">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {(['A', 'B'] as const).map((side) => {
                            const h = side === 'A' ? houseA : houseB;
                            const frames = side === 'A' ? framesA : framesB;
                            const total = side === 'A' ? scoreA : scoreB;
                            return (
                              <tr key={side}>
                                <td className="px-3 py-2 font-semibold whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1.5">
                                    <HouseColorDot house={h} />
                                    {h?.name}
                                  </span>
                                </td>
                                {frames.map((val, fIdx) => (
                                  <td key={fIdx} className="px-1 py-1.5 text-center">
                                    <input
                                      type="number"
                                      min={0}
                                      max={30}
                                      value={val}
                                      onChange={(e) =>
                                        updateBowlingFrame(side, fIdx, Number(e.target.value))
                                      }
                                      className="w-11 px-1 py-1 text-center font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                    />
                                  </td>
                                ))}
                                <td className="px-3 py-2 text-right font-mono font-bold text-sm">
                                  {total}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => (
                        <div key={side}>{renderStatCounterButtons(side, statFields)}</div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 11. TARGET ROUNDS & CUE FRAMES (Archery, Shooting, Golf, Darts, Snooker, Billiards, Curling) */}
                {(template === 'target_rounds' || template === 'cue_frames') && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {eventConfig?.periodLabel || 'Round'}:
                        </span>
                        {periodOptions.slice(0, 10).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setCurrentPeriod(p);
                              persistLiveUpdate({ currentPeriod: p });
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg ${
                              currentPeriod === p
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>

                    {template === 'cue_frames' && (
                      <div className="flex flex-wrap gap-2">
                        {setsList.map((s, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setSportState({ ...sportState, sets: setsList, activeSetIdx: idx })
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-mono ${
                              idx === activeSetIdx
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 font-semibold'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {periodNoun} {idx + 1}: {s.a} – {s.b}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const framePts =
                          side === 'A' ? setsList[activeSetIdx]?.a || 0 : setsList[activeSetIdx]?.b || 0;
                        const actions = eventConfig?.quickActions || [{ label: '+1 Point', points: 1 }];
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold flex items-center gap-1.5">
                                <HouseColorDot house={h} />
                                {h?.name}
                              </span>
                              {template === 'cue_frames' && (
                                <span className="text-xs font-mono text-slate-500">
                                  Active {periodNoun}: <strong>{framePts}</strong>
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {actions.map((act, idx) => (
                                <button
                                  key={act.label}
                                  type="button"
                                  onClick={() => {
                                    if (template === 'cue_frames' && sport.sportType !== 'curling') {
                                      setSportPoint(side, act.points);
                                    } else {
                                      addPoints(side, act.points, act.label, 'score', act.statKey);
                                    }
                                  }}
                                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                                    idx === 0
                                      ? 'bg-blue-700 text-white'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {act.label}
                                </button>
                              ))}
                              {template === 'cue_frames' && sport.sportType !== 'curling' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setSportPoint(side, -1)}
                                    className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600"
                                  >
                                    -1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => awardCurrentSet(side)}
                                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
                                  >
                                    Win {periodNoun}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => addPoints(side, -1, 'Score Adjusted (-1)')}
                                  className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600"
                                >
                                  -1
                                </button>
                              )}
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 12. CHESS */}
                {template === 'chess' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Chess Match Controls &amp; Outcome
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        Moves: {Number(sportState.moves || 0)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const moves = Number(sportState.moves || 0) + 1;
                          const nextState = { ...sportState, moves };
                          setSportState(nextState);
                          persistLiveUpdate({ sportState: nextState });
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800"
                      >
                        +1 Move
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setScoreA(1);
                          setScoreB(0);
                          setWinnerHouseId(houseA?.id || null);
                          setIsDraw(false);
                          persistLiveUpdate({
                            scoreA: 1,
                            scoreB: 0,
                            logEvent: {
                              eventType: 'finish',
                              houseId: houseA?.id,
                              description: `${houseA?.name} won (1 - 0)`,
                            },
                          });
                        }}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
                      >
                        {houseA?.name} Wins (1 - 0)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setScoreA(1);
                          setScoreB(1);
                          setWinnerHouseId(null);
                          setIsDraw(true);
                          persistLiveUpdate({
                            scoreA: 1,
                            scoreB: 1,
                            logEvent: {
                              eventType: 'finish',
                              description: 'Match Drawn (½ - ½)',
                            },
                          });
                        }}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 text-white"
                      >
                        Draw (½ - ½)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setScoreA(0);
                          setScoreB(1);
                          setWinnerHouseId(houseB?.id || null);
                          setIsDraw(false);
                          persistLiveUpdate({
                            scoreA: 0,
                            scoreB: 1,
                            logEvent: {
                              eventType: 'finish',
                              houseId: houseB?.id,
                              description: `${houseB?.name} won (0 - 1)`,
                            },
                          });
                        }}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
                      >
                        {houseB?.name} Wins (0 - 1)
                      </button>
                    </div>
                  </div>
                )}

                {/* 13. ESPORTS */}
                {template === 'esports' && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Esports Series &amp; Map Tracker (Main Score = Maps / Games Won)
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {setsList.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setSportState({ ...sportState, sets: setsList, activeSetIdx: idx })
                          }
                          className={`px-3 py-2 rounded-lg border text-xs font-mono ${
                            idx === activeSetIdx
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 font-semibold'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Map {idx + 1}: {s.a} – {s.b}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const curPts =
                          side === 'A' ? setsList[activeSetIdx]?.a || 0 : setsList[activeSetIdx]?.b || 0;
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold flex items-center gap-1.5">
                                <HouseColorDot house={h} />
                                {h?.name} (Map {activeSetIdx + 1}: {curPts})
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setSportPoint(side, 1)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
                              >
                                +1 Round Win
                              </button>
                              <button
                                type="button"
                                onClick={() => setSportPoint(side, -1)}
                                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600"
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                onClick={() => awardCurrentSet(side)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
                              >
                                Win Map
                              </button>
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 14. TUG OF WAR & DYNAMIC CUSTOM TEMPLATE */}
                {(template === 'tug_of_war' || template === 'custom') && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {template === 'tug_of_war'
                          ? 'Best-of-3 Pulls Tracker'
                          : `${sport.name} Custom Score Controls`}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {periodOptions.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setCurrentPeriod(p);
                              persistLiveUpdate({ currentPeriod: p });
                            }}
                            className={`px-2.5 py-1 text-xs rounded-lg ${
                              currentPeriod === p
                                ? 'bg-blue-700 text-white font-semibold'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const h = side === 'A' ? houseA : houseB;
                        const theme = side === 'A' ? themeA : themeB;
                        const actions =
                          eventConfig?.quickActions && eventConfig.quickActions.length > 0
                            ? eventConfig.quickActions
                            : [
                                {
                                  label: template === 'tug_of_war' ? '+1 Pull Won' : '+1 Point',
                                  points: 1,
                                },
                              ];
                        return (
                          <div
                            key={side}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 border-l-4 space-y-2.5"
                            style={theme.accentBorderStyle}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold flex items-center gap-1.5">
                                <HouseColorDot house={h} />
                                {h?.name}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => addPoints(side, -1, 'Score Adjusted (-1)')}
                                  className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600"
                                >
                                  -1
                                </button>
                                {actions.map((act) => (
                                  <button
                                    key={act.label}
                                    type="button"
                                    onClick={() =>
                                      addPoints(side, act.points, act.label, 'score', act.statKey)
                                    }
                                    className="px-3 py-1.5 text-xs font-semibold rounded bg-blue-700 text-white"
                                  >
                                    {act.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            {renderStatCounterButtons(side, statFields)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Match Incident / Penalty Recorder */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <input
                    type="text"
                    placeholder="Record match incident, penalty note, or milestone..."
                    value={customIncidentText}
                    onChange={(e) => setCustomIncidentText(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    disabled={!customIncidentText.trim() || busy}
                    onClick={() => {
                      persistLiveUpdate({
                        logEvent: {
                          eventType: 'note',
                          description: customIncidentText.trim(),
                        },
                      });
                      setCustomIncidentText('');
                    }}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Log Event
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Rule Preview & Result Submission / Approval Footer */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {activeRule ? (
              <span>
                Rule ({activeRule.format}): 1st {activeRule.firstPlacePoints}pts · 2nd{' '}
                {activeRule.secondPlacePoints}pts · 3rd {activeRule.thirdPlacePoints}pts · Win{' '}
                {activeRule.winPoints}pts · Draw {activeRule.drawPoints}pts
                {activeRule.enableParticipationPoints
                  ? ` · Participation +${activeRule.participationPoints}`
                  : ''}
              </span>
            ) : (
              <span>Standard default scoring rule will be applied upon approval.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canScore && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSubmitResult}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-blue-700 text-blue-700 dark:text-blue-400 dark:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5 inline mr-1.5" />
                Submit Result
              </button>
            )}

            {canApprove && (
              <button
                type="button"
                disabled={busy}
                onClick={handleApproveResult}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                <Award className="w-3.5 h-3.5 inline mr-1.5" />
                Approve &amp; Award House Points
              </button>
            )}

            {canCorrect && !correctionOpen && (
              <button
                type="button"
                onClick={() => setCorrectionOpen(true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-600 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5 inline mr-1.5" />
                Correct Approved Score
              </button>
            )}
          </div>
        </div>

        {/* Super Admin Score Correction Form */}
        {correctionOpen && canCorrect && (
          <form
            onSubmit={handleCorrectScore}
            className="mt-4 p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 space-y-3"
          >
            <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Official Score Correction (Logged Permanently)
            </div>
            {!isMultiPlacement && (
              <div className="grid grid-cols-2 gap-3 max-w-md">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    {houseA?.name || 'Side A'} Final Score
                  </label>
                  <input
                    type="number"
                    value={scoreA}
                    onChange={(e) => setScoreA(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    {houseB?.name || 'Side B'} Final Score
                  </label>
                  <input
                    type="number"
                    value={scoreB}
                    onChange={(e) => setScoreB(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Mandatory Correction Reason
              </label>
              <input
                type="text"
                required
                placeholder="Explain why the official score is being amended..."
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800"
              >
                Apply Correction &amp; Recalculate Leaderboard
              </button>
              <button
                type="button"
                onClick={() => setCorrectionOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Match Event Log & Score Correction Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live Match Timeline &amp; Events
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {matchEvents.length} events
            </span>
          </div>
          {matchEvents.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No match events recorded yet. Score updates and incidents will appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {matchEvents.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                  <div>
                    <div className="text-slate-800 dark:text-slate-200">{ev.description}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {ev.period || 'Match'} · {ev.eventType}
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
                    {new Date(ev.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Score Correction Audit History
            </h3>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          {corrections.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No post-approval score corrections have been recorded for this match.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {corrections.map((c) => (
                <div key={c.id} className="py-3 text-sm space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {c.changedByName}
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      {new Date(c.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">Reason: {c.reason}</div>
                  <div className="text-xs font-mono text-slate-500">
                    {c.previousData?.scoreA ?? '-'}–{c.previousData?.scoreB ?? '-'} →{' '}
                    {c.newData?.scoreA ?? '-'}–{c.newData?.scoreB ?? '-'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
