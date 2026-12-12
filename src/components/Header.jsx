import React from 'react';
import { LogIn, LogOut, Sun, Moon } from 'lucide-react';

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
    { id: 'chat', label: 'Chat' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'feed', label: 'Knowledge' },
    { id: 'mcp', label: 'Tools' },
  ];

  return (
    <header className="sticky top-0 z-40 h-14 bg-[var(--bg-canvas)]/85 backdrop-blur-md border-b border-[var(--border-subtle)] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-zinc-900 dark:text-white hover:opacity-85 transition-opacity"
        >
          <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-sky-500 to-teal-400 shadow-sm shadow-sky-500/25 flex items-center justify-center">
            <span className="w-2 h-2 rounded-sm bg-white/95 rotate-45" />
          </span>
          <span>DSA Studio</span>
        </button>

        <nav className="flex items-center gap-0.5 bg-zinc-200/75 dark:bg-zinc-900/90 p-1 rounded-full border border-zinc-300/60 dark:border-zinc-800/80">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                activeTab === item.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <div className="flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs shadow-2xs">
              <span className="text-zinc-800 dark:text-zinc-200 max-w-[100px] truncate font-medium">
                {user.name || user.email}
              </span>
              {user.role === 'admin' && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-medium">
                  admin
                </span>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="p-1 rounded-full text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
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
                  className="px-3 py-1.5 rounded-full hover:bg-zinc-200/70 dark:hover:bg-zinc-900 border border-zinc-300/80 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-3.5 py-1.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black hover:opacity-90 text-xs font-semibold transition-opacity"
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
            className="p-2 rounded-full text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-900 transition-colors"
            title={darkMode ? 'Light mode' : 'Dark mode'}
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>
        </div>
      </div>
    </header>
  );
}
