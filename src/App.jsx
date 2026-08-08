import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import GeminiChatView from './components/GeminiChatView';
import PinterestCard from './components/PinterestCard';
import AgentGraphVisualizer from './components/AgentGraphVisualizer';
import McpToolTester from './components/McpToolTester';
import Pinecone3DCanvas from './components/Pinecone3DCanvas';
import { Database, Search, X } from 'lucide-react';

const SAMPLE_DSA_CARDS = [
  {
    id: '1',
    title: 'Binary Search Tree (BST) Operations',
    category: 'Trees & Graphs',
    description: 'A node-based binary tree data structure where left subtree contains keys smaller and right subtree contains keys larger than the root.',
    timeComplexity: 'O(log N) avg / O(N) worst',
    spaceComplexity: 'O(N) memory',
    chunkCount: 38,
    code: `class TreeNode {
  constructor(val) {
    this.val = val;
    this.left = null;
    this.right = null;
  }
}

function insert(root, val) {
  if (!root) return new TreeNode(val);
  if (val < root.val) root.left = insert(root.left, val);
  else root.right = insert(root.right, val);
  return root;}`,
  },
  {
    id: '2',
    title: 'QuickSort & Divide-and-Conquer Partitioning',
    category: 'Sorting Algorithms',
    description: 'An efficient in-place sorting algorithm using Lomuto or Hoare partitioning around a pivot element.',
    timeComplexity: 'O(N log N) avg / O(N²)',
    spaceComplexity: 'O(log N) stack',
    chunkCount: 29,
    code: `function partition(arr, low, high) {
  let pivot = arr[high], i = low - 1;
  for (let j = low; j < high; j++) {
    if (arr[j] < pivot) {
      i++;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }
  [arr[i + 1], arr[high]] = [arr[high], arr[i + 1]];
  return i + 1;
}`,
  },
  {
    id: '3',
    title: 'Graph Traversal: Breadth-First Search (BFS)',
    category: 'Graph Theory',
    description: 'Explores graph vertices layer-by-layer using a Queue data structure to compute shortest unweighted paths.',
    timeComplexity: 'O(V + E)',
    spaceComplexity: 'O(V) queue',
    chunkCount: 42,
    code: `function bfs(graph, start) {
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const node = queue.shift();
    for (const neighbor of graph[node] || []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
}`,
  },
  {
    id: '4',
    title: 'Dynamic Programming: 0/1 Knapsack Problem',
    category: 'Dynamic Programming',
    description: 'Determines the maximum value subset of items given item weights and total knapsack capacity constraint.',
    timeComplexity: 'O(N × W)',
    spaceComplexity: 'O(N × W) table',
    chunkCount: 35,
    code: `function knapsack(weights, values, W) {
  const n = weights.length;
  const dp = Array.from({ length: n + 1 }, () => Array(W + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let w = 1; w <= W; w++) {
      if (weights[i - 1] <= w) {
        dp[i][w] = Math.max(values[i - 1] + dp[i - 1][w - weights[i - 1]], dp[i - 1][w]);
      } else {
        dp[i][w] = dp[i - 1][w];
      }
    }
  }
  return dp[n][W];
}`,
  },
  {
    id: '5',
    title: 'Heap Priority Queue & Top-K Elements',
    category: 'Heaps & Queues',
    description: 'A complete binary tree satisfying max-heap property. Used for Dijkstra shortest path and Priority Queues.',
    timeComplexity: 'O(N log K)',
    spaceComplexity: 'O(K) heap',
    chunkCount: 24,
    code: `class MinHeap {
  constructor() { this.heap = []; }
  push(val) {
    this.heap.push(val);
    this._bubbleUp(this.heap.length - 1);
  }
  pop() {
    const top = this.heap[0];
    const bottom = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = bottom;
      this._sinkDown(0);
    }
    return top;
  }
}`,
  },
  {
    id: '6',
    title: 'Hash Tables & Separate Chaining Collisions',
    category: 'Data Structures',
    description: 'Associative array indexing keys via hash function. Collisions resolved with linked list chaining or open addressing.',
    timeComplexity: 'O(1) avg / O(N) worst',
    spaceComplexity: 'O(N) buckets',
    chunkCount: 31,
    code: `class HashTable {
  constructor(size = 53) { this.buckets = Array.from({ length: size }, () => []); }
  _hash(key) {
    let total = 0;
    for (let char of key) total = (total * 31 + char.charCodeAt(0)) % this.buckets.length;
    return total;
  }
  set(key, val) {
    const idx = this._hash(key);
    this.buckets[idx].push([key, val]);
  }
}`,
  },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState('chat');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCard, setSelectedCard] = useState(null);
  const [stats, setStats] = useState({
    indexName: 'kshitij',
    dimension: 768,
    totalRecordCount: 227,
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    fetch('/api/stats')
      .then((res) => res.json())
      .then((data) => setStats(data))
      .catch(() => {});
  }, []);

  const filteredCards = SAMPLE_DSA_CARDS.filter((card) =>
    card.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    card.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
    card.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="relative min-h-screen bg-[#08090d] text-white flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-blue-600 selection:text-white">
      
      {/* 3D Vector Orbital Radar Background */}
      <Pinecone3DCanvas />

      {/* Top Header */}
      <Header
        darkMode={darkMode}
        setDarkMode={setDarkMode}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        stats={stats}
      />

      {/* Main View Area */}
      <main className="flex-1 relative z-10">
        {/* Main Gemini AI Chat Page */}
        {activeTab === 'chat' && <GeminiChatView />}

        {/* Pinterest Feed Tab */}
        {activeTab === 'feed' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {/* Index Banner */}
            <div className="bg-[#0e1017]/90 border border-zinc-800 rounded-2xl p-6 mb-8 shadow-xl backdrop-blur-md">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/30">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold tracking-tight text-white">
                        DSA Knowledge Base
                      </h2>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        768 Dims
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Embedded with <code className="font-mono text-zinc-300">gemini-embedding-001</code> ({stats.totalRecordCount} total PDF document chunks)
                    </p>
                  </div>
                </div>

                <div className="relative max-w-xs w-full">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    placeholder="Filter cards..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Pinterest Masonry Grid */}
            <div className="masonry-grid">
              {filteredCards.map((card) => (
                <PinterestCard
                  key={card.id}
                  card={card}
                  onSelectCard={setSelectedCard}
                  onAnalyzeCode={() => setActiveTab('chat')}
                  onAskAboutTopic={() => setActiveTab('chat')}
                />
              ))}
            </div>
          </div>
        )}

        {/* LangGraph Workflow Visualizer Tab */}
        {activeTab === 'graph' && (
          <AgentGraphVisualizer
            onRunSimulatedQuery={() => setActiveTab('chat')}
          />
        )}

        {/* MCP Tools Tester Tab */}
        {activeTab === 'mcp' && <McpToolTester />}
      </main>

      {/* Modal Inspector for Selected Card */}
      {selectedCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-[#0e1017] border border-zinc-800 rounded-2xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setSelectedCard(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20 mb-3">
              {selectedCard.category}
            </span>

            <h2 className="text-2xl font-bold text-white mb-2">
              {selectedCard.title}
            </h2>

            <p className="text-xs text-zinc-400 leading-relaxed mb-6">
              {selectedCard.description}
            </p>

            {selectedCard.code && (
              <div className="bg-zinc-950 text-zinc-200 p-4 rounded-xl font-mono text-xs overflow-x-auto border border-zinc-800 mb-6">
                <pre>{selectedCard.code}</pre>
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setSelectedCard(null);
                  setActiveTab('chat');
                }}
                className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-600/30"
              >
                Open in Chat Studio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
