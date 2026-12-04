import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  GitBranch,
  PlayCircle,
  Plus,
  QrCode,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { HouseColorDot } from '../lib/houseStyles.tsx';
import { SportIcon } from '../lib/sportIcons.tsx';
import { CompetitionEvent, Match } from '../types/competition.ts';

interface OfficialOption {
  id: number;
  displayName: string;
  email: string;
  role: string;
}

export function EventsFixturesView({
  onOpenMatchScorer,
}: {
  onOpenMatchScorer: (matchId: number) => void;
}) {
  const { apiFetch, effectiveRole, dbUser } = useAuth();
  const {
    sports,
    houses,
    events,
    matches,
    players,
    registrations,
    selectedYear,
    getHouse,
    getSport,
    getEvent,
    getPlayer,
    refreshAll,
  } = useCompetition();

  const [tab, setTab] = useState<'events' | 'schedule' | 'brackets' | 'calendar'>('events');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedBracketEventId, setSelectedBracketEventId] = useState<number | null>(null);

  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [officials, setOfficials] = useState<OfficialOption[]>([]);
  const [evForm, setEvForm] = useState({
    name: '',
    sportId: '',
    sportName: '',
    academicYear: selectedYear || '2026-2027',
    ageGroup: 'U-16',
    genderCategory: 'Boys',
    format: 'team' as 'team' | 'individual',
    tournamentType: 'knockout' as 'knockout' | 'league' | 'heats_final' | 'single_event',
    participatingHouseIds: [] as number[],
    eventDate: new Date().toISOString().slice(0, 10),
    eventTime: '09:30',
    venue: 'Main Stadium',
    refereeUserId: '',
    refereeName: '',
  });

  const [regModalEvent, setRegModalEvent] = useState<CompetitionEvent | null>(null);
  const [regPlayerId, setRegPlayerId] = useState('');
  const [quickRegPlayer, setQuickRegPlayer] = useState({
    name: '',
    studentId: '',
    houseId: '',
    className: '',
  });
  const [qrCheckInCode, setQrCheckInCode] = useState('');

  const [showCreateMatch, setShowCreateMatch] = useState(false);
  const [createMatchForm, setCreateMatchForm] = useState({
    eventId: '',
    roundName: 'League Match',
    houseAId: '',
    houseBId: '',
    playerAId: '',
    playerBId: '',
    multiHouse: false,
    scheduledDate: new Date().toISOString().slice(0, 10),
    scheduledTime: '10:00',
    venue: 'Main Stadium',
    refereeUserId: '',
    refereeName: '',
    ignoreConflict: false,
  });

  const [editMatchModal, setEditMatchModal] = useState<Match | null>(null);
  const [matchEditForm, setMatchEditForm] = useState({
    scheduledDate: '',
    scheduledTime: '',
    venue: '',
    status: 'upcoming',
    refereeUserId: '',
    refereeName: '',
    ignoreConflict: false,
  });

  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'event'; item: CompetitionEvent }
    | { type: 'match'; item: Match }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canManageEvents =
    effectiveRole === 'super_admin' || effectiveRole === 'sports_coordinator';
  const canRegisterPlayers =
    canManageEvents || effectiveRole === 'coach';

  const loadOfficials = async () => {
    try {
      const list = await apiFetch<OfficialOption[]>('/api/referees');
      setOfficials(list);
    } catch {
      // unauthenticated or viewer
    }
  };

  const activeSports = useMemo(() => sports.filter((s) => s.isActive), [sports]);

  const openCreateEvent = () => {
    loadOfficials();
    setEvForm((prev) => ({
      ...prev,
      sportId: prev.sportId || (activeSports[0] ? String(activeSports[0].id) : '__custom__'),
      academicYear: selectedYear || prev.academicYear || '2026-2027',
      participatingHouseIds:
        prev.participatingHouseIds.length > 0
          ? prev.participatingHouseIds
          : houses.map((h) => h.id),
    }));
    setShowCreateEvent(true);
    setErr(null);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const useCustomSport = evForm.sportId === '__custom__' || !evForm.sportId;
    if (useCustomSport && !evForm.sportName.trim()) {
      setErr('Please select a sport or type a custom sport name.');
      return;
    }
    try {
      await apiFetch('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          ...evForm,
          sportId: useCustomSport ? undefined : Number(evForm.sportId),
          sportName: useCustomSport ? evForm.sportName.trim() : undefined,
          academicYear: evForm.academicYear.trim() || selectedYear || '2026-2027',
          refereeUserId: evForm.refereeUserId ? Number(evForm.refereeUserId) : null,
        }),
      });
      setShowCreateEvent(false);
      setMsg(`Event "${evForm.name}" created successfully.`);
      setEvForm((p) => ({ ...p, name: '', sportName: '' }));
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to create event.');
    }
  };

  const handleGenerateFixtures = async (ev: CompetitionEvent) => {
    setErr(null);
    setMsg(null);
    try {
      const created = await apiFetch<Match[]>(`/api/events/${ev.id}/generate-fixtures`, {
        method: 'POST',
      });
      setMsg(`Generated ${created.length} match fixture(s) for ${ev.name}.`);
      setSelectedBracketEventId(ev.id);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to generate fixtures.');
    }
  };

  const handleRegisterPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regModalEvent || !regPlayerId) return;
    setErr(null);
    try {
      await apiFetch(`/api/events/${regModalEvent.id}/registrations`, {
        method: 'POST',
        body: JSON.stringify({ playerId: Number(regPlayerId) }),
      });
      setRegPlayerId('');
      setMsg('Player registered to event.');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Registration failed.');
    }
  };

  const handleQuickCreateAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regModalEvent || !quickRegPlayer.name.trim()) return;
    const targetHouseId =
      effectiveRole === 'coach' && dbUser?.houseId
        ? dbUser.houseId
        : Number(quickRegPlayer.houseId || houses[0]?.id);
    if (!targetHouseId) {
      setErr('Please select a house for the player.');
      return;
    }
    setErr(null);
    try {
      const createdPlayer = await apiFetch<{ id: number; name: string }>('/api/players', {
        method: 'POST',
        body: JSON.stringify({
          name: quickRegPlayer.name.trim(),
          studentId: quickRegPlayer.studentId.trim() || undefined,
          houseId: targetHouseId,
          className: quickRegPlayer.className.trim() || 'General',
          ageGroup: regModalEvent.ageGroup || 'Open',
          gender: regModalEvent.genderCategory || 'Mixed',
        }),
      });
      await apiFetch(`/api/events/${regModalEvent.id}/registrations`, {
        method: 'POST',
        body: JSON.stringify({ playerId: createdPlayer.id }),
      });
      setQuickRegPlayer({ name: '', studentId: '', houseId: String(targetHouseId), className: '' });
      setMsg(`Created "${createdPlayer.name}" and registered for ${regModalEvent.name}.`);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to add and register player.');
    }
  };

  const openCreateMatchModal = () => {
    loadOfficials();
    const firstEv = events[0];
    setCreateMatchForm({
      eventId: firstEv ? String(firstEv.id) : '',
      roundName: 'League Match',
      houseAId: houses[0] ? String(houses[0].id) : '',
      houseBId: houses[1] ? String(houses[1].id) : '',
      playerAId: '',
      playerBId: '',
      multiHouse: false,
      scheduledDate: firstEv?.eventDate || new Date().toISOString().slice(0, 10),
      scheduledTime: firstEv?.eventTime || '10:00',
      venue: firstEv?.venue || 'Main Stadium',
      refereeUserId: '',
      refereeName: '',
      ignoreConflict: false,
    });
    setShowCreateMatch(true);
    setErr(null);
  };

  const handleCreateCustomMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const ev = events.find((x) => String(x.id) === createMatchForm.eventId);
      await apiFetch('/api/matches', {
        method: 'POST',
        body: JSON.stringify({
          eventId: Number(createMatchForm.eventId),
          roundName: createMatchForm.roundName.trim() || 'Match',
          houseAId: createMatchForm.multiHouse || !createMatchForm.houseAId ? null : Number(createMatchForm.houseAId),
          houseBId: createMatchForm.multiHouse || !createMatchForm.houseBId ? null : Number(createMatchForm.houseBId),
          playerAId: createMatchForm.playerAId ? Number(createMatchForm.playerAId) : null,
          playerBId: createMatchForm.playerBId ? Number(createMatchForm.playerBId) : null,
          participantHouseIds: createMatchForm.multiHouse
            ? (ev?.participatingHouseIds.length ? ev.participatingHouseIds : houses.map((h) => h.id))
            : [createMatchForm.houseAId, createMatchForm.houseBId].filter(Boolean).map(Number),
          scheduledDate: createMatchForm.scheduledDate,
          scheduledTime: createMatchForm.scheduledTime,
          venue: createMatchForm.venue.trim(),
          refereeUserId: createMatchForm.refereeUserId ? Number(createMatchForm.refereeUserId) : null,
          refereeName: createMatchForm.refereeName.trim() || null,
          ignoreConflict: createMatchForm.ignoreConflict,
        }),
      });
      setShowCreateMatch(false);
      setMsg('Custom match fixture created.');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to create custom match.');
    }
  };

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regModalEvent || !qrCheckInCode.trim()) return;
    setErr(null);
    try {
      await apiFetch(`/api/events/${regModalEvent.id}/check-in`, {
        method: 'POST',
        body: JSON.stringify({ studentId: qrCheckInCode.trim() }),
      });
      setMsg(`Checked in Student ID ${qrCheckInCode.trim()}.`);
      setQrCheckInCode('');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Check-in failed.');
    }
  };

  const openEditMatch = (m: Match) => {
    loadOfficials();
    setEditMatchModal(m);
    setMatchEditForm({
      scheduledDate: m.scheduledDate,
      scheduledTime: m.scheduledTime,
      venue: m.venue,
      status: m.status,
      refereeUserId: m.refereeUserId ? String(m.refereeUserId) : '',
      refereeName: m.refereeName || '',
      ignoreConflict: false,
    });
    setErr(null);
  };

  const handleSaveMatchUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMatchModal) return;
    setErr(null);
    try {
      await apiFetch(`/api/matches/${editMatchModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...matchEditForm,
          refereeUserId: matchEditForm.refereeUserId ? Number(matchEditForm.refereeUserId) : null,
        }),
      });
      setEditMatchModal(null);
      setMsg(`Match #${editMatchModal.matchNumber} updated.`);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to update match.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErr(null);
    setMsg(null);
    try {
      if (deleteTarget.type === 'event') {
        await apiFetch(`/api/events/${deleteTarget.item.id}`, { method: 'DELETE' });
        setMsg(`Deleted event "${deleteTarget.item.name}" and its matches/registrations.`);
      } else {
        await apiFetch(`/api/matches/${deleteTarget.item.id}`, { method: 'DELETE' });
        setMsg(`Deleted match #${deleteTarget.item.matchNumber}.`);
      }
      setDeleteTarget(null);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to delete item.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (statusFilter === 'upcoming') return m.status === 'upcoming' || m.status === 'postponed';
      if (statusFilter === 'ongoing') return m.status === 'live' || m.status === 'submitted';
      if (statusFilter === 'completed') return m.status === 'approved';
      return true;
    });
  }, [matches, statusFilter]);

  const bracketEvent = useMemo(() => {
    if (selectedBracketEventId) {
      const f = events.find((e) => e.id === selectedBracketEventId);
      if (f) return f;
    }
    return events.find((e) => matches.some((m) => m.eventId === e.id)) || events[0] || null;
  }, [selectedBracketEventId, events, matches]);

  const bracketMatches = useMemo(
    () => (bracketEvent ? matches.filter((m) => m.eventId === bracketEvent.id) : []),
    [bracketEvent, matches],
  );

  // Calendar groupings by date
  const calendarDays = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of matches) {
      const list = map.get(m.scheduledDate) || [];
      list.push(m);
      map.set(m.scheduledDate, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [matches]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Events, Fixtures &amp; Brackets
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Schedule events, manage participant check-ins, generate brackets, and detect venue
            conflicts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { id: 'events', label: 'Events' },
              { id: 'schedule', label: 'Matches' },
              { id: 'brackets', label: 'Brackets' },
              { id: 'calendar', label: 'Calendar' },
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

          {canManageEvents && (
            <button
              type="button"
              onClick={openCreateEvent}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 inline mr-1" />
              Create Event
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
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {/* TAB 1: EVENTS */}
      {tab === 'events' && (
        <div>
          {events.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
              <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                No Events Scheduled Yet
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {sports.length === 0
                  ? 'First create a sport in Sports & Scoring, then create your inter-house events here.'
                  : 'Create an event, register house athletes, and generate knockout or league fixtures.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {events.map((ev) => {
                const sp = getSport(ev.sportId);
                const evMatches = matches.filter((m) => m.eventId === ev.id);
                const evRegs = registrations.filter((r) => r.eventId === ev.id);
                return (
                  <div
                    key={ev.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <SportIcon name={sp?.iconName} className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>
                            {sp?.name || 'Sport'} · {ev.ageGroup} · {ev.genderCategory} ·{' '}
                            <span className="capitalize">{ev.format}</span>
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                          {ev.name}
                        </h3>
                        <div className="text-xs text-slate-500 mt-1">
                          {ev.eventDate} at {ev.eventTime} · {ev.venue} ·{' '}
                          <span className="capitalize">{ev.tournamentType.replace('_', ' ')}</span>
                        </div>
                      </div>
                      <span className="text-xs font-semibold uppercase text-blue-700 dark:text-blue-400">
                        {ev.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <div>
                        Houses:{' '}
                        {ev.participatingHouseIds
                          .map((id) => getHouse(id)?.name)
                          .filter(Boolean)
                          .join(', ')}
                      </div>
                      <div className="font-mono tabular-nums">
                        {evRegs.length} athletes · {evMatches.length} matches
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setRegModalEvent(ev)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <UserPlus className="w-3.5 h-3.5 inline mr-1" />
                        Registrations &amp; QR Check-In ({evRegs.length})
                      </button>

                      {canManageEvents && evMatches.length === 0 && (
                        <button
                          type="button"
                          onClick={() => handleGenerateFixtures(ev)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                        >
                          <GitBranch className="w-3.5 h-3.5 inline mr-1" />
                          Generate Fixtures
                        </button>
                      )}

                      {evMatches.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBracketEventId(ev.id);
                            setTab('brackets');
                          }}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          View Bracket / Matches
                        </button>
                      )}

                      {canManageEvents && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'event', item: ev })}
                          className="ml-auto px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MATCH SCHEDULE (UPCOMING / ONGOING / COMPLETED) */}
      {tab === 'schedule' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
              {[
                { id: 'all', label: 'All Matches' },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'ongoing', label: 'Ongoing / Submitted' },
                { id: 'completed', label: 'Completed' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    statusFilter === f.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {canManageEvents && events.length > 0 && (
              <button
                type="button"
                onClick={openCreateMatchModal}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-700 text-blue-700 dark:text-blue-400 dark:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 inline mr-1" />
                Create Custom Match
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredMatches.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No matches found in this category.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300 text-left">
                    <tr>
                      <th className="px-4 py-3">Match</th>
                      <th className="px-4 py-3">Event / Round</th>
                      <th className="px-4 py-3">Matchup</th>
                      <th className="px-4 py-3">Date &amp; Venue</th>
                      <th className="px-4 py-3">Referee</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredMatches.map((m) => {
                      const ev = getEvent(m.eventId);
                      const sp = ev ? getSport(ev.sportId) : undefined;
                      const hA = getHouse(m.houseAId);
                      const hB = getHouse(m.houseBId);
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-mono text-xs text-slate-500">
                            #{m.matchNumber}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-white">
                              {ev?.name || `Event #${m.eventId}`}
                            </div>
                            <div className="text-xs text-slate-500">
                              {sp?.name} · {m.roundName}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium">
                            {m.participantHouseIds && m.participantHouseIds.length > 2 ? (
                              <span>Multi-House ({m.participantHouseIds.length} Houses)</span>
                            ) : (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1.5">
                                  <HouseColorDot house={hA} />
                                  <span>{hA?.name || 'TBD'}</span>
                                </span>
                                <span className="text-slate-400 text-xs">vs</span>
                                <span className="inline-flex items-center gap-1.5">
                                  <HouseColorDot house={hB} />
                                  <span>{hB?.name || 'TBD'}</span>
                                </span>
                              </div>
                            )}
                            <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                              Score: {m.scoreA} – {m.scoreB}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            <div className="font-mono">
                              {m.scheduledDate} · {m.scheduledTime}
                            </div>
                            <div className="text-slate-500">{m.venue}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            {m.refereeName || 'Unassigned'}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">
                            {m.status}
                          </td>
                          <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenMatchScorer(m.id)}
                              className="px-2.5 py-1 text-xs font-semibold rounded bg-blue-700 text-white hover:bg-blue-800"
                            >
                              <PlayCircle className="w-3.5 h-3.5 inline mr-1" />
                              Score
                            </button>
                            {canManageEvents && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditMatch(m)}
                                  className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  Schedule / Official
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ type: 'match', item: m })}
                                  className="px-2.5 py-1 text-xs font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                  title="Delete Match"
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline" />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: KNOCKOUT BRACKETS & LEAGUE MATRIX */}
      {tab === 'brackets' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Select Event:
            </label>
            <select
              value={bracketEvent?.id || ''}
              onChange={(e) => setSelectedBracketEventId(Number(e.target.value))}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({ev.tournamentType.replace('_', ' ')})
                </option>
              ))}
            </select>
          </div>

          {!bracketEvent || bracketMatches.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              No fixtures generated for this event yet.
            </div>
          ) : bracketEvent.tournamentType === 'knockout' && bracketMatches.length >= 3 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 overflow-x-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 min-w-[640px]">
                {/* Semi-Finals Column */}
                <div className="space-y-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Semi-Finals
                  </h3>
                  {bracketMatches
                    .filter((m) => m.roundName === 'Semi-Final')
                    .map((m) => {
                      const hA = getHouse(m.houseAId);
                      const hB = getHouse(m.houseBId);
                      return (
                        <div
                          key={m.id}
                          className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2"
                        >
                          <div className="flex justify-between text-xs text-slate-500">
                            <span>
                              Match #{m.matchNumber} · {m.scheduledTime}
                            </span>
                            <span className="uppercase font-semibold">{m.status}</span>
                          </div>
                          <div className="flex items-center justify-between py-1">
                            <span
                              className={`font-semibold ${
                                m.winnerHouseId === hA?.id
                                  ? 'text-blue-700 dark:text-blue-400'
                                  : ''
                              }`}
                            >
                              {hA?.name || 'TBD'}
                            </span>
                            <span className="font-mono font-bold tabular-nums">{m.scoreA}</span>
                          </div>
                          <div className="flex items-center justify-between py-1 border-t border-slate-100 dark:border-slate-800">
                            <span
                              className={`font-semibold ${
                                m.winnerHouseId === hB?.id
                                  ? 'text-blue-700 dark:text-blue-400'
                                  : ''
                              }`}
                            >
                              {hB?.name || 'TBD'}
                            </span>
                            <span className="font-mono font-bold tabular-nums">{m.scoreB}</span>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Final & 3rd Place Column */}
                <div className="space-y-6 flex flex-col justify-center">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Championship &amp; 3rd Place
                  </h3>
                  {bracketMatches
                    .filter((m) => m.roundName === 'Final' || m.roundName === '3rd Place')
                    .map((m) => {
                      const hA = getHouse(m.houseAId);
                      const hB = getHouse(m.houseBId);
                      return (
                        <div
                          key={m.id}
                          className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2 bg-slate-50/50 dark:bg-slate-800/30"
                        >
                          <div className="flex justify-between text-xs text-slate-500">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {m.roundName} · {m.scheduledTime}
                            </span>
                            <span className="uppercase font-semibold">{m.status}</span>
                          </div>
                          <div className="flex items-center justify-between py-1">
                            <span className="font-semibold">{hA?.name || 'Winner SF1 / TBD'}</span>
                            <span className="font-mono font-bold tabular-nums">{m.scoreA}</span>
                          </div>
                          <div className="flex items-center justify-between py-1 border-t border-slate-100 dark:border-slate-800">
                            <span className="font-semibold">{hB?.name || 'Winner SF2 / TBD'}</span>
                            <span className="font-mono font-bold tabular-nums">{m.scoreB}</span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bracketMatches.map((m) => {
                const hA = getHouse(m.houseAId);
                const hB = getHouse(m.houseBId);
                return (
                  <div
                    key={m.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2"
                  >
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>
                        {m.roundName} · {m.scheduledDate} {m.scheduledTime}
                      </span>
                      <span className="uppercase font-semibold">{m.status}</span>
                    </div>
                    <div className="text-base font-bold text-slate-900 dark:text-white flex items-center justify-between">
                      <span>
                        {m.participantHouseIds && m.participantHouseIds.length > 2
                          ? `${bracketEvent.name} Final`
                          : `${hA?.name || 'TBD'} vs ${hB?.name || 'TBD'}`}
                      </span>
                      <span className="font-mono tabular-nums">
                        {m.scoreA} – {m.scoreB}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MATCH CALENDAR */}
      {tab === 'calendar' && (
        <div className="space-y-4">
          {calendarDays.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              No scheduled matches to display on the calendar.
            </div>
          ) : (
            calendarDays.map(([day, dayMatches]) => (
              <div
                key={day}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm text-slate-900 dark:text-white font-mono">
                  {day} · {dayMatches.length} Match(es)
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dayMatches.map((m) => {
                    const ev = getEvent(m.eventId);
                    const hA = getHouse(m.houseAId);
                    const hB = getHouse(m.houseBId);
                    return (
                      <div
                        key={m.id}
                        className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-4">
                          <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                            {m.scheduledTime}
                          </span>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {ev?.name} — {m.roundName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {m.participantHouseIds && m.participantHouseIds.length > 2
                                ? 'All Participating Houses'
                                : `${hA?.name || 'TBD'} vs ${hB?.name || 'TBD'}`}{' '}
                              · {m.venue}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold uppercase text-slate-500">
                          {m.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CREATE EVENT MODAL */}
      {showCreateEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateEvent}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Create Sports Event</h3>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Event Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Senior Boys 100m Sprint / U-16 Football Cup"
                value={evForm.name}
                onChange={(e) => setEvForm({ ...evForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Sport
                </label>
                <select
                  value={evForm.sportId}
                  onChange={(e) => setEvForm({ ...evForm, sportId: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {Array.from(new Set(activeSports.map((s) => s.sportCategory))).map((cat) => (
                    <optgroup key={cat} label={cat}>
                      {activeSports
                        .filter((s) => s.sportCategory === cat)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                  <option value="__custom__">+ Type a new / custom sport name</option>
                </select>
                {(evForm.sportId === '__custom__' || !evForm.sportId) && (
                  <input
                    type="text"
                    required
                    placeholder="Type sport name (e.g. Archery, Tennis)"
                    value={evForm.sportName}
                    onChange={(e) => setEvForm({ ...evForm, sportName: e.target.value })}
                    className="mt-2 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Academic Year
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 2026-2027"
                  value={evForm.academicYear}
                  onChange={(e) => setEvForm({ ...evForm, academicYear: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Tournament Format
                </label>
                <select
                  value={evForm.tournamentType}
                  onChange={(e) => setEvForm({ ...evForm, tournamentType: e.target.value as any })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="knockout">Knockout Bracket (SF + Final)</option>
                  <option value="league">League Round-Robin</option>
                  <option value="heats_final">Multi-House Final / Timed Heat</option>
                  <option value="single_event">Single Head-to-Head Match</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Competition Type
                </label>
                <select
                  value={evForm.format}
                  onChange={(e) => setEvForm({ ...evForm, format: e.target.value as any })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="team">Team</option>
                  <option value="individual">Individual</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Age Group / Division
                </label>
                <input
                  type="text"
                  list="age-group-suggestions"
                  placeholder="Type age group (e.g. U-16, Senior)"
                  value={evForm.ageGroup}
                  onChange={(e) => setEvForm({ ...evForm, ageGroup: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <datalist id="age-group-suggestions">
                  <option value="U-12" />
                  <option value="U-14" />
                  <option value="U-16" />
                  <option value="U-19" />
                  <option value="Senior" />
                  <option value="Open" />
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Category
                </label>
                <input
                  type="text"
                  list="gender-category-suggestions"
                  placeholder="Type category (e.g. Boys, Girls, Mixed)"
                  value={evForm.genderCategory}
                  onChange={(e) => setEvForm({ ...evForm, genderCategory: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <datalist id="gender-category-suggestions">
                  <option value="Boys" />
                  <option value="Girls" />
                  <option value="Mixed" />
                  <option value="Open" />
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Participating Houses
              </label>
              <div className="flex flex-wrap gap-3">
                {houses.map((h) => {
                  const checked = evForm.participatingHouseIds.includes(h.id);
                  return (
                    <label key={h.id} className="inline-flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setEvForm((prev) => ({
                            ...prev,
                            participatingHouseIds: e.target.checked
                              ? [...prev.participatingHouseIds, h.id]
                              : prev.participatingHouseIds.filter((x) => x !== h.id),
                          }));
                        }}
                        className="w-4 h-4 accent-blue-700"
                      />
                      <span>{h.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={evForm.eventDate}
                  onChange={(e) => setEvForm({ ...evForm, eventDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Time
                </label>
                <input
                  type="time"
                  required
                  value={evForm.eventTime}
                  onChange={(e) => setEvForm({ ...evForm, eventTime: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Venue
                </label>
                <input
                  type="text"
                  required
                  value={evForm.venue}
                  onChange={(e) => setEvForm({ ...evForm, venue: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Assign Registered Referee (Optional)
                </label>
                <select
                  value={evForm.refereeUserId}
                  onChange={(e) => setEvForm({ ...evForm, refereeUserId: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Select Official...</option>
                  {officials.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.displayName} ({o.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Or Official Name
                </label>
                <input
                  type="text"
                  placeholder="Referee full name"
                  value={evForm.refereeName}
                  onChange={(e) => setEvForm({ ...evForm, refereeName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateEvent(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                Create Event
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REGISTRATIONS & QR CHECK-IN MODAL */}
      {regModalEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {regModalEvent.name} — Roster &amp; Check-In
                </h3>
                <p className="text-xs text-slate-500">
                  {regModalEvent.eventDate} · {regModalEvent.venue}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRegModalEvent(null)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
              <div className="flex justify-center bg-white p-3 rounded-lg border border-slate-200 w-fit mx-auto">
                <QRCodeSVG
                  value={`EVENT:${regModalEvent.id}:${regModalEvent.name}`}
                  size={104}
                />
              </div>
              <div className="md:col-span-2 space-y-2">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-blue-700" />
                  QR Event Check-In Terminal
                </div>
                <p className="text-xs text-slate-500">
                  Scan participant badge or enter Student ID to mark attendance at the venue.
                </p>
                {canManageEvents || effectiveRole === 'referee' ? (
                  <form onSubmit={handleQrCheckIn} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Student ID (e.g. STU-101)"
                      value={qrCheckInCode}
                      onChange={(e) => setQrCheckInCode(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      Check In
                    </button>
                  </form>
                ) : null}
              </div>
            </div>

            {canRegisterPlayers && (
              <div className="space-y-3">
                <form onSubmit={handleRegisterPlayer} className="flex flex-wrap gap-2">
                  <select
                    required
                    value={regPlayerId}
                    onChange={(e) => setRegPlayerId(e.target.value)}
                    className="flex-1 min-w-[200px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">Select existing athlete to register...</option>
                    {players
                      .filter((p) =>
                        effectiveRole === 'coach' && dbUser?.houseId
                          ? p.houseId === dbUser.houseId
                          : true,
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.studentId}) — {getHouse(p.houseId)?.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                  >
                    Add Existing
                  </button>
                </form>

                <form
                  onSubmit={handleQuickCreateAndRegister}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Or Type New Player Name &amp; Register Immediately
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Player full name *"
                      value={quickRegPlayer.name}
                      onChange={(e) =>
                        setQuickRegPlayer({ ...quickRegPlayer, name: e.target.value })
                      }
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      placeholder="Year / Class"
                      value={quickRegPlayer.className}
                      onChange={(e) =>
                        setQuickRegPlayer({ ...quickRegPlayer, className: e.target.value })
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <select
                      disabled={effectiveRole === 'coach' && Boolean(dbUser?.houseId)}
                      value={
                        effectiveRole === 'coach' && dbUser?.houseId
                          ? String(dbUser.houseId)
                          : quickRegPlayer.houseId || String(houses[0]?.id || '')
                      }
                      onChange={(e) =>
                        setQuickRegPlayer({ ...quickRegPlayer, houseId: e.target.value })
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {houses.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      + Create &amp; Add
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {registrations.filter((r) => r.eventId === regModalEvent.id).length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  No athletes registered for this event yet.
                </div>
              ) : (
                registrations
                  .filter((r) => r.eventId === regModalEvent.id)
                  .map((r) => {
                    const p = getPlayer(r.playerId);
                    const h = getHouse(r.houseId);
                    return (
                      <div
                        key={r.id}
                        className="px-4 py-2.5 flex items-center justify-between text-sm"
                      >
                        <div>
                          <span className="font-medium text-slate-900 dark:text-white">
                            {p?.name || `Player #${r.playerId}`}
                          </span>
                          <span className="text-xs text-slate-500 ml-2 font-mono">
                            {p?.studentId} · {h?.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`text-xs font-medium ${
                              r.checkedIn ? 'text-emerald-600' : 'text-slate-400'
                            }`}
                          >
                            {r.checkedIn ? (
                              <>
                                <CheckSquare className="w-3.5 h-3.5 inline mr-1" />
                                Checked In
                              </>
                            ) : (
                              'Registered'
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      )}

      {/* CREATE CUSTOM MATCH MODAL */}
      {showCreateMatch && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomMatch}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Create Custom Match</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Event
                </label>
                <select
                  required
                  value={createMatchForm.eventId}
                  onChange={(e) =>
                    setCreateMatchForm({ ...createMatchForm, eventId: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Round Name
                </label>
                <input
                  type="text"
                  required
                  list="round-name-suggestions"
                  value={createMatchForm.roundName}
                  onChange={(e) =>
                    setCreateMatchForm({ ...createMatchForm, roundName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <datalist id="round-name-suggestions">
                  <option value="Qualifier" />
                  <option value="League Match" />
                  <option value="Semi-Final" />
                  <option value="3rd Place" />
                  <option value="Final" />
                </datalist>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={createMatchForm.multiHouse}
                onChange={(e) =>
                  setCreateMatchForm({ ...createMatchForm, multiHouse: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700"
              />
              Multi-House Race / Heat (All participating houses compete together)
            </label>

            {!createMatchForm.multiHouse && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Home / Side A House
                    </label>
                    <select
                      required
                      value={createMatchForm.houseAId}
                      onChange={(e) =>
                        setCreateMatchForm({ ...createMatchForm, houseAId: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      {houses.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Away / Side B House
                    </label>
                    <select
                      required
                      value={createMatchForm.houseBId}
                      onChange={(e) =>
                        setCreateMatchForm({ ...createMatchForm, houseBId: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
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
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Player A (Optional)
                    </label>
                    <select
                      value={createMatchForm.playerAId}
                      onChange={(e) =>
                        setCreateMatchForm({ ...createMatchForm, playerAId: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="">Team / Auto</option>
                      {players
                        .filter((p) => !createMatchForm.houseAId || p.houseId === Number(createMatchForm.houseAId))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.studentId})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Player B (Optional)
                    </label>
                    <select
                      value={createMatchForm.playerBId}
                      onChange={(e) =>
                        setCreateMatchForm({ ...createMatchForm, playerBId: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="">Team / Auto</option>
                      {players
                        .filter((p) => !createMatchForm.houseBId || p.houseId === Number(createMatchForm.houseBId))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.studentId})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={createMatchForm.scheduledDate}
                  onChange={(e) =>
                    setCreateMatchForm({ ...createMatchForm, scheduledDate: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Time
                </label>
                <input
                  type="time"
                  required
                  value={createMatchForm.scheduledTime}
                  onChange={(e) =>
                    setCreateMatchForm({ ...createMatchForm, scheduledTime: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Venue
                </label>
                <input
                  type="text"
                  required
                  value={createMatchForm.venue}
                  onChange={(e) =>
                    setCreateMatchForm({ ...createMatchForm, venue: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Referee / Official Name
              </label>
              <input
                type="text"
                placeholder="Type referee name"
                value={createMatchForm.refereeName}
                onChange={(e) =>
                  setCreateMatchForm({ ...createMatchForm, refereeName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={createMatchForm.ignoreConflict}
                onChange={(e) =>
                  setCreateMatchForm({ ...createMatchForm, ignoreConflict: e.target.checked })
                }
              />
              Override venue conflict warning if applicable
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateMatch(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                Create Match
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESCHEDULE / REFEREE MODAL */}
      {editMatchModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMatchUpdate}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Schedule &amp; Official — Match #{editMatchModal.matchNumber}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={matchEditForm.scheduledDate}
                  onChange={(e) =>
                    setMatchEditForm({ ...matchEditForm, scheduledDate: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Time
                </label>
                <input
                  type="time"
                  required
                  value={matchEditForm.scheduledTime}
                  onChange={(e) =>
                    setMatchEditForm({ ...matchEditForm, scheduledTime: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Venue
              </label>
              <input
                type="text"
                required
                value={matchEditForm.venue}
                onChange={(e) => setMatchEditForm({ ...matchEditForm, venue: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Match Status
              </label>
              <select
                value={matchEditForm.status}
                onChange={(e) => setMatchEditForm({ ...matchEditForm, status: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="upcoming">Upcoming</option>
                <option value="live">Live</option>
                <option value="postponed">Postponed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Assign Referee Account
              </label>
              <select
                value={matchEditForm.refereeUserId}
                onChange={(e) =>
                  setMatchEditForm({ ...matchEditForm, refereeUserId: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">Unassigned / Custom Name</option>
                {officials.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.displayName} ({o.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Official Display Name
              </label>
              <input
                type="text"
                value={matchEditForm.refereeName}
                onChange={(e) =>
                  setMatchEditForm({ ...matchEditForm, refereeName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={matchEditForm.ignoreConflict}
                onChange={(e) =>
                  setMatchEditForm({ ...matchEditForm, ignoreConflict: e.target.checked })
                }
              />
              Override venue conflict warning if applicable
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditMatchModal(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                Save Match Schedule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE EVENT / MATCH CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {deleteTarget.type === 'event' ? 'Delete Event & Fixtures' : 'Delete Match'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {deleteTarget.type === 'event'
                ? `Are you sure you want to delete "${deleteTarget.item.name}"? All matches, scores, registrations, and house points from this event will be permanently removed.`
                : `Are you sure you want to delete Match #${deleteTarget.item.matchNumber} (${deleteTarget.item.roundName})? Any recorded scores and points for this match will be removed.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
