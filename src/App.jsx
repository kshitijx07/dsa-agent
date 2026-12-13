import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import ErrorBoundary from './components/ErrorBoundary';
import GeminiChatView from './components/GeminiChatView';
import ProblemSolverWorkspace from './components/ProblemSolverWorkspace';
import KnowledgeExplorer from './components/KnowledgeExplorer';
import AuthPage from './components/AuthPage';
import SnowfallOverlay from './components/SnowfallOverlay';
import { authFetch, getStoredUser, getStoredToken, clearAuthSession, logoutRequest } from './utils/apiClient';
import { X } from 'lucide-react';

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
  '/': 'chat',
  '/chat': 'chat',
  '/workspace': 'workspace',
  '/knowledge': 'feed',
  '/login': 'login',
  '/signup': 'signup',
};

const TAB_TO_PATH = {
  chat: '/',
  workspace: '/workspace',
  feed: '/knowledge',
  login: '/login',
  signup: '/signup',
};

function resolveTabFromPath(pathname) {
  return PATH_TO_TAB[String(pathname || '/').toLowerCase()] || 'chat';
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
  const [activeTab, setActiveTabState] = useState(() =>
    typeof window !== 'undefined' ? resolveTabFromPath(window.location.pathname) : 'chat'
  );
  const [returnTab, setReturnTab] = useState('chat');
  const [selectedCard, setSelectedCard] = useState(null);
  const [chatSeedPrompt, setChatSeedPrompt] = useState('');
  const [workspaceSeedCode, setWorkspaceSeedCode] = useState('');
  const [user, setUser] = useState(() => getStoredUser());

  const navigateTo = (nextTab) => {
    setActiveTabState(nextTab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_TO_PATH[nextTab] || '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab: nextTab }, '', targetPath);
      }
    }
  };

  const openAuth = (mode = 'login') => {
    if (activeTab !== 'login' && activeTab !== 'signup') {
      setReturnTab(activeTab);
    }
    navigateTo(mode === 'signup' ? 'signup' : 'login');
  };

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => {
      setActiveTabState(resolveTabFromPath(window.location.pathname));
    };
    const onUnauthorized = () => {
      setUser(null);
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
    if (getStoredToken()) {
      authFetch('/api/v1/auth/me')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.user) setUser(data.user);
          else {
            clearAuthSession();
            setUser(null);
          }
        })
        .catch(() => {});
    }
  }, []);

  const handleLogout = async () => {
    await logoutRequest();
    setUser(null);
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
          {(activeTab === 'login' || activeTab === 'signup') && (
            <AuthPage
              initialMode={activeTab}
              onModeChange={(nextMode) => navigateTo(nextMode === 'signup' ? 'signup' : 'login')}
              onAuthSuccess={(session) => {
                setUser(session.user);
                navigateTo(returnTab && returnTab !== 'login' && returnTab !== 'signup' ? returnTab : 'chat');
              }}
              onCancel={() => navigateTo(returnTab && returnTab !== 'login' && returnTab !== 'signup' ? returnTab : 'chat')}
            />
          )}
          {activeTab === 'chat' && (
            <GeminiChatView
              initialPrompt={chatSeedPrompt}
              onConsumeInitialPrompt={() => setChatSeedPrompt('')}
              user={user}
              onOpenAuth={openAuth}
            />
          )}
          {activeTab === 'workspace' && (
            <ProblemSolverWorkspace
              initialCode={workspaceSeedCode}
              user={user}
              onOpenAuth={openAuth}
            />
          )}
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
        </ErrorBoundary>
      </main>

      {selectedCard && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedCard(null)}
        >
          <div
            className="max-w-xl w-full max-h-[90dvh] overflow-y-auto rounded-2xl sm:rounded-3xl surface-card p-4 sm:p-6 space-y-4 shadow-2xl border border-[var(--border-subtle)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">{selectedCard.title}</h3>
              <button
                type="button"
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
