import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Calendar,
  LayoutDashboard,
  LogIn,
  LogOut,
  Maximize2,
  Menu,
  Moon,
  Radio,
  Settings,
  Shield,
  Sliders,
  Sun,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CompetitionProvider, useCompetition } from './context/CompetitionContext.tsx';
import { AdminSettingsView } from './components/AdminSettingsView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { EventsFixturesView } from './components/EventsFixturesView.tsx';
import { HousesView } from './components/HousesView.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { LiveScoringView } from './components/LiveScoringView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { PlayersView } from './components/PlayersView.tsx';
import { ProjectorMode } from './components/ProjectorMode.tsx';
import { SportsScoringView } from './components/SportsScoringView.tsx';
import { UserRole } from './types/competition.ts';

function AppShell() {
  const {
    dbUser,
    effectiveRole,
    rolePreview,
    setRolePreview,
    loading: authLoading,
    authError,
    signInWithGoogle,
    signOut,
  } = useAuth();
  const { settings, notifications, readNotificationIds, loading, error, refreshAll } =
    useCompetition();

  const [activeView, setActiveView] = useState<string>('dashboard');
  const [selectedLiveMatchId, setSelectedLiveMatchId] = useState<number | null>(null);
  const [projectorOpen, setProjectorOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const unreadCount = dbUser
    ? notifications.filter((n) => !readNotificationIds.includes(n.id)).length
    : notifications.length;

  const primaryNav = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'houses', label: 'Houses', icon: Shield },
    { id: 'sports', label: 'Sports', icon: Sliders },
    { id: 'events', label: 'Fixtures', icon: Calendar },
    { id: 'live', label: 'Live Scorer', icon: Radio },
    { id: 'players', label: 'Players', icon: Users },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  const handleOpenMatchScorer = (matchId: number) => {
    setSelectedLiveMatchId(matchId);
    setActiveView('live');
  };

  if (projectorOpen) {
    return <ProjectorMode onExit={() => setProjectorOpen(false)} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 no-print">
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="xl:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('dashboard')}
              className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
            >
              <span
                className="w-9 h-9 rounded-xl bg-green-600 text-white flex items-center justify-center shadow-xs shrink-0"
                aria-hidden="true"
              >
                <Trophy className="w-5 h-5" />
              </span>
              <span>InterLeague</span>
            </button>
          </div>

          {/* Zone 2: Primary Single-Line Text Navigation */}
          <nav className="hidden xl:flex items-center gap-5 text-sm font-medium">
            {primaryNav.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-blue-700 dark:text-blue-400 border-blue-700 dark:border-blue-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            {dbUser ? (
              <button
                type="button"
                onClick={signOut}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 inline mr-1.5" />
                Sign Out ({dbUser.displayName.split(' ')[0]})
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={signInWithGoogle}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 inline mr-1.5" />
                Sign In with Google
              </button>
            )}
          </div>
        </div>

        {/* Workspace Secondary Utility Bar */}
        <div className="bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {settings?.schoolName || 'Meridian Collegiate Academy'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{settings?.competitionTitle || 'Annual Inter-House Championship'}</span>
              {dbUser && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize font-medium text-blue-700 dark:text-blue-400">
                    {dbUser.role.replace('_', ' ')}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {dbUser?.role === 'super_admin' && (
                <select
                  aria-label="Preview Role View"
                  value={rolePreview || dbUser.role}
                  onChange={(e) => {
                    const val = e.target.value as UserRole;
                    setRolePreview(val === dbUser.role ? null : val);
                  }}
                  className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="super_admin">View: Super Admin</option>
                  <option value="sports_coordinator">View: Coordinator</option>
                  <option value="coach">View: Coach</option>
                  <option value="referee">View: Referee</option>
                  <option value="viewer">View: Viewer</option>
                </select>
              )}

              <button
                type="button"
                onClick={() => setActiveView('notifications')}
                className={`px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${
                  activeView === 'notifications'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Bell className="w-3.5 h-3.5 inline mr-1" />
                Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </button>

              {(effectiveRole === 'super_admin' || effectiveRole === 'sports_coordinator') && (
                <button
                  type="button"
                  onClick={() => setActiveView('admin')}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${
                    activeView === 'admin'
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5 inline mr-1" />
                  Admin &amp; Settings
                </button>
              )}

              <button
                type="button"
                onClick={() => setProjectorOpen(true)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5 inline mr-1" />
                Projector
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Toggle Light / Dark Mode"
                aria-label="Toggle Light / Dark Mode"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 xl:hidden">
          <div className="w-72 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold text-base">Navigation</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 py-4 space-y-1 overflow-y-auto">
              {primaryNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      activeView === item.id
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-6 py-6 md:py-8">
        {!dbUser && !authLoading && (
          <div className="mb-6 px-4 py-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-3 text-sm no-print">
            <div className="text-blue-900 dark:text-blue-200">
              You are viewing in read-only mode. Sign in with Google to add players, edit house
              details, create sports/events, or score matches.
            </div>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Sign In to Manage
            </button>
          </div>
        )}

        {authError && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200">
            {authError}
          </div>
        )}

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200 flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={refreshAll}
              className="px-3 py-1 text-xs font-semibold rounded bg-red-700 text-white"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-60 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : (
          <>
            {activeView === 'dashboard' && (
              <DashboardView
                onNavigate={setActiveView}
                onOpenMatchScorer={handleOpenMatchScorer}
              />
            )}
            {activeView === 'leaderboard' && (
              <LeaderboardView onOpenProjector={() => setProjectorOpen(true)} />
            )}
            {activeView === 'houses' && <HousesView />}
            {activeView === 'sports' && (
              <SportsScoringView onOpenMatchScorer={handleOpenMatchScorer} />
            )}
            {activeView === 'events' && (
              <EventsFixturesView onOpenMatchScorer={handleOpenMatchScorer} />
            )}
            {activeView === 'live' && <LiveScoringView initialMatchId={selectedLiveMatchId} />}
            {activeView === 'players' && <PlayersView />}
            {activeView === 'analytics' && <AnalyticsView />}
            {activeView === 'notifications' && <NotificationsView />}
            {activeView === 'admin' && <AdminSettingsView />}
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CompetitionProvider>
        <AppShell />
      </CompetitionProvider>
    </AuthProvider>
  );
}
