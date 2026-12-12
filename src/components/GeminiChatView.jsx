import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  ArrowUp,
  Plus,
  PanelLeft,
  Code2,
  Lightbulb,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Trash2,
  Snowflake,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import {
  buildAuthHeaders,
  listConversationsRequest,
  createConversationRequest,
  getConversationRequest,
  updateConversationRequest,
  deleteConversationRequest,
} from '../utils/apiClient';
import MarkdownRenderer from './MarkdownRenderer';

const QUICK_PROMPTS = [
  { label: 'BST insertion complexity', query: 'Explain Binary Search Tree insertion and worst-case complexity.' },
  { label: 'LIS hints in O(N log N)', query: 'Give me hint-first guidance for Longest Increasing Subsequence in O(N log N).' },
  { label: 'Dijkstra vs Bellman-Ford', query: 'Compare Dijkstra and Bellman-Ford shortest path algorithms.' },
];

export default function GeminiChatView({ initialPrompt = '', user = null, onOpenAuth = null }) {
  const [threadId, setThreadId] = useState(() => `thread-${Date.now()}`);
  const [conversations, setConversations] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputQuery, setInputQuery] = useState('');
  const [submittedCode, setSubmittedCode] = useState('');
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [language, setLanguage] = useState('python');
  const [hintMode, setHintMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [expandedSourcesIdx, setExpandedSourcesIdx] = useState(null);
  const messagesEndRef = useRef(null);

  const loadConversations = useCallback(async () => {
    if (!user) {
      setConversations([]);
      return;
    }
    try {
      const data = await listConversationsRequest(25);
      setConversations(data.conversations || []);
    } catch {
      // non-fatal
    }
  }, [user]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialPrompt) setInputQuery(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const handleNewChat = async () => {
    const freshId = `thread-${Date.now()}`;
    setThreadId(freshId);
    setMessages([]);
    setExpandedSourcesIdx(null);
    setSubmittedCode('');
    setShowCodeBox(false);

    if (user) {
      try {
        await createConversationRequest({
          threadId: freshId,
          title: 'New chat',
          mode: hintMode ? 'hint_first' : 'standard',
          preferredLanguage: language,
        });
        await loadConversations();
      } catch {
        // non-fatal
      }
    }
  };

  const handleLoadThread = async (selectedId) => {
    try {
      const data = await getConversationRequest(selectedId);
      setThreadId(selectedId);
      setExpandedSourcesIdx(null);
      if (data.conversation?.preferred_language) {
        setLanguage(data.conversation.preferred_language);
      }
      setHintMode(data.conversation?.mode === 'hint_first');

      const loaded = (data.turns || []).map((t) => ({
        role: t.role === 'user' ? 'user' : 'assistant',
        content: t.content,
        intent: t.intent,
        citations: t.citations || [],
        blocked: t.intent === 'GUARDRAIL_BLOCKED',
      }));
      setMessages(loaded);
    } catch {
      // ignore
    }
  };

  const handleDeleteThread = async (e, targetId) => {
    e.stopPropagation();
    try {
      await deleteConversationRequest(targetId);
      setConversations((prev) => prev.filter((c) => c.id !== targetId));
      if (targetId === threadId) {
        setThreadId(`thread-${Date.now()}`);
        setMessages([]);
        setExpandedSourcesIdx(null);
      }
    } catch {
      // ignore
    }
  };

  const syncThreadSettings = async (nextLang, nextHintMode) => {
    if (!user || !conversations.some((c) => c.id === threadId)) return;
    try {
      await updateConversationRequest(threadId, {
        preferredLanguage: nextLang,
        mode: nextHintMode ? 'hint_first' : 'standard',
      });
    } catch {
      // non-fatal
    }
  };

  const handleLanguageChange = (nextLang) => {
    setLanguage(nextLang);
    syncThreadSettings(nextLang, hintMode);
  };

  const handleHintModeToggle = () => {
    const nextHint = !hintMode;
    setHintMode(nextHint);
    syncThreadSettings(language, nextHint);
  };

  const handleSendMessage = async (e, overridePrompt = null) => {
    if (e) e.preventDefault();
    const userText = (overridePrompt || inputQuery).trim();
    if (!userText || isStreaming) return;

    if (!overridePrompt) setInputQuery('');
    const attachedCode = showCodeBox ? submittedCode : '';
    if (showCodeBox) {
      setSubmittedCode('');
      setShowCodeBox(false);
    }

    setMessages((prev) => [...prev, { role: 'user', content: userText, code: attachedCode }]);
    setIsStreaming(true);

    try {
      const res = await fetch('/api/v1/chat/stream', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          question: userText,
          submittedCode: attachedCode,
          language,
          hintMode,
          threadId,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalPayload = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const chunk of events) {
          const eventLine = chunk.split('\n').find((l) => l.startsWith('event: '));
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (!eventLine || !dataLine) continue;
          const eventName = eventLine.replace('event: ', '').trim();
          const data = JSON.parse(dataLine.replace('data: ', ''));

          if (eventName === 'complete') finalPayload = data;
          else if (eventName === 'error') throw new Error(data.error || 'Stream error');
        }
      }

      if (finalPayload) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: finalPayload.answer || 'No response produced.',
            intent: finalPayload.intent,
            citations: finalPayload.citations || [],
            blocked: finalPayload.guardrailReport?.allowed === false,
          },
        ]);
        loadConversations();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err.message,
          blocked: true,
          citations: [],
        },
      ]);
    } finally {
      setIsStreaming(false);
    }
  };

  const firstName = user?.name ? user.name.split(' ')[0] : '';

  return (
    <div className="flex h-[calc(100vh-3.5rem)] bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden transition-colors duration-200">
      {/* Collapsible History Drawer */}
      {sidebarOpen && (
        <aside className="w-64 shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] flex flex-col">
          <div className="p-3">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full py-2.5 px-3.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4 text-zinc-500" />
              New thread
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
            {!user ? (
              <div className="p-3 m-1 rounded-2xl bg-[var(--bg-elevated)] text-xs text-zinc-500 dark:text-zinc-400 space-y-2">
                <p>Sign in to save threads.</p>
                {onOpenAuth && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="text-sky-600 dark:text-sky-400 hover:underline font-medium"
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="text-zinc-700 dark:text-zinc-300 hover:underline font-medium"
                    >
                      Sign up
                    </button>
                  </div>
                )}
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-3 py-4 text-xs text-zinc-500">No saved threads</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => handleLoadThread(c.id)}
                  className={`group flex items-center justify-between gap-1 px-3 py-2 rounded-full text-xs cursor-pointer transition-colors ${
                    c.id === threadId
                      ? 'bg-[var(--bg-hover)] text-zinc-900 dark:text-white font-medium'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-[var(--bg-elevated)] hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <span className="truncate">{c.title || 'New thread'}</span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteThread(e, c.id)}
                    title="Delete thread"
                    className="p-1 rounded-full opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-rose-500 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="Toggle threads"
            className="p-2 rounded-full text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleNewChat}
              title="New thread"
              className="p-2 rounded-full text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6">
          {messages.length === 0 ? (
            <div className="h-full max-w-2xl mx-auto flex flex-col items-center justify-center text-center pb-12">
              <div className="mb-4 relative">
                <BrandLogo size={52} className="shadow-lg shadow-emerald-500/15" />
              </div>

              <span className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <Snowflake className="w-3 h-3 text-sky-500 dark:text-sky-300" />
                Winter Edition
              </span>

              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                {firstName ? `Welcome back, ${firstName}` : 'Algorithmic clarity.'}
              </h1>
              <p className="mt-2.5 text-sm text-zinc-500 dark:text-zinc-400 max-w-md">
                Ask conceptual questions, inspect Big-O complexity, or explore progressive hints.
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => handleSendMessage(null, item.query)}
                    className="px-4 py-2 rounded-full bg-white dark:bg-[#0f161d] hover:border-emerald-500/50 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 shadow-2xs transition-all"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto py-8 space-y-7">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'user' ? (
                    <div className="max-w-[82%] space-y-2">
                      <div className="px-5 py-3 rounded-3xl bg-zinc-900 dark:bg-[#1e222d] text-sm text-white dark:text-zinc-100 leading-relaxed whitespace-pre-wrap shadow-xs">
                        {m.content}
                      </div>
                      {m.code && (
                        <pre className="p-3 rounded-2xl bg-slate-900 border border-zinc-800 text-xs font-mono text-emerald-300 overflow-x-auto">
                          {m.code}
                        </pre>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-start gap-3.5 max-w-full w-full">
                      {m.blocked ? (
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 bg-rose-500/10 border border-rose-500/25">
                          <ShieldAlert className="w-4 h-4 text-rose-500" />
                        </div>
                      ) : (
                        <BrandLogo size={26} className="shrink-0 mt-0.5" />
                      )}

                      <div className="flex-1 min-w-0 space-y-2">
                        <MarkdownRenderer content={m.content} />

                        {m.citations?.length > 0 && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setExpandedSourcesIdx(expandedSourcesIdx === idx ? null : idx)}
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300 transition-colors"
                            >
                              {m.citations.length} {m.citations.length === 1 ? 'source' : 'sources'}
                              {expandedSourcesIdx === idx ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            {expandedSourcesIdx === idx && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {m.citations.slice(0, 5).map((c) => (
                                  <span
                                    key={c.citationId}
                                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-zinc-600 dark:text-zinc-400"
                                  >
                                    {c.heading || c.title || c.citationId}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isStreaming && (
                <div className="flex items-center gap-3.5">
                  <BrandLogo size={26} className="animate-pulse" />
                  <span className="text-sm text-zinc-500 dark:text-zinc-400 animate-pulse">Thinking...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Floating Minimal Composer */}
        <div className="px-4 sm:px-6 pb-5 pt-2">
          <form
            onSubmit={handleSendMessage}
            className="max-w-3xl mx-auto rounded-3xl bg-white dark:bg-[#13151b] border border-zinc-200 dark:border-zinc-800/90 focus-within:border-sky-500/60 px-4 py-3 transition-all shadow-sm dark:shadow-lg"
          >
            {showCodeBox && (
              <textarea
                value={submittedCode}
                onChange={(e) => setSubmittedCode(e.target.value)}
                rows={4}
                placeholder={`Paste ${language} code...`}
                className="w-full mb-2.5 p-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-xs text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-sky-500"
              />
            )}

            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Ask anything about algorithms, complexity, or code..."
              className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none px-1 py-1"
            />

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <select
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] text-[11px] font-medium text-zinc-700 dark:text-zinc-300 focus:outline-none cursor-pointer"
                >
                  <option value="python">Python</option>
                  <option value="cpp">C++</option>
                  <option value="java">Java</option>
                  <option value="javascript">JavaScript</option>
                </select>

                <button
                  type="button"
                  onClick={handleHintModeToggle}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    hintMode
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <Lightbulb className="w-3 h-3" />
                  Hints
                </button>

                <button
                  type="button"
                  onClick={() => setShowCodeBox(!showCodeBox)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    showCodeBox
                      ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <Code2 className="w-3 h-3" />
                  Code
                </button>
              </div>

              <button
                type="submit"
                disabled={isStreaming || !inputQuery.trim()}
                className="w-8 h-8 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-30 flex items-center justify-center transition-opacity shrink-0"
                title="Send"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
