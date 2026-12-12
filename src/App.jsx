import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import ErrorBoundary from './components/ErrorBoundary';
import GeminiChatView from './components/GeminiChatView';
import ProblemSolverWorkspace from './components/ProblemSolverWorkspace';
import KnowledgeExplorer from './components/KnowledgeExplorer';
import McpToolTester from './components/McpToolTester';
import AuthModal from './components/AuthModal';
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

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState('chat');
  const [selectedCard, setSelectedCard] = useState(null);
  const [chatSeedPrompt, setChatSeedPrompt] = useState('');
  const [workspaceSeedCode, setWorkspaceSeedCode] = useState('');
  const [user, setUser] = useState(() => getStoredUser());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [stats, setStats] = useState({
    backend: 'pgvector',
    dimension: 768,
    totalRecordCount: 0,
    documentsCount: 0,
    problemsCount: 5,
    sandboxMode: 'disabled',
  });

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [darkMode]);

  const refreshStats = () => {
    authFetch('/api/v1/stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setStats((prev) => ({ ...prev, ...data }));
      })
      .catch(() => {});
  };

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

    refreshStats();
  }, []);

  const handleLogout = async () => {
    await logoutRequest();
    setUser(null);
    refreshStats();
  };

  const launchInChat = (prompt) => {
    setChatSeedPrompt(prompt);
    setActiveTab('chat');
  };

  const launchInWorkspace = (snippet) => {
    setWorkspaceSeedCode(snippet || '');
    setActiveTab('workspace');
  };

  return (
    <div className="min-h-screen bg-[#131314] text-zinc-100 font-sans antialiased">
      <Header
        darkMode={darkMode}
        setDarkMode={setDarkMode}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        stats={stats}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="relative z-10 pb-12">
        <ErrorBoundary>
          {activeTab === 'chat' && (
            <GeminiChatView
              initialPrompt={chatSeedPrompt}
              user={user}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}
          {activeTab === 'workspace' && <ProblemSolverWorkspace initialCode={workspaceSeedCode} />}
          {activeTab === 'feed' && (
            <KnowledgeExplorer
              cards={SAMPLE_DSA_CARDS}
              stats={stats}
              user={user}
              onOpenAuth={() => setAuthModalOpen(true)}
              onSelectCard={setSelectedCard}
              onAnalyzeCode={launchInWorkspace}
              onRefreshStats={refreshStats}
              onAskTopic={(title) => launchInChat(`Explain ${title} with complexity and example code.`)}
            />
          )}
          {activeTab === 'mcp' && <McpToolTester />}
        </ErrorBoundary>
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={(session) => {
          setUser(session.user);
          refreshStats();
        }}
      />

      {selectedCard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-xl w-full rounded-3xl bg-[#0e1017] border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">{selectedCard.title}</h3>
              <button onClick={() => setSelectedCard(null)} className="p-1.5 rounded-lg hover:bg-zinc-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">{selectedCard.description}</p>
            <pre className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 font-mono text-xs text-emerald-300 overflow-x-auto">
              {selectedCard.code}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  const title = selectedCard.title;
                  setSelectedCard(null);
                  launchInChat(`Explain ${title} step by step.`);
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 text-xs font-bold"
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
