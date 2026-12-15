import React, { useState, useEffect, useRef } from 'react';
import {
  FileUp,
  Lock,
  Trash2,
  MessageSquare,
  GitBranch,
  Zap,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import PinterestCard from './PinterestCard';
import { PageHolidayTrack } from './Holiday3DScene';
import {
  listNotesRequest,
  uploadNoteRequest,
  deleteNoteRequest,
  syncGitHubRepoRequest,
  generateMicroQuizRequest,
  submitLearnerReviewRequest,
} from '../utils/apiClient';

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export default function KnowledgeExplorer({
  cards = [],
  user = null,
  onOpenAuth,
  onSelectCard,
  onAnalyzeCode,
  onAskTopic,
}) {
  // User-Scoped Private Notes ("Bring Your Own Notes") RAG State
  const [privateNotes, setPrivateNotes] = useState([]);
  const [noteUploading, setNoteUploading] = useState(false);
  const [noteError, setNoteError] = useState('');
  const noteFileInputRef = useRef(null);

  // GitHub Repo Connector State
  const [ghOpen, setGhOpen] = useState(false);
  const [ghUrl, setGhUrl] = useState('');
  const [ghSyncing, setGhSyncing] = useState(false);

  // RAG-Generated Micro-Quiz Drill State
  const [quizTopic, setQuizTopic] = useState('');
  const [quizData, setQuizData] = useState(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizAnswerIdx, setQuizAnswerIdx] = useState(null);

  const loadPersonalNotes = async () => {
    if (!user) {
      setPrivateNotes([]);
      return;
    }
    try {
      const data = await listNotesRequest();
      setPrivateNotes(data.notes || []);
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadPersonalNotes();
  }, [user]);

  const handleUploadPersonalNote = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setNoteError('File size must be under 2.5 MB.');
      return;
    }
    setNoteUploading(true);
    setNoteError('');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const payload = { fileName: file.name, title: file.name };
      if (ext === 'pdf') {
        payload.contentBase64 = await readFileAsBase64(file);
      } else {
        payload.contentText = await file.text();
      }
      await uploadNoteRequest(payload);
      await loadPersonalNotes();
    } catch (err) {
      setNoteError(err.message || 'Note upload failed.');
    } finally {
      setNoteUploading(false);
    }
  };

  const handleDeletePersonalNote = async (documentId) => {
    try {
      await deleteNoteRequest(documentId);
      setPrivateNotes((prev) => prev.filter((n) => n.id !== documentId));
    } catch (err) {
      setNoteError(err.message || 'Could not remove note.');
    }
  };

  const handleSyncGitHubRepo = async (e) => {
    e.preventDefault();
    if (!ghUrl.trim()) return;
    setGhSyncing(true);
    setNoteError('');
    try {
      await syncGitHubRepoRequest({ repoUrl: ghUrl.trim(), limit: 8 });
      setGhUrl('');
      setGhOpen(false);
      await loadPersonalNotes();
    } catch (err) {
      setNoteError(err.message || 'GitHub repository sync failed.');
    } finally {
      setGhSyncing(false);
    }
  };

  const handleGenerateMicroQuiz = async () => {
    setQuizLoading(true);
    setQuizAnswerIdx(null);
    setNoteError('');
    try {
      const res = await generateMicroQuizRequest(quizTopic.trim());
      setQuizData(res.quiz || null);
    } catch (err) {
      setNoteError(err.message || 'Could not generate quiz drill.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSelectQuizOption = async (optIdx) => {
    if (quizAnswerIdx !== null || !quizData) return;
    setQuizAnswerIdx(optIdx);
    if (user && quizData.topic) {
      try {
        await submitLearnerReviewRequest({
          topic: quizData.topic,
          quality: optIdx === quizData.correctIndex ? 5 : 2,
        });
      } catch {
        // non-fatal
      }
    }
  };

  return (
    <>
      <PageHolidayTrack page="knowledge" />
      <div className="w-full max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 pt-5 sm:pt-8 md:pt-11 pb-12 sm:pb-14 space-y-4 sm:space-y-5 text-[var(--text-primary)] relative z-10">
      {/* User-Scoped Bring Your Own Notes (Private RAG) */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
            <span className="text-sm font-semibold">My Study Notes (Private RAG)</span>
            <span className="text-[11px] text-[var(--text-muted)]">PDF, Markdown, C++, Python, Java, JS</span>
          </div>

          {user ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setGhOpen(!ghOpen)}
                className="px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--primary)] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5 text-[var(--primary-link)]" />
                GitHub Repo
              </button>
              <input aria-label="Upload a note file"
                ref={noteFileInputRef}
                type="file"
                accept=".pdf,.md,.txt,.cpp,.cc,.h,.py,.java,.js,.ts"
                onChange={handleUploadPersonalNote}
                className="hidden"
              />
              <button
                type="button"
                disabled={noteUploading}
                onClick={() => noteFileInputRef.current?.click()}
                className="px-4 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
              >
                <FileUp className="w-3.5 h-3.5" />
                {noteUploading ? 'Indexing...' : 'Upload Note'}
              </button>
            </div>
          ) : (
            onOpenAuth && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-3.5 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90"
              >
                Sign in to Upload
              </button>
            )
          )}
        </div>

        {ghOpen && user && (
          <form onSubmit={handleSyncGitHubRepo} className="flex flex-col sm:flex-row gap-2 pt-1">
            <input aria-label="GitHub repository URL"
              type="url"
              required
              value={ghUrl}
              onChange={(e) => setGhUrl(e.target.value)}
              placeholder="https://github.com/username/dsa-solutions"
              className="flex-1 px-3.5 py-2 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={ghSyncing}
              className="px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90 shrink-0"
            >
              {ghSyncing ? 'Syncing...' : 'Sync Public Repo'}
            </button>
          </form>
        )}

        {noteError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
            {noteError}
          </div>
        )}

        {user && privateNotes.length === 0 && !noteUploading && (
          <p className="text-xs text-[var(--text-secondary)]">
            Upload your personal cheat sheets or templates. They are indexed strictly under your account and queried automatically alongside the shared DSA corpus.
          </p>
        )}

        {privateNotes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5">
            {privateNotes.map((note) => (
              <div
                key={note.id || note.externalId}
                className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{note.title}</div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)]">
                    {note.docType === 'lesson'
                      ? 'saved lesson'
                      : note.docType === 'submission'
                        ? 'past solution'
                        : note.docType === 'attempt'
                          ? 'coached attempt (mistake memory)'
                          : note.language || 'note'}{' '}
                    •{' '}
                    {note.chunkCount || 0} chunks
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onAskTopic && (
                    <button
                      type="button"
                      onClick={() => onAskTopic(`Summarize key points and templates from my study note "${note.title}"`)}
                      title="Ask about this note"
                      className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--primary-link)]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeletePersonalNote(note.id || note.externalId)}
                    title="Remove note"
                    className="p-1.5 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Spaced-Repetition RAG Micro-Quiz & Bug-Hunt Drill */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Zap className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
            <span className="text-sm font-semibold">Daily RAG Drill</span>
            <span className="text-[11px] text-[var(--text-muted)]">Spaced-repetition quiz from indexed docs</span>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
            <input aria-label="Quiz topic"
              type="text"
              value={quizTopic}
              onChange={(e) => setQuizTopic(e.target.value)}
              placeholder="Auto (due topic) or enter e.g. graphs..."
              className="px-3.5 py-1.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs flex-1 sm:flex-initial sm:w-64 min-w-0 focus:outline-none focus:border-[var(--primary)]"
            />
            <button
              type="button"
              onClick={handleGenerateMicroQuiz}
              disabled={quizLoading}
              className="px-4 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90 shrink-0"
            >
              {quizLoading ? 'Generating...' : 'Generate Drill'}
            </button>
          </div>
        </div>

        {quizData && (
          <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--primary-link)]">
              <span>Topic: {quizData.topic}</span>
              <span>{quizData.questionType === 'bug_hunt' ? 'Bug Hunt' : 'Concept Check'}</span>
            </div>
            <div className="text-xs font-medium text-[var(--text-primary)]">{quizData.prompt}</div>

            {quizData.codeSnippet && (
              <pre className="p-3 rounded-xl bg-[var(--code-bg)] border border-[var(--border-subtle)] text-xs font-mono text-[#EEF2F2] overflow-x-auto">
                {quizData.codeSnippet}
              </pre>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {(quizData.options || []).map((opt, idx) => {
                const answered = quizAnswerIdx !== null;
                const isCorrect = idx === quizData.correctIndex;
                const isPicked = idx === quizAnswerIdx;
                let cls = 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--primary)]';
                if (answered && isCorrect) cls = 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-300';
                else if (answered && isPicked && !isCorrect) cls = 'bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-300';

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => handleSelectQuizOption(idx)}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-colors flex items-center justify-between gap-2 ${cls}`}
                  >
                    <span>{opt}</span>
                    {answered && isCorrect && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    {answered && isPicked && !isCorrect && <XCircle className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {quizAnswerIdx !== null && (
              <div className="text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
                {quizData.explanation}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Knowledge Cards */}
      <div className="masonry-grid">
        {cards.map((card) => (
          <PinterestCard
            key={card.id}
            card={card}
            onSelectCard={onSelectCard}
            onAnalyzeCode={(snippet) => onAnalyzeCode?.(snippet)}
            onAskAboutTopic={onAskTopic}
          />
        ))}
      </div>
      </div>
    </>
  );
}
