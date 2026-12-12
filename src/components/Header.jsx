import React from 'react';
import { LogIn, LogOut, Sun, Moon, Snowflake } from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function Header({
  darkMode,
  setDarkMode,
  snowEnabled = true,
  setSnowEnabled,
  activeTab,
  setActiveTab,
  user = null,
  onOpenAuth,
  onLogout,
}) {
  const navItems = [
    { id: 'chat', label: 'Chat' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'feed', label: 'Knowledge' },
    { id: 'mcp', label: 'Tools' },
  ];

  return (
    <header className="sticky top-0 z-40 h-14 bg-[var(--bg-canvas)]/90 backdrop-blur-md border-b border-[var(--border-subtle)] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--text-primary)] hover:opacity-85 transition-opacity"
        >
          <BrandLogo size={28} />
          <span>DSA Studio</span>
        </button>

        <nav className="flex items-center gap-1 bg-[var(--bg-surface)] p-1 rounded-full border border-[var(--border-subtle)]">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                activeTab === item.id
                  ? 'bg-[#80C9CB] text-[#162122] font-semibold shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {user ? (
            <div className="flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs">
              <span className="text-[var(--text-primary)] max-w-[100px] truncate font-medium">
                {user.name || user.email}
              </span>
              {user.role === 'admin' && (
                <span className="px-2 py-0.5 rounded-full bg-[#80C9CB] text-[#162122] text-[10px] font-semibold">
                  admin
                </span>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            onOpenAuth && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-1.5 rounded-full hover:bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-3.5 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] hover:opacity-90 text-xs font-semibold transition-opacity"
                >
                  Sign up
                </button>
              </div>
            )
          )}

          {setSnowEnabled && (
            <button
              type="button"
              onClick={() => setSnowEnabled(!snowEnabled)}
              aria-label={snowEnabled ? 'Disable snowfall' : 'Enable snowfall'}
              title={snowEnabled ? 'Snowfall ON' : 'Snowfall OFF'}
              className={`p-2 rounded-full transition-colors ${
                snowEnabled
                  ? 'bg-[#80C9CB] text-[#162122]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Snowflake className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title={darkMode ? 'Light mode' : 'Dark mode'}
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#80C9CB]" /> : <Moon className="w-4 h-4 text-[var(--text-primary)]" />}
          </button>
        </div>
      </div>
    </header>
  );
}
