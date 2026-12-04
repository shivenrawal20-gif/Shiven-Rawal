import React, { useState } from 'react';
import { Bell, Check, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompetition } from '../context/CompetitionContext.tsx';

export function NotificationsView() {
  const { apiFetch, effectiveRole, dbUser } = useAuth();
  const { notifications, readNotificationIds, refreshAll } = useCompetition();

  const [type, setType] = useState('announcement');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const canPublish = effectiveRole === 'super_admin' || effectiveRole === 'sports_coordinator';

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ type, title, message, targetRole: 'all' }),
      });
      setTitle('');
      setMessage('');
      setFeedback('Announcement published to all competition users.');
      await refreshAll();
    } catch (err: any) {
      setFeedback(err.message || 'Failed to publish announcement.');
    } finally {
      setBusy(false);
    }
  };

  const markAsRead = async (id: number) => {
    if (!dbUser) return;
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      await refreshAll();
    } catch {
      // silent
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Competition Notifications
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Live announcements, schedule changes, result publications, and registration updates
        </p>
      </div>

      {canPublish && (
        <form
          onSubmit={handlePublish}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Broadcast Announcement
          </h2>
          {feedback && <p className="text-xs text-blue-700 dark:text-blue-400">{feedback}</p>}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="announcement">Event Announcement</option>
              <option value="upcoming_match">Upcoming Match Alert</option>
              <option value="schedule_change">Schedule Change</option>
              <option value="final_results">Final Competition Results</option>
            </select>
            <input
              type="text"
              required
              placeholder="Announcement title..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="md:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              required
              placeholder="Enter detailed notice for students, coaches, and officials..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="flex-1 min-w-[240px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 inline mr-1.5" />
              Publish Notice
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {notifications.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">No notifications yet.</p>
          </div>
        ) : (
          notifications.map((n) => {
            const isRead = readNotificationIds.includes(n.id);
            return (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-4 ${
                  isRead ? 'opacity-70' : ''
                }`}
              >
                <div>
                  <div className="text-xs font-medium text-blue-700 dark:text-blue-400 uppercase">
                    {n.type.replace('_', ' ')} ·{' '}
                    <span className="font-mono text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white mt-0.5">
                    {n.title}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                </div>
                {dbUser && !isRead && (
                  <button
                    type="button"
                    onClick={() => markAsRead(n.id)}
                    className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5 inline mr-1" />
                    Mark Read
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
