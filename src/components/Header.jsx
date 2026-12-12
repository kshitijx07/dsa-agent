import React from 'react';
import {
  Sun,
  Moon,
  Cpu,
  Grid,
  MessageSquareText,
  Layers,
  Sparkles,
  Code2,
  ShieldCheck,
  LogIn,
  LogOut,
  User as UserIcon,
} from 'lucide-react';

export default function Header({
  darkMode,
  setDarkMode,
  activeTab,
  setActiveTab,
  stats = {},
  user = null,
  onOpenAuth,
  onLogout,
}) {
  const navItems = [
    { id: 'chat', label: 'Chat Studio', icon: MessageSquareText },
    { id: 'workspace', label: 'Solver & Code', icon: Code2 },
    { id: 'feed', label: 'Knowledge & RAG', icon: Grid },
    { id: 'graph', label: 'LangGraph 7-Node', icon: Layers },
    { id: 'mcp', label: 'MCP Tools', icon: Cpu },
  ];

  return (
    <header className="sticky top-0 z-40 bg-[#090a0f]/90 backdrop-blur-xl border-b border-zinc-800/80 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => setActiveTab('chat')}>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center font-bold shadow-lg shadow-blue-500/20">
              <Sparkles className="w-4.5 h-4.5 fill-current text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-extrabold text-base tracking-tight leading-none text-white font-sans">
                  DSA <span className="text-blue-500">Intelligence Platform</span>
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  v3.0 pgvector
                </span>
              </div>
              <p className="text-[10px] font-mono text-zinc-400 mt-0.5">
                {stats.backend || 'pgvector'} Hybrid RAG • {stats.totalRecordCount || 0} Chunks • Sandbox: {stats.sandboxMode || 'disabled'}
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-900/80'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-mono text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" /> Guardrails
            </span>

            {user ? (
              <div className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl bg-zinc-900 border border-zinc-800">
                <UserIcon className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-xs font-semibold text-zinc-200 max-w-[90px] truncate">
                  {user.name || user.email}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                    user.role === 'admin'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                  }`}
                >
                  {user.role}
                </span>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Sign Out"
                    className="p-1 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-zinc-800 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-xs font-semibold text-blue-300 flex items-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign In
                </button>
              )
            )}

            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-all border border-zinc-800"
              title="Toggle Theme"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-400" />}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
