import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Send,
  Sparkles,
  Bot,
  User,
  Database,
  Lightbulb,
  BookOpen,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Plus,
  History,
  MessageSquare,
} from 'lucide-react';
import { authFetch, buildAuthHeaders } from '../utils/apiClient';
import MarkdownRenderer from './MarkdownRenderer';

const STARTER_PROMPTS = [
  'Explain Binary Search Tree insertion and deletion time complexity.',
  'Give me hint-first guidance for solving Longest Increasing Subsequence in O(N log N).',
  'Compare Dijkstra vs Bellman-Ford for shortest paths with negative weights.',
  'How do sliding window and two-pointer techniques optimize subarray sum queries?',
];

export default function GeminiChatView({ initialPrompt = '', user = null, onOpenAuth = null }) {
  const [threadId, setThreadId] = useState(() => `thread-${Date.now()}`);
  const [conversations, setConversations] = useState([]);
  const [showSidebar, setShowSidebar] = useState(true);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Welcome to **DSA Intelligence Studio**. Ask a conceptual question, paste an algorithm to debug, or enable **Hint-First Mode** for step-by-step guided discovery grounded in `pgvector` hybrid retrieval.',
      intent: 'SUPERVISOR_READY',
      citations: [],
      agentTrace: [],
      guardrailReport: { allowed: true, flags: [] },
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [submittedCode, setSubmittedCode] = useState('');
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [language, setLanguage] = useState('python');
  const [hintMode, setHintMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveNodes, setLiveNodes] = useState([]);
  const messagesEndRef = useRef(null);

  const loadConversations = useCallback(async () => {
    if (!user) {
      setConversations([]);
      return;
    }
    try {
      const res = await authFetch('/api/v1/conversations?limit=15');
      if (res.ok) {
        const data = await res.json();
        setConversations(data.conversations || []);
      }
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
  }, [messages, liveNodes, isStreaming]);

  const handleNewChat = () => {
    setThreadId(`thread-${Date.now()}`);
    setMessages([
      {
        role: 'assistant',
        content: 'Started a fresh DSA thread. Submit your question or paste code below.',
        intent: 'SUPERVISOR_READY',
        citations: [],
        agentTrace: [],
        guardrailReport: { allowed: true, flags: [] },
      },
    ]);
    setLiveNodes([]);
  };

  const handleLoadThread = async (selectedId) => {
    try {
      const res = await authFetch(`/api/v1/conversations/${encodeURIComponent(selectedId)}`);
      if (!res.ok) return;
      const data = await res.json();
      setThreadId(selectedId);
      const loaded = (data.turns || []).map((t) => ({
        role: t.role === 'user' ? 'user' : 'assistant',
        content: t.content,
        intent: t.intent,
        citations: t.citations || [],
        citationAudit: t.metadata?.citationAudit || null,
        guardrailReport: {
          allowed: t.intent !== 'GUARDRAIL_BLOCKED',
          outputFlags: t.metadata?.guardrailFlags || [],
        },
      }));
      if (loaded.length > 0) setMessages(loaded);
    } catch {
      // ignore
    }
  };

  const handleSendMessage = async (e, overridePrompt = null) => {
    if (e) e.preventDefault();
    const userText = (overridePrompt || inputQuery).trim();
    if (!userText || isStreaming) return;

    if (!overridePrompt) setInputQuery('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: userText, code: showCodeBox ? submittedCode : '' },
    ]);
    setIsStreaming(true);
    setLiveNodes(['inputGuardrail']);

    try {
      const res = await fetch('/api/v1/chat/stream', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          question: userText,
          submittedCode: showCodeBox ? submittedCode : '',
          language,
          hintMode,
          threadId,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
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

          if (eventName === 'agent_progress') {
            setLiveNodes((prev) => (prev.includes(data.node) ? prev : [...prev, data.node]));
          } else if (eventName === 'complete') {
            finalPayload = data;
          } else if (eventName === 'error') {
            throw new Error(data.error || 'Stream failure');
          }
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
            agentTrace: finalPayload.agentTrace || [],
            durationMs: finalPayload.durationMs,
            citationAudit: finalPayload.validationResult?.citationAudit,
            guardrailReport: finalPayload.guardrailReport || { allowed: true },
          },
        ]);
        loadConversations();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `**Error:** ${err.message}`,
          intent: 'ERROR',
          citations: [],
        },
      ]);
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-8rem)]">
        {/* Saved Conversation History Sidebar */}
        {showSidebar && (
          <aside className="hidden lg:flex lg:col-span-3 flex-col bg-[#0e1017]/95 border border-zinc-800/80 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
                <History className="w-4 h-4 text-blue-400" />
                Session History
              </div>
              <button
                type="button"
                onClick={handleNewChat}
                className="px-2.5 py-1 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30 text-[11px] font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> New
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {!user ? (
                <div className="p-4 rounded-2xl bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-400 space-y-2.5">
                  <p>Sign in to save & switch across persistent PostgreSQL conversation threads.</p>
                  {onOpenAuth && (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors"
                    >
                      Sign In / Register
                    </button>
                  )}
                </div>
              ) : conversations.length === 0 ? (
                <div className="p-4 text-xs text-zinc-500 text-center">
                  No saved threads yet. Ask a DSA question to start one!
                </div>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleLoadThread(c.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all ${
                      c.id === threadId
                        ? 'bg-blue-600/15 border-blue-500/40 text-white'
                        : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                      <MessageSquare className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="truncate">{c.title || c.id}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-zinc-500">
                      <span>{c.preferred_language}</span>
                      <span>{c.mode}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Main Chat Container */}
        <div
          className={`${
            showSidebar ? 'lg:col-span-9' : 'lg:col-span-12'
          } flex flex-col bg-[#0e1017]/95 backdrop-blur-xl rounded-3xl border border-zinc-800/80 shadow-2xl overflow-hidden text-white`}
        >
          {/* Studio Top Control Bar */}
          <div className="px-5 py-3.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#0e1017] via-[#131722] to-[#0e1017]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowSidebar(!showSidebar)}
                className="hidden lg:inline-flex p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                title="Toggle Conversation Sidebar"
              >
                <History className="w-4 h-4" />
              </button>
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <h2 className="text-sm font-bold tracking-tight flex items-center gap-2">
                  DSA Multi-Agent Assistant
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                    <ShieldCheck className="w-3 h-3" /> Guardrails Active
                  </span>
                </h2>
                <p className="text-[11px] font-mono text-zinc-400">
                  InputGuardrail → Intent → Planner → pgvector Hybrid → Solver/Analyzer → Validator → Synthesizer
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-zinc-200"
              >
                <option value="python">Python</option>
                <option value="cpp">C++17</option>
                <option value="java">Java 21</option>
                <option value="javascript">JavaScript</option>
              </select>

              <button
                type="button"
                onClick={() => setHintMode(!hintMode)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  hintMode
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                {hintMode ? 'Hint-First ON' : 'Hint-First OFF'}
              </button>

              <button
                type="button"
                onClick={() => setShowCodeBox(!showCodeBox)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  showCodeBox
                    ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-300'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {showCodeBox ? 'Hide Code' : '+ Paste Code'}
              </button>
            </div>
          </div>

          {/* Starter Prompts Bar */}
          {messages.length <= 2 && (
            <div className="px-6 py-2.5 border-b border-zinc-800/50 bg-zinc-950/60 flex items-center gap-2 overflow-x-auto">
              <span className="text-[11px] font-mono text-zinc-500 shrink-0">Try:</span>
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSendMessage(null, q)}
                  className="text-xs px-3 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/70 text-zinc-300 whitespace-nowrap transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex gap-3.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {m.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center shrink-0 mt-1">
                    <Bot className="w-4 h-4 text-blue-400" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-5 py-4 space-y-3 ${
                    m.role === 'user'
                      ? 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-lg shadow-blue-900/20'
                      : m.intent === 'GUARDRAIL_BLOCKED'
                        ? 'bg-rose-950/40 border border-rose-500/40 text-rose-100'
                        : 'bg-[#141824] border border-zinc-800/90 text-zinc-100'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                        {m.intent || 'RESPONSE'}
                      </span>
                      {m.guardrailReport?.allowed === false ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Blocked by Security Guardrail
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" /> Guardrail Checked
                        </span>
                      )}
                      {m.durationMs && (
                        <span className="px-2 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800">
                          {m.durationMs}ms
                        </span>
                      )}
                      {m.citationAudit && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          Grounded: {m.citationAudit.citedIds?.length || 0} citations
                        </span>
                      )}
                    </div>
                  )}

                  {m.role === 'user' ? (
                    <div className="text-sm whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  ) : (
                    <MarkdownRenderer content={m.content} />
                  )}

                  {m.code && (
                    <pre className="p-3 rounded-xl bg-black/50 border border-white/10 text-xs font-mono text-emerald-300 overflow-x-auto">
                      {m.code}
                    </pre>
                  )}

                  {m.citations?.length > 0 && (
                    <div className="pt-2 border-t border-zinc-800 flex flex-wrap gap-1.5">
                      <span className="text-[10px] font-mono text-zinc-500 flex items-center gap-1 mr-1">
                        <BookOpen className="w-3 h-3" /> Sources:
                      </span>
                      {m.citations.slice(0, 4).map((c) => (
                        <span
                          key={c.citationId}
                          className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-700 text-zinc-300"
                          title={c.title}
                        >
                          [{c.citationId}] {c.heading ? `• ${c.heading.slice(0, 28)}` : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {m.agentTrace?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.agentTrace.map((t, i) => (
                        <span
                          key={i}
                          className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-400 flex items-center gap-1"
                        >
                          <Cpu className="w-2.5 h-2.5 text-indigo-400" />
                          {t.node} ({t.durationMs}ms)
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {m.role === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0 mt-1">
                    <User className="w-4 h-4 text-blue-400" />
                  </div>
                )}
              </div>
            ))}

            {isStreaming && (
              <div className="flex items-center gap-2 text-xs font-mono text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded-xl px-4 py-2.5 w-fit">
                <Database className="w-3.5 h-3.5 animate-pulse" />
                Running Guarded LangGraph Swarm: {liveNodes.join(' → ')}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form onSubmit={handleSendMessage} className="p-4 border-t border-zinc-800/80 bg-[#0b0d13] space-y-2.5">
            {showCodeBox && (
              <textarea
                value={submittedCode}
                onChange={(e) => setSubmittedCode(e.target.value)}
                rows={4}
                placeholder={`Paste ${language} code for debugging, edge-case checks, and complexity analysis...`}
                className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 font-mono text-xs text-emerald-300 focus:outline-none focus:border-blue-500"
              />
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder="Ask a DSA concept, request progressive hints, or submit code for complexity & bug analysis..."
                className="flex-1 px-4 py-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={isStreaming || !inputQuery.trim()}
                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-blue-900/30"
              >
                <Send className="w-4 h-4" />
                Run Swarm
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
