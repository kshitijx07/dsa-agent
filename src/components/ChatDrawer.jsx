import React, { useState, useRef, useEffect } from 'react';
import { X, Send, Bot, Sparkles, User, RefreshCw, Layers, Database, Code } from 'lucide-react';
import { authFetch } from '../utils/apiClient';

export default function ChatDrawer({ isOpen, onClose, initialPrompt = '' }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Hello! I am your Multi-Agent DSA Assistant. Ask me anything about Data Structures, Algorithms, or time/space complexity!',
      route: 'SUPERVISOR',
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (initialPrompt) {
      setInputQuery(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSendMessage = async (e) => {
    e?.preventDefault();
    if (!inputQuery.trim() || isLoading) return;

    const userText = inputQuery.trim();
    setInputQuery('');
    
    // Append user message
    setMessages((prev) => [...prev, { role: 'user', content: userText }]);
    setIsLoading(true);

    try {
      const historyForApi = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }],
        }));

      const res = await authFetch('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: userText, history: historyForApi }),
      });

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer || 'Could not generate response.',
          route: data.nextRoute || 'BOTH',
          context: data.retrievedContext,
          codeAnalysis: data.codeAnalysis,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '❌ Error: Failed to connect to Multi-Agent Swarm API.',
          route: 'ERROR',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-sm transition-opacity">
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-xl bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col justify-between">
          
          {/* Drawer Header */}
          <div className="p-4 sm:p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/50">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-full bg-black text-white dark:bg-white dark:text-black">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-zinc-900 dark:text-white leading-tight">
                  Multi-Agent Swarm Assistant
                </h3>
                <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  LangGraph Supervisor + Pinecone 768-dim RAG
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-black dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold text-xs shrink-0 mt-1">
                    🤖
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-3xl p-4 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-black text-white dark:bg-white dark:text-black font-medium'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {/* Agent Step Badges */}
                  {msg.route && msg.role === 'assistant' && (
                    <div className="flex flex-wrap items-center gap-1.5 mb-2.5 pb-2 border-b border-zinc-200 dark:border-zinc-800 text-[10px] font-mono">
                      <span className="px-2 py-0.5 rounded-full bg-black text-white dark:bg-white dark:text-black font-bold">
                        Route: {msg.route}
                      </span>
                      {msg.context && (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                          <Database className="w-2.5 h-2.5" />
                          <span>RAG Retrieved</span>
                        </span>
                      )}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">{msg.content}</div>
                </div>

                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center font-bold text-xs shrink-0 mt-1">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex items-center gap-3 text-xs font-mono text-zinc-500">
                <div className="w-8 h-8 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                </div>
                <span>Supervisor routing & worker agents processing...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Starter Prompts */}
          <div className="px-4 sm:px-6 py-2 border-t border-zinc-100 dark:border-zinc-900 flex gap-2 overflow-x-auto no-scrollbar text-[11px] font-medium">
            <button
              onClick={() => setInputQuery('Explain Binary Search Tree operations and time complexity')}
              className="px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 whitespace-nowrap transition-colors"
            >
              🌳 BST Operations
            </button>
            <button
              onClick={() => setInputQuery('Compare QuickSort vs MergeSort in space complexity')}
              className="px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 whitespace-nowrap transition-colors"
            >
              ⚡ QuickSort vs MergeSort
            </button>
            <button
              onClick={() => setInputQuery('What is Dijkstra algorithm shortest path complexity?')}
              className="px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 whitespace-nowrap transition-colors"
            >
              🕸️ Dijkstra Algorithm
            </button>
          </div>

          {/* Input Box */}
          <form onSubmit={handleSendMessage} className="p-4 sm:p-6 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
            <div className="relative">
              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder="Ask about DSA algorithms, Big-O, or code..."
                className="w-full pl-4 pr-12 py-3.5 text-xs bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-full text-zinc-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white transition-all"
              />
              <button
                type="submit"
                disabled={!inputQuery.trim() || isLoading}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black text-white dark:bg-white dark:text-black hover:opacity-80 transition-opacity disabled:opacity-30"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

        </div>
      </div>
    </div>
  );
}
