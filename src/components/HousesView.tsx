import React, { useState } from 'react';
import { Award, Edit3, Medal, Trash2, Upload, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { getHouseTheme, HouseColorDot, HouseEmblem } from '../lib/houseStyles.tsx';
import { House } from '../types/competition.ts';

async function fileToOptimizedDataUrl(file: File): Promise<string> {
  if (file.type === 'image/svg+xml') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read SVG file.'));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 512;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function HousesView() {
  const { apiFetch, effectiveRole, dbUser } = useAuth();
  const { houses, players, leaderboard, recentLedger, getEvent, refreshAll } = useCompetition();

  const [editingHouse, setEditingHouse] = useState<House | null>(null);
  const [form, setForm] = useState({
    name: '',
    motto: '',
    captainName: '',
    viceCaptainName: '',
    coordinatorName: '',
    coordinatorEmail: '',
  });
  const [assignHouseId, setAssignHouseId] = useState<number | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [uploadingHouseId, setUploadingHouseId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const canEditHouse = (h: House) =>
    effectiveRole === 'super_admin' ||
    effectiveRole === 'sports_coordinator' ||
    (effectiveRole === 'coach' && dbUser?.houseId === h.id);

  const isSuperAdmin = effectiveRole === 'super_admin';

  const startEdit = (h: House) => {
    setEditingHouse(h);
    setForm({
      name: h.name,
      motto: h.motto || '',
      captainName: h.captainName || '',
      viceCaptainName: h.viceCaptainName || '',
      coordinatorName: h.coordinatorName || '',
      coordinatorEmail: h.coordinatorEmail || '',
    });
    setErrMsg(null);
    setStatusMsg(null);
  };

  const handleSaveHouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHouse) return;
    try {
      await apiFetch(`/api/houses/${editingHouse.id}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      setStatusMsg(`${form.name} House details saved.`);
      setEditingHouse(null);
      await refreshAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Failed to save house details.');
    }
  };

  const handleLogoUpload = async (house: House, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrMsg(null);
    setStatusMsg(null);
    setUploadingHouseId(house.id);
    try {
      const dataUrl = await fileToOptimizedDataUrl(file);
      await apiFetch(`/api/houses/${house.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ logoUrl: dataUrl }),
      });
      setStatusMsg(`Official logo uploaded for ${house.name} House.`);
      await refreshAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Failed to upload official house logo.');
    } finally {
      setUploadingHouseId(null);
    }
  };

  const handleClearLogo = async (house: House) => {
    setErrMsg(null);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/houses/${house.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ logoUrl: null }),
      });
      setStatusMsg(`Removed custom logo for ${house.name} House.`);
      await refreshAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Failed to remove logo.');
    }
  };

  const handleAssignStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignHouseId || !selectedPlayerId) return;
    try {
      await apiFetch(`/api/players/${selectedPlayerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ houseId: assignHouseId }),
      });
      setStatusMsg('Student house assignment updated.');
      setAssignHouseId(null);
      setSelectedPlayerId('');
      await refreshAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Failed to assign student.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">House Management</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Official house colours — Unity (#2563EB), Freedom (#DC2626), Equality (#16A34A), and
          Peace (#FFFFFF) — with Super Admin logo upload, leadership, rosters, and medals
        </p>
      </div>

      {statusMsg && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {houses.map((house) => {
          const theme = getHouseTheme(house);
          const standing = leaderboard?.standings.find((s) => s.houseId === house.id);
          const housePlayers = players.filter((p) => p.houseId === house.id && p.isActive);
          const achievements = recentLedger.filter(
            (l) => l.houseId === house.id && (l.medal || l.outcome === 'win' || l.outcome === '1st'),
          );

          return (
            <div
              key={house.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="h-2 w-full border-b border-slate-200 dark:border-slate-700" style={theme.topBarStyle} />

              <div className="p-6 space-y-5 flex-1">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <HouseEmblem house={house} size="lg" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <HouseColorDot house={house} />
                        <span className="truncate">
                          Rank #{standing?.rank ?? '-'} · {house.motto || 'Inter-House Division'}
                        </span>
                      </div>
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                        {house.name} House
                      </h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Coordinator: {house.coordinatorName || 'Unassigned'} · Colour {theme.hex}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {canEditHouse(house) && (
                      <button
                        type="button"
                        onClick={() => startEdit(house)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5 inline mr-1" />
                        Edit Details
                      </button>
                    )}
                    {isSuperAdmin && (
                      <div className="flex items-center gap-1.5">
                        <label className="cursor-pointer px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                          <Upload className="w-3 h-3 inline mr-1" />
                          {uploadingHouseId === house.id
                            ? 'Uploading...'
                            : house.logoUrl
                              ? 'Change Logo'
                              : 'Upload Logo'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            className="hidden"
                            disabled={uploadingHouseId === house.id}
                            onChange={(e) => handleLogoUpload(house, e)}
                          />
                        </label>
                        {house.logoUrl && (
                          <button
                            type="button"
                            onClick={() => handleClearLogo(house)}
                            title="Remove custom logo"
                            className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Metrics Strip */}
                <div className="grid grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
                  <div>
                    <div className="text-xs text-slate-500">Points</div>
                    <div className="text-xl font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                      {standing?.totalPoints ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">G / S / B Medals</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
                      {standing?.goldMedals ?? 0} / {standing?.silverMedals ?? 0} /{' '}
                      {standing?.bronzeMedals ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Sports Active</div>
                    <div className="text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {standing?.eventsParticipated ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Athletes</div>
                    <div className="text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {housePlayers.length}
                    </div>
                  </div>
                </div>

                {/* Leadership */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500">House Captain</div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {house.captainName || 'Not assigned'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Vice-Captain</div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {house.viceCaptainName || 'Not assigned'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Teacher Email</div>
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {house.coordinatorEmail || 'Not assigned'}
                    </div>
                  </div>
                </div>

                {/* Recent Achievements & Roster */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <Award className="w-3.5 h-3.5 inline mr-1" />
                      Recent Achievements ({achievements.length})
                    </span>
                    {(effectiveRole === 'super_admin' || effectiveRole === 'sports_coordinator') && (
                      <button
                        type="button"
                        onClick={() => setAssignHouseId(house.id)}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        <Users className="w-3.5 h-3.5 inline mr-1" />
                        Assign Student
                      </button>
                    )}
                  </div>

                  {achievements.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No podium finishes or match victories recorded yet.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {achievements.slice(0, 4).map((a) => {
                        const ev = getEvent(a.eventId);
                        return (
                          <li key={a.id} className="flex items-center justify-between">
                            <span className="truncate">
                              <Medal className="w-3.5 h-3.5 inline mr-1 text-amber-500" />
                              {ev?.name || `Event #${a.eventId}`} — {a.outcome.toUpperCase()}
                            </span>
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                              +{a.totalPoints} pts
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit House Modal */}
      {editingHouse && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveHouse}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Edit {editingHouse.name} House
              </h3>
              <span
                className="px-2.5 py-1 rounded-md text-xs font-mono font-semibold border"
                style={getHouseTheme(editingHouse).badgeStyle}
              >
                Locked Colour · {getHouseTheme(editingHouse).hex}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                House Name
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                House Motto
              </label>
              <input
                type="text"
                placeholder="Type house motto..."
                value={form.motto}
                onChange={(e) => setForm({ ...form, motto: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                House Captain Name
              </label>
              <input
                type="text"
                placeholder="Type captain full name..."
                value={form.captainName}
                onChange={(e) => setForm({ ...form, captainName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Vice-Captain Name
              </label>
              <input
                type="text"
                placeholder="Type vice-captain full name..."
                value={form.viceCaptainName}
                onChange={(e) => setForm({ ...form, viceCaptainName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Teacher / Coordinator Name
              </label>
              <input
                type="text"
                placeholder="Type teacher name..."
                value={form.coordinatorName}
                onChange={(e) => setForm({ ...form, coordinatorName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Coordinator Email
              </label>
              <input
                type="email"
                placeholder="teacher@school.edu"
                value={form.coordinatorEmail}
                onChange={(e) => setForm({ ...form, coordinatorEmail: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingHouse(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                Save House Details
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Student to House Modal */}
      {assignHouseId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignStudent}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Assign Registered Student to{' '}
              {houses.find((h) => h.id === assignHouseId)?.name} House
            </h3>
            {players.length === 0 ? (
              <p className="text-sm text-slate-500">
                No students registered yet. Register players in the Players tab first.
              </p>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Select Student
                </label>
                <select
                  required
                  value={selectedPlayerId}
                  onChange={(e) => setSelectedPlayerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Choose a student...</option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.studentId}) — Currently{' '}
                      {houses.find((h) => h.id === p.houseId)?.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignHouseId(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Close
              </button>
              {players.length > 0 && (
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                >
                  Assign to House
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
