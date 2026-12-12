import React from 'react';
import { Sparkles, LogIn, LogOut, Sun, Moon } from 'lucide-react';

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
    <header className="sticky top-0 z-40 h-14 bg-[#131314]/90 backdrop-blur-md border-b border-zinc-800/60 text-zinc-100">
      <div className="max-w-7xl mx-auto px-4 h-full flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white hover:opacity-90"
        >
          <Sparkles className="w-4 h-4 text-blue-400" />
          <span>DSA Assistant</span>
        </button>

        <nav className="flex items-center gap-1 bg-zinc-900/80 p-1 rounded-full border border-zinc-800/80">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-colors ${
                activeTab === item.id
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <div className="flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs">
              <span className="text-zinc-200 max-w-[100px] truncate">{user.name || user.email}</span>
              {user.role === 'admin' && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px]">
                  admin
                </span>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800"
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
                  className="px-3 py-1.5 rounded-full hover:bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-3 py-1.5 rounded-full bg-white text-black hover:bg-zinc-200 text-xs font-semibold transition-colors"
                >
                  Sign up
                </button>
              </div>
            )
          )}

          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
            title="Toggle theme"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
