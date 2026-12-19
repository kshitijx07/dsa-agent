import React, { useState, useEffect, lazy, Suspense } from 'react';
import Header from './components/Header';
import ErrorBoundary from './components/ErrorBoundary';
import SnowfallOverlay from './components/SnowfallOverlay';
import AmbientBackground from './components/AmbientBackground';
import { authFetch, getStoredUser, getStoredToken, clearAuthSession, logoutRequest } from './utils/apiClient';
import { X } from 'lucide-react';

// Each page is a separate download, fetched the first time it is shown (keeps the first load small).
const GeminiChatView = lazy(() => import('./components/GeminiChatView'));
const ProblemSolverWorkspace = lazy(() => import('./components/ProblemSolverWorkspace'));
const KnowledgeExplorer = lazy(() => import('./components/KnowledgeExplorer'));
const RevisionPack = lazy(() => import('./components/RevisionPack'));
const DashboardHome = lazy(() => import('./components/DashboardHome'));
const CompanyPrepHub = lazy(() => import('./components/CompanyPrepHub'));
const LeaderboardPage = lazy(() => import('./components/LeaderboardPage'));
const PricingPlansPage = lazy(() => import('./components/PricingPlansPage'));
const AdminConsolePage = lazy(() => import('./components/AdminConsolePage'));
const UpgradeModal = lazy(() => import('./components/UpgradeModal'));
const AuthPage = lazy(() => import('./components/AuthPage'));
const LandingPage = lazy(() => import('./components/LandingPage'));

function PageLoading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[60vh] items-center justify-center text-sm opacity-70">
      Loading…
    </div>
  );
}

const SAMPLE_DSA_CARDS = [
  {
    id: '1',
    title: 'Binary Search Tree (BST) Operations',
    category: 'Trees & Graphs',
    description: 'Node-based binary tree where left subtree keys are smaller and right subtree keys are larger.',
    timeComplexity: 'O(log N) avg / O(N) worst',
    spaceComplexity: 'O(N) memory',
    chunkCount: 38,
    code: `function insert(root, val) {\n  if (!root) return new TreeNode(val);\n  if (val < root.val) root.left = insert(root.left, val);\n  else root.right = insert(root.right, val);\n  return root;\n}`,
  },
  {
    id: '2',
    title: 'QuickSort & Divide-and-Conquer',
    category: 'Sorting Algorithms',
    description: 'Efficient in-place sorting algorithm partitioning around a pivot element.',
    timeComplexity: 'O(N log N) avg / O(N²)',
    spaceComplexity: 'O(log N) stack',
    chunkCount: 29,
    code: `function partition(arr, low, high) {\n  let pivot = arr[high], i = low - 1;\n  for (let j = low; j < high; j++) {\n    if (arr[j] < pivot) { i++; [arr[i], arr[j]] = [arr[j], arr[i]]; }\n  }\n  [arr[i + 1], arr[high]] = [arr[high], arr[i + 1]];\n  return i + 1;\n}`,
  },
  {
    id: '3',
    title: 'Breadth-First Search (BFS)',
    category: 'Graph Theory',
    description: 'Layer-by-layer graph traversal using a queue for unweighted shortest paths.',
    timeComplexity: 'O(V + E)',
    spaceComplexity: 'O(V) queue',
    chunkCount: 42,
    code: `function bfs(graph, start) {\n  const visited = new Set([start]), q = [start];\n  while (q.length) {\n    const u = q.shift();\n    for (const v of graph[u] || []) if (!visited.has(v)) { visited.add(v); q.push(v); }\n  }\n}`,
  },
  {
    id: '4',
    title: '0/1 Knapsack Dynamic Programming',
    category: 'Dynamic Programming',
    description: 'Maximizes subset value under weight capacity constraint W using optimal substructure.',
    timeComplexity: 'O(N × W)',
    spaceComplexity: 'O(W) 1D DP',
    chunkCount: 35,
    code: `def knapsack(weights, values, W):\n    dp = [0] * (W + 1)\n    for wt, val in zip(weights, values):\n        for w in range(W, wt - 1, -1):\n            dp[w] = max(dp[w], dp[w - wt] + val)\n    return dp[W]`,
  },
];

const PATH_TO_TAB = {
  '/': 'home',
  '/home': 'home',
  '/dashboard': 'home',
  '/chat': 'chat',
  '/workspace': 'workspace',
  '/prep': 'prep',
  '/companies': 'prep',
  '/leaderboard': 'leaderboard',
  '/ranks': 'leaderboard',
  '/knowledge': 'feed',
  '/revision': 'revision',
  '/plans': 'plans',
  '/pricing': 'plans',
  '/admin': 'admin',
  '/login': 'login',
  '/signup': 'signup',
};

const TAB_TO_PATH = {
  landing: '/',
  home: '/',
  chat: '/chat',
  workspace: '/workspace',
  prep: '/prep',
  leaderboard: '/leaderboard',
  feed: '/knowledge',
  revision: '/revision',
  plans: '/plans',
  admin: '/admin',
  login: '/login',
  signup: '/signup',
};

const AUTHED_TABS = ['home', 'chat', 'workspace', 'prep', 'leaderboard', 'feed', 'revision', 'plans', 'admin'];

function resolveTabFromPath(pathname, isAuthenticated = false) {
  const path = String(pathname || '/').toLowerCase();
  if (!isAuthenticated && path === '/') return 'landing';
  if (isAuthenticated && (path === '/login' || path === '/signup')) return 'home';
  return PATH_TO_TAB[path] || (isAuthenticated ? 'home' : 'landing');
}

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('dsa_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });
  const [user, setUser] = useState(() => getStoredUser());
  const [authNotice, setAuthNotice] = useState(() => {
    if (typeof window === 'undefined') return '';
    const hasSession = Boolean(getStoredUser() && getStoredToken());
    const resolved = resolveTabFromPath(window.location.pathname, hasSession);
    return !hasSession && !['landing', 'login', 'signup'].includes(resolved)
      ? 'Sign in or create an account to access DSA Studio.'
      : '';
  });
  const [returnTab, setReturnTab] = useState(() => {
    if (typeof window === 'undefined') return 'home';
    const reqTab = resolveTabFromPath(window.location.pathname, true);
    return AUTHED_TABS.includes(reqTab) ? reqTab : 'home';
  });
  const [activeTab, setActiveTabState] = useState(() => {
    if (typeof window === 'undefined') return 'landing';
    const hasSession = Boolean(getStoredUser() && getStoredToken());
    const resolved = resolveTabFromPath(window.location.pathname, hasSession);
    if (!hasSession && !['landing', 'login', 'signup'].includes(resolved)) {
      return 'login';
    }
    return resolved;
  });
  const [selectedCard, setSelectedCard] = useState(null);
  const [chatSeedPrompt, setChatSeedPrompt] = useState('');
  const [workspaceSeedCode, setWorkspaceSeedCode] = useState('');
  const [workspaceSeedProblemKey, setWorkspaceSeedProblemKey] = useState('');
  const [selectedCompanySlug, setSelectedCompanySlug] = useState('google');
  const [upgradeModalInfo, setUpgradeModalInfo] = useState(null);

  const refreshSession = async () => {
    if (!getStoredToken()) return;
    try {
      const r = await authFetch('/api/v1/auth/me');
      if (r.ok) {
        const data = await r.json();
        if (data?.user) {
          setUser(data.user);
          try { localStorage.setItem('dsa_platform_user', JSON.stringify(data.user)); } catch {}
        }
      }
    } catch {
      // ignore transient errors
    }
  };

  const navigateTo = (nextTab) => {
    const authed = Boolean(user || getStoredUser());
    let finalTab = nextTab;
    if (!authed && !['landing', 'login', 'signup'].includes(nextTab)) {
      if (AUTHED_TABS.includes(nextTab)) {
        setReturnTab(nextTab);
      }
      setAuthNotice('Sign in or create an account to access DSA Studio.');
      finalTab = 'login';
    } else if (nextTab === 'landing' && authed) {
      finalTab = 'home';
    } else if (nextTab === 'admin' && user?.role !== 'admin') {
      finalTab = 'home';
    } else if (nextTab !== 'login' && nextTab !== 'signup') {
      setAuthNotice('');
    }
    setActiveTabState(finalTab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_TO_PATH[finalTab] || '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab: finalTab }, '', targetPath);
      }
    }
  };

  const openAuth = (mode = 'login', noticeMsg = '') => {
    if (activeTab !== 'login' && activeTab !== 'signup' && activeTab !== 'landing') {
      setReturnTab(activeTab);
    }
    setAuthNotice(noticeMsg);
    navigateTo(mode === 'signup' ? 'signup' : 'login');
  };

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => {
      const hasSession = Boolean(getStoredUser() && getStoredToken());
      const resolved = resolveTabFromPath(window.location.pathname, hasSession);
      if (!hasSession && !['landing', 'login', 'signup'].includes(resolved)) {
        setAuthNotice('Sign in or create an account to access DSA Studio.');
        setActiveTabState('login');
      } else {
        setActiveTabState(resolved);
      }
    };
    const onUnauthorized = () => {
      setUser(null);
      setAuthNotice('Session expired or authentication required. Please sign in.');
      setActiveTabState('login');
      window.history.pushState({ tab: 'login' }, '', '/login');
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('auth:unauthorized', onUnauthorized);
    };
  }, []);

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    try {
      localStorage.setItem('dsa_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    if (!getStoredToken()) return undefined;
    const ctrl = new AbortController();
    let active = true;
    authFetch('/api/v1/auth/me', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.user) setUser(data.user);
        else {
          clearAuthSession();
          setUser(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      ctrl.abort();
    };
  }, []);

  useEffect(() => {
    if (!selectedCard) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedCard(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedCard]);

  const handleLogout = async () => {
    await logoutRequest();
    setUser(null);
    setAuthNotice('');
    setSelectedCard(null);
    setActiveTabState('landing');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({ tab: 'landing' }, '', '/');
    }
  };

  const launchInChat = (prompt) => {
    setChatSeedPrompt(prompt);
    navigateTo('chat');
  };

  const launchInWorkspace = (snippet) => {
    setWorkspaceSeedCode(snippet || '');
    navigateTo('workspace');
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased transition-colors duration-200 relative">
      <AmbientBackground />
      <SnowfallOverlay enabled={true} darkMode={darkMode} />
      <Header
        darkMode={darkMode}
        setDarkMode={setDarkMode}
        activeTab={activeTab}
        setActiveTab={navigateTo}
        user={user}
        onOpenAuth={openAuth}
        onLogout={handleLogout}
      />

      <main className="relative z-10">
        <ErrorBoundary>
          <Suspense fallback={<PageLoading />}>
          {(!user || activeTab === 'landing' || activeTab === 'login' || activeTab === 'signup') ? (
            activeTab === 'login' || activeTab === 'signup' ? (
              <AuthPage
                initialMode={activeTab}
                notice={authNotice}
                onModeChange={(nextMode) => navigateTo(nextMode === 'signup' ? 'signup' : 'login')}
                onAuthSuccess={(session) => {
                  setUser(session.user);
                  setAuthNotice('');
                  const next = returnTab && !['login', 'signup', 'landing'].includes(returnTab) ? returnTab : 'home';
                  setActiveTabState(next);
                  if (typeof window !== 'undefined') {
                    window.history.pushState({ tab: next }, '', TAB_TO_PATH[next] || '/');
                  }
                }}
                onCancel={() => {
                  setAuthNotice('');
                  setActiveTabState('landing');
                  if (typeof window !== 'undefined') {
                    window.history.pushState({ tab: 'landing' }, '', '/');
                  }
                }}
              />
            ) : (
              <LandingPage
                onSignIn={() => openAuth('login')}
                onSignUp={() => openAuth('signup')}
              />
            )
          ) : (
            <>
              {activeTab === 'home' && (
                <DashboardHome
                  user={user}
                  onNavigate={navigateTo}
                  onSelectCompany={(slug) => setSelectedCompanySlug(slug)}
                />
              )}
              {activeTab === 'chat' && (
                <GeminiChatView
                  initialPrompt={chatSeedPrompt}
                  onConsumeInitialPrompt={() => setChatSeedPrompt('')}
                  user={user}
                  onOpenAuth={openAuth}
                  onUpgradeRequired={setUpgradeModalInfo}
                />
              )}
              {activeTab === 'workspace' && (
                <ProblemSolverWorkspace
                  initialCode={workspaceSeedCode}
                  initialProblemKey={workspaceSeedProblemKey}
                  user={user}
                  onOpenAuth={openAuth}
                />
              )}
              {activeTab === 'prep' && (
                <CompanyPrepHub
                  user={user}
                  initialCompanySlug={selectedCompanySlug}
                  onOpenProblemInWorkspace={(problemKey) => {
                    if (typeof problemKey === 'string' && problemKey) {
                      setWorkspaceSeedProblemKey(problemKey);
                    }
                    navigateTo('workspace');
                  }}
                  onUpgradeRequired={setUpgradeModalInfo}
                  onGoToPlans={() => navigateTo('plans')}
                />
              )}
              {activeTab === 'leaderboard' && (
                <LeaderboardPage
                  user={user}
                  onUserUpdated={(updated) => setUser(updated)}
                  onUpgradeRequired={setUpgradeModalInfo}
                />
              )}
              {activeTab === 'plans' && (
                <PricingPlansPage
                  user={user}
                  onSessionRefreshed={refreshSession}
                />
              )}
              {activeTab === 'admin' && user?.role === 'admin' && (
                <AdminConsolePage />
              )}
              {activeTab === 'revision' && <RevisionPack user={user} onOpenAuth={openAuth} />}
              {activeTab === 'feed' && (
                <KnowledgeExplorer
                  cards={SAMPLE_DSA_CARDS}
                  user={user}
                  onOpenAuth={openAuth}
                  onSelectCard={setSelectedCard}
                  onAnalyzeCode={launchInWorkspace}
                  onAskTopic={(title) => launchInChat(`Explain ${title} with complexity and example code.`)}
                />
              )}
            </>
          )}
          </Suspense>
        </ErrorBoundary>
      </main>

      {upgradeModalInfo && (
        <Suspense fallback={null}>
          <UpgradeModal
            info={upgradeModalInfo}
            onClose={() => setUpgradeModalInfo(null)}
            onGoToPlans={() => navigateTo('plans')}
          />
        </Suspense>
      )}
      {selectedCard && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedCard.title}
          onClick={() => setSelectedCard(null)}
        >
          <div
            className="max-w-xl w-full max-h-[90dvh] overflow-y-auto rounded-2xl sm:rounded-3xl glass-strong p-4 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">{selectedCard.title}</h3>
              <button
                type="button"
                aria-label="Close card details"
                title="Close"
                onClick={() => setSelectedCard(null)}
                className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{selectedCard.description}</p>
            <pre className="p-3.5 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] font-mono text-xs text-[#EEF2F2] overflow-x-auto">
              {selectedCard.code}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const title = selectedCard.title;
                  setSelectedCard(null);
                  launchInChat(`Explain ${title} step by step.`);
                }}
                className="px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Explore in Chat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
