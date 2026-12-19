import React, { useState, useRef, useEffect, useCallback, useSyncExternalStore } from 'react';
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
  ImagePlus,
  X,
  RotateCw,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import Holiday3DScene, { PageHolidayTrack } from './Holiday3DScene';
import {
  authFetch,
  listConversationsRequest,
  createConversationRequest,
  getConversationRequest,
  updateConversationRequest,
  deleteConversationRequest,
  getLearnerMemoryRequest,
  submitLearnerReviewRequest,
} from '../utils/apiClient';
import MarkdownRenderer from './MarkdownRenderer';
import { readChatStream } from '../utils/sseStream';
import { chatSessions, newThreadId, mergeServerTurns, awaitingReply } from '../utils/chatSession';

const NODE_LABELS = {
  semanticCache: 'Semantic Cache',
  inputGuardrail: 'Guardrail',
  visionExtractor: 'Vision Extract',
  intentClassifier: 'Intent',
  queryPlanner: 'Plan',
  retrievalAgent: 'Hybrid RAG',
  problemSolver: 'Solver',
  codeAnalyzer: 'Code Review',
  validator: 'Validate',
  synthesizer: 'Synthesizing',
};

const MCP_CHAT_TOOLS = [
  { id: 'auto', label: 'Auto (LangGraph Swarm)', desc: 'Full multi-agent RAG + Solver + Validator', placeholder: 'Ask anything, paste code, or drop a whiteboard/graph image...' },
  { id: 'query_dsa_knowledge_base', label: 'Knowledge Base Search', desc: 'Hybrid pgvector + FTS search', placeholder: 'Search shared docs & personal notes (e.g. BST complexity)...' },
  { id: 'search_dsa_problems', label: 'Search DSA Problems', desc: 'Find problems in catalog', placeholder: 'Search problems by topic or title (e.g. knapsack, two sum)...' },
  { id: 'get_problem_context', label: 'Get Problem Context', desc: 'Problem statement + RAG chunks', placeholder: 'Enter problem key (e.g. two-sum, longest-increasing-subsequence)...' },
  { id: 'analyze_algorithm_complexity', label: 'Complexity Analyzer', desc: 'Time/space Big-O & optimization', placeholder: 'Describe an algorithm or attach code to compute Big-O...' },
  { id: 'analyze_code', label: 'Code Debugger', desc: 'Find logical bugs & edge cases', placeholder: 'Attach code via Code button (or inline) to inspect bugs...' },
  { id: 'generate_progressive_hints', label: 'Progressive Hints', desc: 'Step-by-step hints without spoilers', placeholder: 'Enter problem statement or problemKey (e.g. two-sum)...' },
  { id: 'validate_solution', label: 'Validate Solution', desc: 'Sandbox or static correctness check', placeholder: 'Enter problemKey (e.g. two-sum) + attach code to validate...' },
];

function formatMcpToolMarkdown(toolId, data) {
  if (!data) return 'No tool output returned.';
  if (data.error) return `**Tool Error:** ${data.error}`;

  if (toolId === 'query_dsa_knowledge_base') {
    const matches = data.matches || [];
    if (!matches.length) return `No matching chunks found for \`${data.query || ''}\`.`;
    return [
      `### Knowledge Base Matches (${matches.length})`,
      ...matches.slice(0, 5).map(
        (m, i) =>
          `${i + 1}. **${m.title || 'Doc'}** ${m.heading ? `— ${m.heading}` : ''} \`[${m.citationId || m.id}]\` (score: \`${Number(m.finalScore || m.rrfScore || 0).toFixed(3)}\`)\n   ${String(m.content || '').slice(0, 260)}...`
      ),
    ].join('\n\n');
  }

  if (toolId === 'search_dsa_problems') {
    const probs = data.problems || [];
    if (!probs.length) return 'No matching problems found in catalog.';
    return [
      `### Matching Problems (${probs.length})`,
      ...probs.slice(0, 8).map(
        (p) =>
          `- **${p.title}** (\`${p.problem_key}\`) — ${p.difficulty}${p.rating ? ` • ${p.rating}` : ''} • Topics: ${(p.topics || []).join(', ') || 'general'}`
      ),
    ].join('\n');
  }

  if (toolId === 'get_problem_context') {
    const p = data.problem;
    if (!p) return 'Problem not found.';
    const rel = data.relatedKnowledge || [];
    return [
      `### ${p.title} (\`${p.problem_key}\`)`,
      `**Difficulty:** ${p.difficulty} • **Topics:** ${(p.topics || []).join(', ')}`,
      p.statement || '',
      p.constraints_text ? `**Constraints:** ${p.constraints_text}` : '',
      rel.length ? `**Related Knowledge Chunks:** ${rel.map((r) => `\`[${r.citationId}]\``).join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (toolId === 'analyze_algorithm_complexity' || toolId === 'analyze_code') {
    const a = data.analysis || {};
    const parts = [`### ${toolId === 'analyze_code' ? 'Code Analysis' : 'Complexity Analysis'} (${data.language || 'python'})`];
    if (a.timeComplexity || a.spaceComplexity) {
      parts.push(`**Time:** \`${a.timeComplexity || 'N/A'}\` | **Space:** \`${a.spaceComplexity || 'N/A'}\``);
    }
    if (a.logicalBugs?.length) parts.push(`**Logical Bugs:**\n${a.logicalBugs.map((b) => `- ${b}`).join('\n')}`);
    if (a.edgeCases?.length) parts.push(`**Edge Cases:**\n${a.edgeCases.map((e) => `- ${e}`).join('\n')}`);
    if (a.optimizationTips?.length) parts.push(`**Optimizations:**\n${a.optimizationTips.map((o) => `- ${o}`).join('\n')}`);
    if (a.correctedCode) parts.push(`\`\`\`${data.language || 'python'}\n${a.correctedCode}\n\`\`\``);
    return parts.join('\n\n');
  }

  if (toolId === 'generate_progressive_hints') {
    const hints = data.hints || [];
    if (!hints.length) return 'No hints generated.';
    return [
      `### Progressive Hints (${data.hintLevel || 1}/${data.totalHints || hints.length})`,
      ...hints.map((h, i) => `${i + 1}. ${h}`),
    ].join('\n\n');
  }

  if (toolId === 'validate_solution') {
    return [
      `### Solution Validation (${data.language || 'python'})`,
      `**Execution Status:** \`${data.executionStatus || 'unknown'}\` (Executed: \`${Boolean(data.executed)}\`)`,
      data.message ? `**Details:** ${data.message}` : '',
      data.passedCount !== undefined ? `**Test Cases:** ${data.passedCount}/${data.totalCount} passed` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return `\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``;
}

function readImageAsAttachment(file) {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Only PNG, JPEG, or WEBP images are supported.'));
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      reject(new Error('Image must be smaller than 2.5 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      resolve({
        mimeType: file.type,
        fileName: file.name || 'diagram.png',
        dataBase64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
        previewUrl: dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(file);
  });
}

/**
 * One chat field kept in the shared chat session (src/utils/chatSession.js) instead of this component, so it
 * survives switching pages. Works like useState, including functional updates.
 */
function useChatField(userKey, field) {
  const value = useSyncExternalStore(chatSessions.subscribe, () => chatSessions.get(userKey)[field]);
  const setValue = useCallback((next) => chatSessions.set(userKey, field, next), [userKey, field]);
  return [value, setValue];
}

export default function GeminiChatView({ initialPrompt = '', onConsumeInitialPrompt = null, user = null, onOpenAuth = null, onUpgradeRequired = null }) {
  const userKey = user?.id || user?.email || 'guest';
  const [threadId, setThreadId] = useChatField(userKey, 'threadId');
  const [conversations, setConversations] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [messages, setMessages] = useChatField(userKey, 'messages');
  const [inputQuery, setInputQuery] = useChatField(userKey, 'inputQuery');
  const [submittedCode, setSubmittedCode] = useState('');
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [language, setLanguage] = useChatField(userKey, 'language');
  const [hintMode, setHintMode] = useChatField(userKey, 'hintMode');
  const [isStreaming, setIsStreaming] = useChatField(userKey, 'isStreaming');
  const [streamStage, setStreamStage] = useChatField(userKey, 'streamStage');
  const [streamingText, setStreamingText] = useChatField(userKey, 'streamingText');
  const [attachedImage, setAttachedImage] = useState(null);
  const [learnerMemory, setLearnerMemory] = useState(null);
  const [selectedTool, setSelectedTool] = useState('auto');
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [expandedSourcesIdx, setExpandedSourcesIdx] = useState(null);
  const messagesEndRef = useRef(null);
  const imageInputRef = useRef(null);
  const toolsPopoverRef = useRef(null);

  useEffect(() => {
    if (!toolsMenuOpen) return undefined;
    const onDocClick = (evt) => {
      if (toolsPopoverRef.current && !toolsPopoverRef.current.contains(evt.target)) {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [toolsMenuOpen]);

  const loadLearnerMemory = useCallback(async () => {
    if (!user) {
      setLearnerMemory(null);
      return;
    }
    try {
      const data = await getLearnerMemoryRequest();
      setLearnerMemory(data);
    } catch {
      // non-fatal
    }
  }, [user]);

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
    loadLearnerMemory();
  }, [loadConversations, loadLearnerMemory]);

  // Coming back after a reload: the last question may have no reply here while the server finished and saved
  // it. Fetch the thread (a few times, a reply can still be in progress) and take the server's copy if longer.
  useEffect(() => {
    if (!user || isStreaming || !awaitingReply(messages)) return undefined;
    let cancelled = false;
    let tries = 0;
    const check = async () => {
      tries += 1;
      try {
        const data = await getConversationRequest(threadId);
        if (cancelled) return;
        const merged = mergeServerTurns(chatSessions.get(userKey).messages, data.turns || []);
        if (merged) {
          setMessages(merged);
          return;
        }
      } catch {
        // thread not saved yet, or offline
      }
      if (!cancelled && tries < 6) timer = setTimeout(check, 5000);
    };
    let timer = setTimeout(check, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // Only on opening the page / switching user: not on every message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey]);

  useEffect(() => {
    if (initialPrompt) {
      setInputQuery(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming, streamingText]);

  const handleNewChat = async () => {
    const freshId = newThreadId();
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
        setThreadId(newThreadId());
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

  const handleImageFileSelected = async (file) => {
    if (!file) return;
    try {
      const att = await readImageAsAttachment(file);
      setAttachedImage(att);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err.message, blocked: true, citations: [] },
      ]);
    }
  };

  const handlePaste = async (e) => {
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await handleImageFileSelected(file);
          return;
        }
      }
    }
  };

  const handleMarkTopicReviewed = async (topic) => {
    try {
      await submitLearnerReviewRequest({ topic, quality: 4 });
      await loadLearnerMemory();
    } catch {
      // ignore
    }
  };

  const handleSendMessage = async (e, overridePrompt = null) => {
    if (e) e.preventDefault();
    const rawText = (overridePrompt || inputQuery).trim();
    if ((!rawText && !attachedImage) || isStreaming) return;

    const userText = rawText || 'Analyze this DSA diagram or problem screenshot and explain the optimal approach.';
    if (!overridePrompt) setInputQuery('');
    const attachedCode = showCodeBox ? submittedCode : '';
    const imageToSend = attachedImage;
    if (showCodeBox) {
      setSubmittedCode('');
      setShowCodeBox(false);
    }
    setAttachedImage(null);

    setMessages((prev) => [
      ...prev,
      {
        role: 'user',
        content: userText,
        code: attachedCode,
        imagePreviewUrl: imageToSend?.previewUrl || null,
        toolUsed: selectedTool !== 'auto' ? selectedTool : null,
      },
    ]);
    setIsStreaming(true);
    setStreamStage(selectedTool !== 'auto' ? `Running MCP Tool: ${selectedTool}` : 'Starting swarm...');
    setStreamingText('');
    setToolsMenuOpen(false);

    try {
      if (selectedTool !== 'auto') {
        let toolRes;
        const cleanKey = userText.toLowerCase().replace(/\s+/g, '-').slice(0, 80);
        if (selectedTool === 'query_dsa_knowledge_base') {
          toolRes = await authFetch('/api/v1/mcp/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: userText, topK: 5, mode: 'hybrid' }),
          });
        } else if (selectedTool === 'search_dsa_problems') {
          toolRes = await authFetch(`/api/v1/problems?q=${encodeURIComponent(userText)}`);
        } else if (selectedTool === 'get_problem_context') {
          toolRes = await authFetch(`/api/v1/problems/${encodeURIComponent(cleanKey)}`);
        } else if (selectedTool === 'analyze_algorithm_complexity' || selectedTool === 'analyze_code') {
          toolRes = await authFetch('/api/v1/mcp/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ codeOrDescription: attachedCode || userText, language }),
          });
        } else if (selectedTool === 'generate_progressive_hints') {
          const looksLikeKey = /^[a-z0-9-]+$/i.test(userText);
          toolRes = await authFetch('/api/v1/hints', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              problemKey: looksLikeKey ? userText : null,
              problemStatement: userText,
              hintLevel: 2,
              language,
            }),
          });
        } else {
          const looksLikeKey = /^[a-z0-9-]+$/i.test(userText);
          toolRes = await authFetch('/api/v1/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: attachedCode || userText,
              language,
              problemKey: attachedCode && looksLikeKey ? userText : null,
              execute: true,
            }),
          });
        }

        const toolData = await toolRes.json().catch(() => ({ error: `HTTP ${toolRes.status}` }));
        if (!toolRes.ok) {
          throw new Error(toolData.error || `Tool failed (${toolRes.status})`);
        }

        const formatted = formatMcpToolMarkdown(selectedTool, toolData);
        const toolCitations = (toolData.matches || toolData.relatedKnowledge || []).map((m) => ({
          citationId: m.citationId || m.id,
          title: m.title,
          heading: m.heading,
        }));
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: formatted,
            intent: `MCP:${selectedTool}`,
            toolUsed: selectedTool,
            citations: toolCitations,
            blocked: false,
          },
        ]);
        return;
      }

      const res = await authFetch('/api/v1/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: userText,
          submittedCode: attachedCode,
          language,
          hintMode,
          threadId,
          imageAttachment: imageToSend
            ? {
                mimeType: imageToSend.mimeType,
                dataBase64: imageToSend.dataBase64,
                fileName: imageToSend.fileName,
              }
            : null,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (['QUOTA_EXCEEDED', 'MESSAGE_TOO_LARGE', 'IMAGE_TOO_LARGE', 'UPGRADE_REQUIRED'].includes(errData.code)) {
          onUpgradeRequired?.(errData);
        }
        throw new Error(errData.error || `Request failed (${res.status})`);
      }

      const finalPayload = await readChatStream(res.body, {
        onToken: (delta) => setStreamingText((prev) => prev + delta),
        onProgress: (data) => {
          const label = NODE_LABELS[data.node] || data.node || 'Working';
          if (data.node === 'retrievalAgent' && typeof data.chunkCount === 'number') {
            setStreamStage(`${label} (${data.chunkCount} chunks)`);
          } else if (data.node === 'semanticCache' && data.hit) {
            setStreamStage(`Semantic Cache (${Math.round((data.similarity || 1) * 100)}%)`);
          } else {
            setStreamStage(data.label || label);
          }
        },
      });

      if (finalPayload) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: finalPayload.answer || 'No response produced.',
            intent: finalPayload.intent,
            citations: finalPayload.citations || [],
            cacheHit: finalPayload.cacheHit || null,
            cacheSimilarity: finalPayload.cacheSimilarity || null,
            blocked: finalPayload.guardrailReport?.allowed === false,
          },
        ]);
        loadConversations();
        loadLearnerMemory();
      }
    } catch (err) {
      const partial = String(err.partialText || '').trim();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: partial ? `${partial}\n\n> **${err.message}**` : err.message,
          blocked: true,
          citations: [],
        },
      ]);
    } finally {
      setIsStreaming(false);
      setStreamStage('');
      setStreamingText('');
    }
  };

  const firstName = user?.name ? user.name.split(' ')[0] : '';

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] text-[var(--text-primary)] overflow-hidden transition-colors duration-200 relative">
      {/* Mobile Drawer Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 top-14 z-20 bg-black/40 backdrop-blur-[1px] md:hidden"
        />
      )}

      {/* Collapsible History Drawer */}
      {sidebarOpen && (
        <aside className="fixed inset-y-0 top-14 left-0 z-30 w-72 shadow-2xl md:static md:top-auto md:inset-y-auto md:w-64 lg:w-72 md:shadow-none shrink-0 glass-strong md:border-y-0 md:border-l-0 md:shadow-none flex flex-col">
          <div className="p-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                handleNewChat();
                if (typeof window !== 'undefined' && window.innerWidth < 768) setSidebarOpen(false);
              }}
              className="flex-1 py-2.5 px-3.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4 text-[var(--text-secondary)]" />
              New thread
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close threads drawer"
              className="p-2 rounded-full hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] md:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
            {!user ? (
              <div className="p-3 m-1 rounded-2xl bg-[var(--bg-elevated)] text-xs text-[var(--text-secondary)] space-y-2">
                <p>Sign in to save threads.</p>
                {onOpenAuth && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="text-[var(--primary-link)] hover:underline font-semibold"
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="text-[var(--text-primary)] hover:underline font-medium"
                    >
                      Sign up
                    </button>
                  </div>
                )}
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[var(--text-muted)]">No saved threads</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => {
                    handleLoadThread(c.id);
                    if (typeof window !== 'undefined' && window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  className={`group flex items-center justify-between gap-1 px-3 py-2 rounded-full text-xs cursor-pointer transition-colors ${
                    c.id === threadId
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="truncate">{c.title || 'New thread'}</span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteThread(e, c.id)}
                    title="Delete thread"
                    className="p-1 rounded-full opacity-0 group-hover:opacity-100 hover:bg-black/10 transition-opacity shrink-0"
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
        <PageHolidayTrack page="chat" />
        <div className="shrink-0 px-3 sm:px-4 pt-2.5 pb-1 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="Toggle threads"
            aria-label="Toggle threads"
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleNewChat}
              title="New thread"
              aria-label="New thread"
              className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 sm:px-6">
          {messages.length === 0 ? (
            <div className="h-full max-w-2xl xl:max-w-3xl mx-auto flex flex-col items-center justify-center text-center pb-6 sm:pb-10 gap-3 sm:gap-4">
              <div className="scale-90 sm:scale-100">
                <Holiday3DScene variant="hero" />
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight text-[var(--text-primary)] px-2">
                {firstName ? `Welcome back, ${firstName}` : 'Algorithmic clarity.'}
              </h1>

              {user && learnerMemory && (learnerMemory.dueReviews?.length > 0 || learnerMemory.weakTopics?.length > 0) && (
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-xl">
                  {(learnerMemory.dueReviews?.length ? learnerMemory.dueReviews : learnerMemory.weakTopics)
                    .slice(0, 3)
                    .map((item) => (
                      <div
                        key={item.topic}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs"
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            handleSendMessage(
                              e,
                              `Give me a progressive spaced-repetition practice problem on ${item.topic} targeting my past mistakes.`
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-[var(--text-primary)] hover:text-[var(--primary-link)]"
                        >
                          <RotateCw className="w-3 h-3 text-[var(--primary-link)]" />
                          <span>Review {item.topic}</span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {Math.round(Number(item.accuracy || 0) * 100)}%
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMarkTopicReviewed(item.topic)}
                          title="Mark reviewed"
                          className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--primary)]"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto py-4 sm:py-6 space-y-6 sm:space-y-7">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'user' ? (
                    <div className="max-w-[88%] sm:max-w-[80%] space-y-2">
                      {m.imagePreviewUrl && (
                        <img
                          src={m.imagePreviewUrl}
                          alt="Attached DSA diagram"
                          className="max-h-48 rounded-2xl border border-[var(--border-subtle)] ml-auto object-contain bg-[var(--bg-surface)]"
                        />
                      )}
                      <div className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap shadow-2xs">
                        {m.content}
                      </div>
                      {m.code && (
                        <pre className="p-3 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--primary)] overflow-x-auto">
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

                        {(m.citations?.length > 0 || m.cacheHit === 'semantic' || m.toolUsed) && (
                          <div className="pt-1 flex flex-wrap items-center gap-3">
                            {m.toolUsed && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--primary-link)] font-medium">
                                MCP: {m.toolUsed}
                              </span>
                            )}
                            {m.cacheHit === 'semantic' && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] text-[var(--primary-link)] font-medium">
                                Semantic cache ({Math.round((m.cacheSimilarity || 0.95) * 100)}%)
                              </span>
                            )}
                            {m.citations?.length > 0 && (
                              <div>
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
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isStreaming && (
                <div className="flex items-start gap-3.5 max-w-full w-full">
                  <BrandLogo size={26} className="shrink-0 mt-0.5 animate-pulse" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--primary-link)] font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-red)] dark:bg-[#80C9CB] animate-ping" />
                      <span>{streamStage || 'Thinking...'}</span>
                    </div>
                    {streamingText && <MarkdownRenderer content={streamingText} />}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Minimal Composer with Settled Arctic Snow Deposit Cap */}
        <div className="px-3 sm:px-6 pb-4 sm:pb-7 pt-1.5 relative z-10">
          <div className="max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto relative">
            {/* Organic Snow Deposit Ridge resting cleanly on top of composer */}
            <svg
              aria-hidden="true"
              viewBox="0 0 800 16"
              preserveAspectRatio="none"
              className="pointer-events-none block w-[calc(100%-2.25rem)] mx-auto h-3 -mb-px"
            >
              <path
                d="M0,16 Q25,8 62,12 T140,10 T225,12 T310,9 T405,12 T500,10 T595,12 T685,9 T755,12 T800,16 Z"
                fill="currentColor"
                className="text-[#E6EFE9] dark:text-[#DFECF0]"
              />
              {/* Tiny embedded festive pine & ornament artifact along right snow ridge */}
              <g transform="translate(742, 0)" opacity="0.95">
                <polygon points="5,0 1,9 9,9" className="fill-[#25734E] dark:fill-[#4FA89C]" />
                <circle cx="5" cy="0" r="1.3" className="fill-[#D9B15A] dark:fill-[#E6C77A]" />
              </g>
              <circle cx="760" cy="7.5" r="2.2" className="fill-[#DF6B74] dark:fill-[#DF7E84]" />
            </svg>

            <form
              onSubmit={handleSendMessage}
              className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[var(--primary)] px-4 py-3 transition-all shadow-sm"
            >
            {showCodeBox && (
              <textarea aria-label="Code to analyze"
                value={submittedCode}
                onChange={(e) => setSubmittedCode(e.target.value)}
                rows={4}
                placeholder={`Paste ${language} code...`}
                className="w-full mb-2.5 p-3 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--primary)] focus:outline-none focus:border-[var(--primary)]"
              />
            )}

            {attachedImage && (
              <div className="mb-2.5 inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <img
                  src={attachedImage.previewUrl}
                  alt={attachedImage.fileName}
                  className="w-10 h-10 rounded-xl object-cover"
                />
                <span className="text-[11px] font-medium truncate max-w-[160px]">{attachedImage.fileName}</span>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="p-1 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
                  title="Remove image"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <input aria-label="Message"
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onPaste={handlePaste}
              placeholder={
                MCP_CHAT_TOOLS.find((t) => t.id === selectedTool)?.placeholder ||
                'Ask anything, paste code, or drop a whiteboard/graph image...'
              }
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none px-1 py-1"
            />

            <div className="mt-2.5 flex items-end sm:items-center justify-between gap-2">
              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1 sm:gap-1.5 relative" ref={toolsPopoverRef}>
                <input aria-label="Attach an image"
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleImageFileSelected(file);
                  }}
                  className="hidden"
                />

                <select aria-label="Answer language"
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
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
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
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
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <Code2 className="w-3 h-3" />
                  Code
                </button>

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    attachedImage
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                  title="Attach problem screenshot or whiteboard diagram"
                >
                  <ImagePlus className="w-3 h-3" />
                  Image
                </button>

                {/* Gemini-style In-Chat MCP Tools Selector */}
                <button
                  type="button"
                  onClick={() => setToolsMenuOpen(!toolsMenuOpen)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 transition-colors ${
                    selectedTool !== 'auto'
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                  title="Select MCP plugin tool"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{selectedTool === 'auto' ? 'Tools' : selectedTool}</span>
                </button>

                {selectedTool !== 'auto' && (
                  <button
                    type="button"
                    onClick={() => setSelectedTool('auto')}
                    title="Reset to Auto (Full Swarm)"
                    className="p-1 rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}

                {toolsMenuOpen && (
                  <div className="absolute bottom-10 left-0 z-30 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-2xl glass-strong shadow-xl p-1.5 space-y-0.5">
                    <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      MCP Plugin Tools
                    </div>
                    {MCP_CHAT_TOOLS.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setSelectedTool(tool.id);
                          setToolsMenuOpen(false);
                          if ((tool.id === 'analyze_code' || tool.id === 'validate_solution') && !showCodeBox) {
                            setShowCodeBox(true);
                          }
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-start justify-between gap-2 ${
                          selectedTool === tool.id
                            ? 'bg-[var(--primary-soft)] text-[var(--text-primary)]'
                            : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{tool.label}</div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">{tool.desc}</div>
                        </div>
                        {selectedTool === tool.id && <Check className="w-3.5 h-3.5 text-[var(--primary-link)] shrink-0 mt-0.5" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isStreaming || (!inputQuery.trim() && !attachedImage)}
                className="w-8 h-8 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90 disabled:opacity-30 shadow-xs flex items-center justify-center transition-opacity shrink-0"
                title="Send"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
