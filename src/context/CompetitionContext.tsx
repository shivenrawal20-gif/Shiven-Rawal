import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import {
  AcademicYear,
  CompetitionEvent,
  EventRegistration,
  House,
  LeaderboardPayload,
  LedgerEntry,
  Match,
  NotificationItem,
  Player,
  SchoolSettings,
  ScoreCorrectionLog,
  ScoringRule,
  Sport,
} from '../types/competition.ts';

interface DashboardDataState {
  settings: SchoolSettings | null;
  academicYears: AcademicYear[];
  houses: House[];
  sports: Sport[];
  scoringRules: ScoringRule[];
  events: CompetitionEvent[];
  matches: Match[];
  players: Player[];
  registrations: EventRegistration[];
  notifications: NotificationItem[];
  readNotificationIds: number[];
  recentLedger: LedgerEntry[];
  scoreCorrections: ScoreCorrectionLog[];
  leaderboard: LeaderboardPayload | null;
}

interface CompetitionContextValue extends DashboardDataState {
  loading: boolean;
  error: string | null;
  selectedYear: string;
  setSelectedYear: (year: string) => void;
  refreshAll: () => Promise<void>;
  getHouse: (houseId: number | null | undefined) => House | undefined;
  getSport: (sportId: number | null | undefined) => Sport | undefined;
  getEvent: (eventId: number | null | undefined) => CompetitionEvent | undefined;
  getPlayer: (playerId: number | null | undefined) => Player | undefined;
}

const CompetitionContext = createContext<CompetitionContextValue | null>(null);

export function CompetitionProvider({ children }: { children: React.ReactNode }) {
  const { apiFetch, dbUser } = useAuth();
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<DashboardDataState>({
    settings: null,
    academicYears: [],
    houses: [],
    sports: [],
    scoringRules: [],
    events: [],
    matches: [],
    players: [],
    registrations: [],
    notifications: [],
    readNotificationIds: [],
    recentLedger: [],
    scoreCorrections: [],
    leaderboard: null,
  });

  const refreshAll = useCallback(async () => {
    try {
      const qs = selectedYear ? `?academicYear=${encodeURIComponent(selectedYear)}` : '';
      const data = await apiFetch<DashboardDataState>(`/api/dashboard-data${qs}`);
      setState({
        settings: data.settings,
        academicYears: data.academicYears || [],
        houses: data.houses || [],
        sports: data.sports || [],
        scoringRules: data.scoringRules || [],
        events: data.events || [],
        matches: data.matches || [],
        players: data.players || [],
        registrations: data.registrations || [],
        notifications: data.notifications || [],
        readNotificationIds: data.readNotificationIds || [],
        recentLedger: data.recentLedger || [],
        scoreCorrections: data.scoreCorrections || [],
        leaderboard: data.leaderboard || null,
      });
      if (!selectedYear && data.settings?.activeAcademicYear) {
        setSelectedYear(data.settings.activeAcademicYear);
      }
      setError(null);
    } catch (err: any) {
      console.error('Failed to load competition data:', err);
      setError(err.message || 'Unable to load competition data.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, selectedYear]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll, dbUser?.uid]);

  // Real-time WebSocket subscription (with polling fallback on serverless hosts such as Vercel)
  const refreshTimerRef = useRef<number | null>(null);
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let closed = false;
    let connectedOnce = false;
    let consecutiveFailures = 0;

    const startPollingFallback = () => {
      if (pollTimer !== null || closed) return;
      pollTimer = window.setInterval(() => {
        refreshAll();
      }, 10000);
    };

    const connect = () => {
      if (closed) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      } catch {
        startPollingFallback();
        return;
      }

      ws.onopen = () => {
        connectedOnce = true;
        consecutiveFailures = 0;
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'match:live' && msg.payload?.match) {
            const updatedMatch: Match = msg.payload.match;
            setState((prev) => ({
              ...prev,
              matches: prev.matches.map((m) => (m.id === updatedMatch.id ? updatedMatch : m)),
            }));
          } else if (msg.type !== 'connected') {
            if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
            refreshTimerRef.current = window.setTimeout(() => {
              refreshAll();
            }, 120);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (closed) return;
        if (!connectedOnce) {
          consecutiveFailures += 1;
          if (consecutiveFailures >= 2) {
            startPollingFallback();
            return;
          }
        }
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      if (ws) ws.close();
    };
  }, [refreshAll]);

  const getHouse = useCallback(
    (houseId: number | null | undefined) => state.houses.find((h) => h.id === houseId),
    [state.houses],
  );

  const getSport = useCallback(
    (sportId: number | null | undefined) => state.sports.find((s) => s.id === sportId),
    [state.sports],
  );

  const getEvent = useCallback(
    (eventId: number | null | undefined) => state.events.find((e) => e.id === eventId),
    [state.events],
  );

  const getPlayer = useCallback(
    (playerId: number | null | undefined) => state.players.find((p) => p.id === playerId),
    [state.players],
  );

  return (
    <CompetitionContext.Provider
      value={{
        ...state,
        loading,
        error,
        selectedYear: selectedYear || state.settings?.activeAcademicYear || '2026-2027',
        setSelectedYear,
        refreshAll,
        getHouse,
        getSport,
        getEvent,
        getPlayer,
      }}
    >
      {children}
    </CompetitionContext.Provider>
  );
}

export function useCompetition() {
  const ctx = useContext(CompetitionContext);
  if (!ctx) throw new Error('useCompetition must be used inside CompetitionProvider');
  return ctx;
}
