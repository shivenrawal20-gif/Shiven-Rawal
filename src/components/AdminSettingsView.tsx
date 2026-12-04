import React, { useEffect, useState } from 'react';
import { AlertTriangle, Archive, Download, Shield, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';
import { AppUser, AuditLogItem, UserRole } from '../types/competition.ts';

export function AdminSettingsView() {
  const { apiFetch, effectiveRole } = useAuth();
  const {
    settings,
    academicYears,
    houses,
    events,
    matches,
    players,
    recentLedger,
    refreshAll,
  } = useCompetition();

  const [tab, setTab] = useState<'users' | 'branding' | 'years' | 'audit' | 'backup'>('users');
  const [usersList, setUsersList] = useState<AppUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [schoolName, setSchoolName] = useState(settings?.schoolName || '');
  const [competitionTitle, setCompetitionTitle] = useState(settings?.competitionTitle || '');
  const [newYearLabel, setNewYearLabel] = useState('');

  const [purgeTarget, setPurgeTarget] = useState<{
    scope:
      | 'matches_and_scores'
      | 'events_and_matches'
      | 'players'
      | 'academic_year'
      | 'all_competition_data';
    title: string;
    description: string;
  } | null>(null);
  const [purgeYear, setPurgeYear] = useState('');
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purging, setPurging] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setSchoolName(settings.schoolName);
      setCompetitionTitle(settings.competitionTitle);
    }
  }, [settings]);

  const loadAdminData = async () => {
    if (effectiveRole !== 'super_admin' && effectiveRole !== 'sports_coordinator') return;
    try {
      const [u, a] = await Promise.all([
        apiFetch<AppUser[]>('/api/users'),
        apiFetch<AuditLogItem[]>('/api/audit-logs'),
      ]);
      setUsersList(u);
      setAuditLogs(a);
    } catch {
      // handled
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [effectiveRole]);

  const handleRoleChange = async (userId: number, role: UserRole, houseId: number | null) => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role, houseId }),
      });
      setMsg('User role updated.');
      await loadAdminData();
    } catch (error: any) {
      setErr(error.message || 'Failed to update role.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ schoolName, competitionTitle }),
      });
      setMsg('School branding settings saved.');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to save settings.');
    }
  };

  const handleAddYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newYearLabel.trim()) return;
    setErr(null);
    try {
      await apiFetch('/api/academic-years', {
        method: 'POST',
        body: JSON.stringify({ yearLabel: newYearLabel.trim(), setAsActive: true }),
      });
      setNewYearLabel('');
      setMsg('New academic year created and activated.');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Failed to create academic year.');
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const data = await apiFetch('/api/admin/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `interleague_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg('Backup exported successfully.');
    } catch (error: any) {
      setErr(error.message || 'Failed to export backup.');
    }
  };

  const handleRestoreUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await apiFetch('/api/admin/restore', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      setMsg('Configuration backup restored.');
      await refreshAll();
    } catch (error: any) {
      setErr(error.message || 'Invalid backup file.');
    }
  };

  const handlePurgeData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purgeTarget) return;
    setErr(null);
    setMsg(null);
    setPurging(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/admin/delete-data', {
        method: 'POST',
        body: JSON.stringify({
          scope: purgeTarget.scope,
          confirmText: purgeConfirmText.trim(),
          academicYear: purgeTarget.scope === 'academic_year' ? purgeYear : undefined,
        }),
      });
      setMsg(res.message || 'Selected data deleted successfully.');
      setPurgeTarget(null);
      setPurgeConfirmText('');
      await refreshAll();
      await loadAdminData();
    } catch (error: any) {
      setErr(error.message || 'Failed to delete selected data.');
    } finally {
      setPurging(false);
    }
  };

  if (effectiveRole !== 'super_admin' && effectiveRole !== 'sports_coordinator') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <Shield className="w-10 h-10 text-slate-300 mx-auto mb-2" />
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Administrator Access Required
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          Only Super Admins and Sports Coordinators can access system settings and audit logs.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Administration &amp; Governance
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Role-based access control, school branding, academic year archives, and backups
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {[
            { id: 'users', label: 'Users & Roles' },
            { id: 'branding', label: 'School Branding' },
            { id: 'years', label: 'Academic Years' },
            { id: 'audit', label: 'Audit Logs' },
            { id: 'backup', label: 'Backup & Data Deletion' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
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

      {tab === 'users' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-left">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Assigned House (for Coaches)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                      {u.displayName}
                    </td>
                    <td className="px-5 py-3 text-slate-500">{u.email}</td>
                    <td className="px-5 py-3">
                      <select
                        disabled={effectiveRole !== 'super_admin'}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole, u.houseId)}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="super_admin">Super Admin</option>
                        <option value="sports_coordinator">Sports Coordinator</option>
                        <option value="coach">Coach / House Teacher</option>
                        <option value="referee">Referee / Official</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </td>
                    <td className="px-5 py-3">
                      <select
                        disabled={effectiveRole !== 'super_admin'}
                        value={u.houseId || ''}
                        onChange={(e) =>
                          handleRoleChange(
                            u.id,
                            u.role,
                            e.target.value ? Number(e.target.value) : null,
                          )
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="">None</option>
                        {houses.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'branding' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              School / Institution Name
            </label>
            <input
              type="text"
              required
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Competition Title
            </label>
            <input
              type="text"
              required
              value={competitionTitle}
              onChange={(e) => setCompetitionTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          {effectiveRole === 'super_admin' && (
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
            >
              Save School Branding
            </button>
          )}
        </form>
      )}

      {tab === 'years' && (
        <div className="space-y-4">
          {effectiveRole === 'super_admin' && (
            <form
              onSubmit={handleAddYear}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap gap-3 items-center"
            >
              <input
                type="text"
                placeholder="e.g. 2027-2028"
                value={newYearLabel}
                onChange={(e) => setNewYearLabel(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                Create &amp; Activate Academic Year
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {academicYears.map((y) => (
              <div key={y.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white">
                    {y.yearLabel}
                  </div>
                  <div className="text-xs text-slate-500">
                    {y.isActive ? 'Currently Active' : y.isArchived ? 'Archived' : 'Inactive'}
                  </div>
                </div>
                {effectiveRole === 'super_admin' && (
                  <div className="flex gap-2">
                    {!y.isActive && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/academic-years/${y.id}/activate`, { method: 'POST' });
                          await refreshAll();
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        Set Active
                      </button>
                    )}
                    {!y.isArchived && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/academic-years/${y.id}/archive`, { method: 'POST' });
                          await refreshAll();
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300"
                      >
                        <Archive className="w-3.5 h-3.5 inline mr-1" />
                        Snapshot &amp; Archive
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-left">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 text-xs font-mono text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {log.actorEmail} ({log.actorRole})
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold">{log.action}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {log.entityType} #{log.entityId || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backup' && effectiveRole === 'super_admin' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-2xl">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Competition Backup &amp; Restore
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Download a full JSON archive of houses, sports, scoring rules, events, matches,
                players, and points ledger, or restore house/school settings from a backup file.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                <Download className="w-3.5 h-3.5 inline mr-1.5" />
                Download Full Backup (.json)
              </button>
              <label className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5 inline mr-1.5" />
                Restore Settings from Backup
                <input type="file" accept=".json" onChange={handleRestoreUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-red-900 dark:text-red-300">
                  Delete Competition Data
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Selectively clear test data, reset match scores, remove players, or wipe a
                  specific academic year. Download a backup first if you may need to recover records
                  later.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    Reset Match Scores &amp; Leaderboard
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    {matches.length} matches · {recentLedger.length} points entries
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Deletes all matches, live match logs, score corrections, and awarded house points.
                  Keeps events, players, houses, and sports intact.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPurgeConfirmText('');
                    setPurgeTarget({
                      scope: 'matches_and_scores',
                      title: 'Reset Match Scores & Leaderboard',
                      description:
                        'This will permanently delete all matches, timelines, score corrections, notifications, and awarded house points.',
                    });
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                  Delete Matches &amp; Scores
                </button>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    Delete All Events, Matches &amp; Scores
                  </div>
                  <span className="text-xs font-mono text-slate-500">{events.length} events</span>
                </div>
                <p className="text-xs text-slate-500">
                  Deletes all events, event registrations, matches, and points ledger entries while
                  keeping player profiles, houses, and sports.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPurgeConfirmText('');
                    setPurgeTarget({
                      scope: 'events_and_matches',
                      title: 'Delete All Events, Matches & Scores',
                      description:
                        'This will permanently delete every scheduled event, registration, match fixture, and points entry.',
                    });
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                  Delete Events &amp; Matches
                </button>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    Delete All Student Players
                  </div>
                  <span className="text-xs font-mono text-slate-500">{players.length} players</span>
                </div>
                <p className="text-xs text-slate-500">
                  Deletes all registered student athlete profiles and event registrations across all
                  houses.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPurgeConfirmText('');
                    setPurgeTarget({
                      scope: 'players',
                      title: 'Delete All Student Players',
                      description:
                        'This will permanently remove all student athlete profiles and event registrations.',
                    });
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                  Delete All Players
                </button>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  Delete Specific Academic Year Data
                </div>
                <p className="text-xs text-slate-500">
                  Removes events, matches, registrations, and leaderboard points for a single
                  academic year only.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={purgeYear || academicYears[0]?.yearLabel || ''}
                    onChange={(e) => setPurgeYear(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.yearLabel}>
                        {y.yearLabel}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={academicYears.length === 0}
                    onClick={() => {
                      const targetY = purgeYear || academicYears[0]?.yearLabel || '';
                      setPurgeYear(targetY);
                      setPurgeConfirmText('');
                      setPurgeTarget({
                        scope: 'academic_year',
                        title: `Delete Academic Year ${targetY} Data`,
                        description: `This will permanently delete all events, matches, registrations, and points recorded for academic year ${targetY}.`,
                      });
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                    Delete Year Data
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/60 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-bold text-sm text-red-900 dark:text-red-300">
                  Full Competition Reset (Clean Slate)
                </div>
                <div className="text-xs text-red-800/80 dark:text-red-300/80 mt-0.5">
                  Deletes all events, matches, registrations, players, notifications, and points.
                  Preserves the 4 official Houses, Sports Directory, Scoring Rules, and User
                  accounts.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPurgeConfirmText('');
                  setPurgeTarget({
                    scope: 'all_competition_data',
                    title: 'Full Competition Reset',
                    description:
                      'This will permanently delete all events, matches, registrations, players, notifications, and awarded house points. Houses, Sports Directory, Scoring Rules, and Users remain untouched.',
                  });
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 inline mr-1.5" />
                Delete All Competition Data
              </button>
            </div>
          </div>
        </div>
      )}

      {purgeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handlePurgeData}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5 text-red-600">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {purgeTarget.title}
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{purgeTarget.description}</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Type <span className="font-mono text-red-600">DELETE</span> to confirm
              </label>
              <input
                type="text"
                required
                placeholder="DELETE"
                value={purgeConfirmText}
                onChange={(e) => setPurgeConfirmText(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={purging}
                onClick={() => setPurgeTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={purging || purgeConfirmText.trim().toUpperCase() !== 'DELETE'}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
              >
                {purging ? 'Deleting...' : 'Permanently Delete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
