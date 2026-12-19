import React from 'react';
import { LogIn, LogOut, Sun, Moon } from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function Header({
  darkMode,
  setDarkMode,
  activeTab,
  setActiveTab,
  user = null,
  onOpenAuth,
  onLogout,
}) {
  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'chat', label: 'Chat' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'prep', label: 'Prep' },
    { id: 'leaderboard', label: 'Ranks' },
    { id: 'feed', label: 'Knowledge' },
    { id: 'revision', label: 'Revise' },
    { id: 'plans', label: 'Plans' },
    ...(user?.role === 'admin' ? [{ id: 'admin', label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 h-14 header-glass transition-colors duration-200 relative overflow-hidden">
      {/* Delicate Mini Fairy Light Garland along top border */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 18"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 left-0 w-full h-3.5 opacity-80"
      >
        <path
          d="M0,2 Q75,11 150,2 T300,2 T450,2 T600,2 T750,2 T900,2 T1050,2 T1200,2"
          fill="none"
          stroke={darkMode ? 'rgba(188,199,200,0.22)' : 'rgba(83,93,94,0.18)'}
          strokeWidth="1"
        />
        {[
          { x: 75, y: 7, color: darkMode ? '#80C9CB' : '#7DC49D', cls: 'fairy-bulb-a' },
          { x: 225, y: 7, color: darkMode ? '#E6C77A' : '#D9B15A', cls: 'fairy-bulb-b' },
          { x: 375, y: 7, color: darkMode ? '#DF7E84' : '#DF6B74', cls: 'fairy-bulb-c' },
          { x: 525, y: 7, color: darkMode ? '#80C9CB' : '#7DC49D', cls: 'fairy-bulb-b' },
          { x: 675, y: 7, color: darkMode ? '#63B3A8' : '#DF6B74', cls: 'fairy-bulb-a' },
          { x: 825, y: 7, color: darkMode ? '#E6C77A' : '#D9B15A', cls: 'fairy-bulb-c' },
          { x: 975, y: 7, color: darkMode ? '#DF7E84' : '#7DC49D', cls: 'fairy-bulb-a' },
          { x: 1125, y: 7, color: darkMode ? '#80C9CB' : '#DF6B74', cls: 'fairy-bulb-b' },
        ].map((b) => (
          <g key={b.x} className={b.cls}>
            <circle cx={b.x} cy={b.y} r="4.2" fill={b.color} fillOpacity="0.22" />
            <circle cx={b.x} cy={b.y} r="2.1" fill={b.color} />
          </g>
        ))}
      </svg>

      <div className="w-full max-w-[1720px] mx-auto px-2.5 sm:px-5 lg:px-6 h-full flex items-center justify-between gap-2 sm:gap-3 relative z-10">
        <button
          type="button"
          onClick={() => setActiveTab(user ? 'home' : 'landing')}
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)] hover:opacity-85 transition-opacity shrink-0"
        >
          <BrandLogo size={26} />
          <span className={user ? 'hidden sm:inline' : 'inline'}>DSA Studio</span>
        </button>

        {user && (
          <nav className="flex items-center gap-0.5 sm:gap-1 glass-subtle p-0.5 sm:p-1 rounded-full overflow-x-auto max-w-[58vw] sm:max-w-none">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-2 sm:px-3.5 py-1 rounded-full text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {user ? (
            <div className="flex items-center gap-1.5 sm:gap-2 pl-2.5 sm:pl-3 pr-1 sm:pr-1.5 py-1 rounded-full glass-subtle text-[11px] sm:text-xs">
              <span className="hidden min-[400px]:inline text-[var(--text-primary)] max-w-[64px] sm:max-w-[110px] truncate font-medium">
                {user.name || user.email}
              </span>
              {user.role === 'admin' ? (
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-[var(--accent-red-soft)] dark:bg-[#80C9CB] text-[var(--accent-red-ink)] dark:text-[#162122] border border-[var(--accent-red)]/30 dark:border-transparent text-[10px] font-semibold">
                  admin
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('plans')}
                  className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-[10px] font-semibold uppercase"
                >
                  {user.effectivePlan || user.planTier || 'free'}
                </button>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            onOpenAuth && (
              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full glass-subtle hover:bg-[var(--bg-hover)] text-[11px] sm:text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 hidden sm:block" /> Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90 text-[11px] sm:text-xs font-semibold transition-opacity whitespace-nowrap"
                >
                  Sign up
                </button>
              </div>
            )
          )}

          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-1.5 sm:p-2 rounded-full glass-subtle text-[var(--text-primary)] hover:bg-[var(--bg-hover)] active:scale-95 transition-[background-color,transform] shrink-0"
            title={darkMode ? 'Light mode' : 'Dark mode'}
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#80C9CB]" /> : <Moon className="w-4 h-4 text-[var(--accent-red-ink)]" />}
          </button>
        </div>
      </div>
    </header>
  );
}
