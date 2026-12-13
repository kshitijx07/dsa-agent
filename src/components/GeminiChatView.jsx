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
  ImagePlus,
  X,
  RotateCw,
  Check,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import {
  buildAuthHeaders,
  listConversationsRequest,
  createConversationRequest,
  getConversationRequest,
  updateConversationRequest,
  deleteConversationRequest,
  getLearnerMemoryRequest,
  submitLearnerReviewRequest,
} from '../utils/apiClient';
import MarkdownRenderer from './MarkdownRenderer';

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
  const [streamStage, setStreamStage] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [attachedImage, setAttachedImage] = useState(null);
  const [learnerMemory, setLearnerMemory] = useState(null);
  const [expandedSourcesIdx, setExpandedSourcesIdx] = useState(null);
  const messagesEndRef = useRef(null);
  const imageInputRef = useRef(null);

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

  useEffect(() => {
    if (initialPrompt) setInputQuery(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming, streamingText]);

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
      },
    ]);
    setIsStreaming(true);
    setStreamStage('Starting swarm...');
    setStreamingText('');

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

          if (eventName === 'agent_progress') {
            const label = NODE_LABELS[data.node] || data.node || 'Working';
            if (data.node === 'retrievalAgent' && typeof data.chunkCount === 'number') {
              setStreamStage(`${label} (${data.chunkCount} chunks)`);
            } else if (data.node === 'semanticCache' && data.hit) {
              setStreamStage(`Semantic Cache (${Math.round((data.similarity || 1) * 100)}%)`);
            } else {
              setStreamStage(data.label || label);
            }
          } else if (eventName === 'token') {
            setStreamingText((prev) => prev + (data.delta || ''));
          } else if (eventName === 'complete') {
            finalPayload = data;
          } else if (eventName === 'error') {
            throw new Error(data.error || 'Stream error');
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
            cacheHit: finalPayload.cacheHit || null,
            cacheSimilarity: finalPayload.cacheSimilarity || null,
            blocked: finalPayload.guardrailReport?.allowed === false,
          },
        ]);
        loadConversations();
        loadLearnerMemory();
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
      setStreamStage('');
      setStreamingText('');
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
              className="w-full py-2.5 px-3.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4 text-[var(--text-secondary)]" />
              New thread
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
                  onClick={() => handleLoadThread(c.id)}
                  className={`group flex items-center justify-between gap-1 px-3 py-2 rounded-full text-xs cursor-pointer transition-colors ${
                    c.id === threadId
                      ? 'bg-[#80C9CB] text-[#162122] font-semibold'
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
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="Toggle threads"
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleNewChat}
              title="New thread"
              className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6">
          {messages.length === 0 ? (
            <div className="h-full max-w-2xl mx-auto flex flex-col items-center justify-center text-center pb-10 gap-5">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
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
                          className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[#80C9CB]"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-3xl mx-auto py-8 space-y-7">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'user' ? (
                    <div className="max-w-[82%] space-y-2">
                      {m.imagePreviewUrl && (
                        <img
                          src={m.imagePreviewUrl}
                          alt="Attached DSA diagram"
                          className="max-h-48 rounded-2xl border border-[var(--border-subtle)] ml-auto object-contain bg-[var(--bg-surface)]"
                        />
                      )}
                      <div className="px-5 py-3 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap shadow-2xs">
                        {m.content}
                      </div>
                      {m.code && (
                        <pre className="p-3 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] text-xs font-mono text-[#80C9CB] overflow-x-auto">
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

                        {(m.citations?.length > 0 || m.cacheHit === 'semantic') && (
                          <div className="pt-1 flex flex-wrap items-center gap-3">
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
                      <span className="w-1.5 h-1.5 rounded-full bg-[#80C9CB] animate-ping" />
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

        {/* Minimal Composer */}
        <div className="px-4 sm:px-6 pb-5 pt-2">
          <form
            onSubmit={handleSendMessage}
            className="max-w-3xl mx-auto rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[#80C9CB] px-4 py-3 transition-all shadow-sm"
          >
            {showCodeBox && (
              <textarea
                value={submittedCode}
                onChange={(e) => setSubmittedCode(e.target.value)}
                rows={4}
                placeholder={`Paste ${language} code...`}
                className="w-full mb-2.5 p-3 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] font-mono text-xs text-[#80C9CB] focus:outline-none focus:border-[#80C9CB]"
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

            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onPaste={handlePaste}
              placeholder="Ask anything, paste code, or drop a whiteboard/graph image..."
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none px-1 py-1"
            />

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <input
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

                <select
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
                      ? 'bg-[#80C9CB] text-[#162122]'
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
                      ? 'bg-[#80C9CB] text-[#162122]'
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
                      ? 'bg-[#80C9CB] text-[#162122]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                  title="Attach problem screenshot or whiteboard diagram"
                >
                  <ImagePlus className="w-3 h-3" />
                  Image
                </button>
              </div>

              <button
                type="submit"
                disabled={isStreaming || (!inputQuery.trim() && !attachedImage)}
                className="w-8 h-8 rounded-full bg-[#80C9CB] text-[#162122] hover:opacity-90 disabled:opacity-35 flex items-center justify-center transition-opacity shrink-0"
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
