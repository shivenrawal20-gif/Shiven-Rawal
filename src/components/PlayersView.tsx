import React, { useMemo, useState } from 'react';
import { Award, Edit3, Medal, Plus, Printer, Search, Trash2, User } from 'lucide-react';
import jsPDF from 'jspdf';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { HouseColorDot, HouseEmblem } from '../lib/houseStyles.tsx';
import { LedgerEntry, Match, Player } from '../types/competition.ts';

export function PlayersView() {
  const { apiFetch, effectiveRole, dbUser } = useAuth();
  const { houses, players, settings, getHouse, getEvent, getSport, refreshAll } = useCompetition();

  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState('');
  const [ageFilter, setAgeFilter] = useState('');

  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [showModal, setShowModal] = useState(false);

  // Quick inline add bar state so user can type details immediately
  const [quickName, setQuickName] = useState('');
  const [quickStudentId, setQuickStudentId] = useState('');
  const [quickHouseId, setQuickHouseId] = useState('');
  const [quickYearClass, setQuickYearClass] = useState('');
  const [quickSection, setQuickSection] = useState('');
  const [quickAgeGroup, setQuickAgeGroup] = useState('');
  const [quickGender, setQuickGender] = useState('');

  const [form, setForm] = useState({
    studentId: '',
    name: '',
    houseId: '',
    className: '',
    section: '',
    gender: '',
    ageGroup: '',
  });

  const [selectedProfile, setSelectedProfile] = useState<{
    player: Player;
    registrations: any[];
    ledger: LedgerEntry[];
    matchHistory: Match[];
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Player | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canRegister =
    effectiveRole === 'super_admin' ||
    effectiveRole === 'sports_coordinator' ||
    effectiveRole === 'coach';

  const defaultHouseId =
    effectiveRole === 'coach' && dbUser?.houseId
      ? String(dbUser.houseId)
      : quickHouseId || String(houses[0]?.id || '');

  const filteredPlayers = useMemo(() => {
    return players.filter((p) => {
      if (houseFilter && p.houseId !== Number(houseFilter)) return false;
      if (ageFilter && !p.ageGroup.toLowerCase().includes(ageFilter.toLowerCase())) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !p.name.toLowerCase().includes(q) &&
          !p.studentId.toLowerCase().includes(q) &&
          !p.className.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [players, houseFilter, ageFilter, search]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim() || !defaultHouseId) return;
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/players', {
        method: 'POST',
        body: JSON.stringify({
          name: quickName.trim(),
          studentId: quickStudentId.trim() || undefined,
          houseId: Number(defaultHouseId),
          className: quickYearClass.trim() || '2026',
          section: quickSection.trim() || 'A',
          ageGroup: quickAgeGroup.trim() || 'Open',
          gender: quickGender.trim() || 'Mixed',
        }),
      });
      setMsg(`Added player "${quickName.trim()}".`);
      setQuickName('');
      setQuickStudentId('');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to add player.');
    }
  };

  const openEditModal = (p: Player) => {
    setEditingPlayer(p);
    setForm({
      studentId: p.studentId,
      name: p.name,
      houseId: String(p.houseId),
      className: p.className,
      section: p.section,
      gender: p.gender,
      ageGroup: p.ageGroup,
    });
    setErr(null);
    setShowModal(true);
  };

  const openAddModal = () => {
    setEditingPlayer(null);
    setForm({
      studentId: '',
      name: '',
      houseId: defaultHouseId,
      className: '',
      section: '',
      gender: '',
      ageGroup: '',
    });
    setErr(null);
    setShowModal(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      if (editingPlayer) {
        await apiFetch(`/api/players/${editingPlayer.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            studentId: form.studentId.trim() || editingPlayer.studentId,
            name: form.name.trim(),
            houseId: Number(form.houseId),
            className: form.className.trim() || 'General',
            section: form.section.trim() || 'A',
            gender: form.gender.trim() || 'Mixed',
            ageGroup: form.ageGroup.trim() || 'Open',
          }),
        });
        setMsg(`Updated player "${form.name.trim()}".`);
      } else {
        await apiFetch('/api/players', {
          method: 'POST',
          body: JSON.stringify({
            studentId: form.studentId.trim() || undefined,
            name: form.name.trim(),
            houseId: Number(form.houseId),
            className: form.className.trim() || 'General',
            section: form.section.trim() || 'A',
            gender: form.gender.trim() || 'Mixed',
            ageGroup: form.ageGroup.trim() || 'Open',
          }),
        });
        setMsg(`Registered player "${form.name.trim()}".`);
      }
      setShowModal(false);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to save player.');
    }
  };

  const openProfile = async (player: Player) => {
    try {
      const detail = await apiFetch<any>(`/api/players/${player.id}`);
      setSelectedProfile(detail);
    } catch (error: any) {
      setErr(error.message || 'Failed to load player profile.');
    }
  };

  const handleDeletePlayer = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/players/${deleteTarget.id}`, { method: 'DELETE' });
      setMsg(`Deleted player "${deleteTarget.name}" (${deleteTarget.studentId}).`);
      setDeleteTarget(null);
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to delete player.');
    } finally {
      setDeleting(false);
    }
  };

  const downloadCertificate = (player: Player, achievementText: string) => {
    const doc = new jsPDF({ orientation: 'landscape' });
    const h = getHouse(player.houseId);
    doc.setDrawColor(30, 58, 138);
    doc.setLineWidth(3);
    doc.rect(12, 12, 273, 186);
    doc.setLineWidth(0.8);
    doc.rect(16, 16, 265, 178);

    doc.setFontSize(14);
    doc.setTextColor(30, 58, 138);
    doc.text((settings?.schoolName || 'Meridian Collegiate Academy').toUpperCase(), 148.5, 42, {
      align: 'center',
    });

    doc.setFontSize(28);
    doc.setTextColor(15, 23, 42);
    doc.text('CERTIFICATE OF ATHLETIC ACHIEVEMENT', 148.5, 65, { align: 'center' });

    doc.setFontSize(13);
    doc.setTextColor(71, 85, 105);
    doc.text('This certificate is proudly presented to', 148.5, 88, { align: 'center' });

    doc.setFontSize(24);
    doc.setTextColor(29, 78, 216);
    doc.text(player.name, 148.5, 106, { align: 'center' });

    doc.setFontSize(12);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Student ID: ${player.studentId}  ·  ${player.className}-${player.section}  ·  ${h?.name || ''} House`,
      148.5,
      120,
      { align: 'center' },
    );

    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(achievementText, 148.5, 140, { align: 'center' });

    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${settings?.competitionTitle || 'Annual Inter-House Championship'} · ${settings?.activeAcademicYear || '2026-2027'}`,
      148.5,
      166,
      { align: 'center' },
    );

    doc.save(`${player.name.replace(/\s+/g, '_')}_Certificate.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Student Athletes &amp; Profiles
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Type player names, class/year, division, and assign them directly to a house
          </p>
        </div>

        {canRegister && (
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 inline mr-1" />
            Detailed Registration Form
          </button>
        )}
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

      {/* Fast Type-In Player Entry Bar */}
      {canRegister && (
        <form
          onSubmit={handleQuickAdd}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
        >
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Quick Add Player (Type all details directly)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2.5">
            <input
              type="text"
              required
              placeholder="Player Name *"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              className="lg:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Student ID (optional)"
              value={quickStudentId}
              onChange={(e) => setQuickStudentId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            />
            <select
              required
              disabled={effectiveRole === 'coach' && Boolean(dbUser?.houseId)}
              value={defaultHouseId}
              onChange={(e) => setQuickHouseId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Year / Grade (e.g. 2026 / Yr 10)"
              value={quickYearClass}
              onChange={(e) => setQuickYearClass(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Section / Div"
              value={quickSection}
              onChange={(e) => setQuickSection(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Age Group / Cat"
              value={quickAgeGroup}
              onChange={(e) => setQuickAgeGroup(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Add Player
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Gender / Category:</span>
            <input
              type="text"
              placeholder="Type e.g. Boys, Girls, Mixed"
              value={quickGender}
              onChange={(e) => setQuickGender(e.target.value)}
              className="w-48 px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by name, ID, or class/year..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>
        <select
          value={houseFilter}
          onChange={(e) => setHouseFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
        >
          <option value="">All Houses</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name} House
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="Filter by Age Group / Year..."
          value={ageFilter}
          onChange={(e) => setAgeFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
      </div>

      {/* Players Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredPlayers.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <User className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              No Registered Players Yet
            </h3>
            <p className="text-sm text-slate-500">
              Type a player&apos;s name, year/class, and house above to register your first athlete.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300 text-left">
                <tr>
                  <th className="px-5 py-3">Student ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">House</th>
                  <th className="px-5 py-3">Year / Class &amp; Section</th>
                  <th className="px-5 py-3">Age Group / Category</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredPlayers.map((p) => {
                  const h = getHouse(p.houseId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">{p.studentId}</td>
                      <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">
                        {p.name}
                      </td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                          <HouseColorDot house={h} />
                          {h?.name || '-'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                        {p.className} - {p.section}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {p.ageGroup} · {p.gender}
                      </td>
                      <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                        {canRegister && (
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3 h-3 inline mr-1" />
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openProfile(p)}
                          className="px-3 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Profile
                        </button>
                        {(effectiveRole === 'super_admin' ||
                          effectiveRole === 'sports_coordinator') && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                            title="Delete Player"
                          >
                            <Trash2 className="w-3 h-3 inline mr-1" />
                            Delete
                          </button>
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

      {/* ADD / EDIT PLAYER MODAL (FREE TYPE-IN FIELDS) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {editingPlayer ? `Edit Player: ${editingPlayer.name}` : 'Register Student Athlete'}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Student ID (optional)
                </label>
                <input
                  type="text"
                  placeholder="Auto-generated if blank"
                  value={form.studentId}
                  onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  House
                </label>
                <select
                  required
                  disabled={effectiveRole === 'coach' && Boolean(dbUser?.houseId)}
                  value={form.houseId}
                  onChange={(e) => setForm({ ...form, houseId: e.target.value })}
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

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Player Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="Type player full name..."
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Year / Grade / Class
                </label>
                <input
                  type="text"
                  placeholder="e.g. Grade 10, Year 2026"
                  value={form.className}
                  onChange={(e) => setForm({ ...form, className: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Section
                </label>
                <input
                  type="text"
                  placeholder="e.g. A, B, Science"
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Gender / Division
                </label>
                <input
                  type="text"
                  placeholder="e.g. Boys, Girls, Mixed"
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Age Group
                </label>
                <input
                  type="text"
                  placeholder="e.g. U-16, U-19, Open"
                  value={form.ageGroup}
                  onChange={(e) => setForm({ ...form, ageGroup: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                {editingPlayer ? 'Save Changes' : 'Register Student'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PLAYER PROFILE MODAL */}
      {selectedProfile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <HouseEmblem house={getHouse(selectedProfile.player.houseId)} size="md" />
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {selectedProfile.player.studentId} ·{' '}
                    {getHouse(selectedProfile.player.houseId)?.name} House
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                    {selectedProfile.player.name}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {selectedProfile.player.className} - {selectedProfile.player.section} ·{' '}
                    {selectedProfile.player.ageGroup} · {selectedProfile.player.gender}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-center">
              <div>
                <div className="text-xs text-slate-500">Events Entered</div>
                <div className="text-xl font-mono font-bold tabular-nums">
                  {selectedProfile.registrations.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Medals Won</div>
                <div className="text-xl font-mono font-bold tabular-nums">
                  {selectedProfile.ledger.filter((l) => l.medal).length}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">House Points Earned</div>
                <div className="text-xl font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                  {selectedProfile.ledger.reduce((acc, l) => acc + l.totalPoints, 0)}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                <Award className="w-4 h-4 inline mr-1.5 text-blue-700" />
                Achievements &amp; Official Points
              </h4>
              {selectedProfile.ledger.length === 0 ? (
                <p className="text-xs text-slate-500">No official competition points recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {selectedProfile.ledger.map((l) => {
                    const ev = getEvent(l.eventId);
                    const sp = getSport(l.sportId);
                    return (
                      <div
                        key={l.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div>
                          <div className="font-medium text-slate-900 dark:text-white">
                            <Medal className="w-3.5 h-3.5 inline mr-1 text-amber-500" />
                            {ev?.name || sp?.name} — {l.outcome.toUpperCase()}
                            {l.medal ? ` (${l.medal})` : ''}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            +{l.totalPoints} house points
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            downloadCertificate(
                              selectedProfile.player,
                              `For achieving ${l.outcome.toUpperCase()} in ${ev?.name || sp?.name || 'Inter-House Athletics'}`,
                            )
                          }
                          className="px-3 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Printer className="w-3.5 h-3.5 inline mr-1" />
                          Certificate
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DELETE PLAYER CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Delete Player Profile
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Are you sure you want to permanently delete{' '}
              <strong>{deleteTarget.name}</strong> ({deleteTarget.studentId}) and remove their event
              registrations?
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
                onClick={handleDeletePlayer}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                {deleting ? 'Deleting...' : 'Delete Player'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
