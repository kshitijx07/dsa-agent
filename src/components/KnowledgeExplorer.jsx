import React, { useState, useEffect, useRef } from 'react';
import {
  FileUp,
  Lock,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import PinterestCard from './PinterestCard';
import {
  listNotesRequest,
  uploadNoteRequest,
  deleteNoteRequest,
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
  onRefreshStats,
  onAskTopic,
}) {
  // User-Scoped Private Notes ("Bring Your Own Notes") RAG State
  const [privateNotes, setPrivateNotes] = useState([]);
  const [noteUploading, setNoteUploading] = useState(false);
  const [noteError, setNoteError] = useState('');
  const noteFileInputRef = useRef(null);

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
      onRefreshStats?.();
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
      onRefreshStats?.();
    } catch (err) {
      setNoteError(err.message || 'Could not remove note.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5 text-[var(--text-primary)]">
      {/* User-Scoped Bring Your Own Notes (Private RAG) */}
      <div className="surface-card rounded-2xl p-5 space-y-3 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--primary-link)]" />
            <span className="text-sm font-semibold">My Study Notes (Private RAG)</span>
            <span className="text-[11px] text-[var(--text-muted)]">PDF, Markdown, C++, Python, Java, JS</span>
          </div>

          {user ? (
            <div>
              <input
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
                className="px-4 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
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
                className="px-3.5 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold hover:opacity-90"
              >
                Sign in to Upload
              </button>
            )
          )}
        </div>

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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {privateNotes.map((note) => (
              <div
                key={note.id || note.externalId}
                className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{note.title}</div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)]">
                    {note.language || 'note'} • {note.chunkCount || 0} chunks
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
  );
}
