import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  FileText,
  Keyboard,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  INSCRIPT_KEYMAP,
  KEY_GUIDE_ROWS,
  mapKeyToHindiChar,
  REMINGTON_KEYMAP,
} from '../data/hindiTypingContent';
import { decryptNoteContent, encryptNoteContent } from '../lib/noteCrypto';
import type { NotepadLanguageMode, SavedNote } from '../types/game';

const NOTES_STORAGE_KEY = 'typekaro_notepad_notes_v1';

const LANGUAGE_MODES: { id: NotepadLanguageMode; label: string; short: string; hint: string }[] = [
  { id: 'english', label: 'English', short: 'EN', hint: 'Standard English typing' },
  { id: 'inscript', label: 'Hindi · Inscript', short: 'HI', hint: 'BIS Mangal Unicode layout' },
  {
    id: 'remington',
    label: 'Hindi · Remington',
    short: 'HI',
    hint: 'Remington Gail (type f before consonant for ि)',
  },
  { id: 'system', label: 'System IME', short: 'IME', hint: 'Use OS Hindi / English keyboard' },
];

function loadSavedNotes(): SavedNote[] {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as SavedNote[];
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function persistNotes(notes: SavedNote[]): void {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota errors
  }
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function formatDateLabel(ms: number): string {
  try {
    const date = new Date(ms);
    return date.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function sanitizeFileName(title: string): string {
  const clean = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return clean || 'TypeKaro_Note';
}

export const NotepadView: React.FC = () => {
  const [notes, setNotes] = useState<SavedNote[]>(() => loadSavedNotes());
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState('Untitled Note');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState<NotepadLanguageMode>('english');
  const [pendingChhotiI, setPendingChhotiI] = useState(false);
  const [showKeyGuide, setShowKeyGuide] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Unlock state for password-protected notes
  const [lockedNotePending, setLockedNotePending] = useState<SavedNote | null>(null);
  const [activeNotePassword, setActiveNotePassword] = useState<string | null>(null);
  const [unlockInput, setUnlockInput] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);

  // Save modal state (optional password protection)
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [lockChoice, setLockChoice] = useState<'none' | 'keep' | 'new'>('none');
  const [savePassword, setSavePassword] = useState('');
  const [savePasswordConfirm, setSavePasswordConfirm] = useState('');
  const [showSavePassword, setShowSavePassword] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  // Inline delete confirmation & password-verified delete modal
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteLockedTarget, setDeleteLockedTarget] = useState<SavedNote | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const editorSectionRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStatusMessage(null), 2600);
  };

  const activeSavedNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...notes].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    if (!q) return sorted;
    return sorted.filter((n) => n.title.toLowerCase().includes(q));
  }, [notes, searchQuery]);

  const wordCount = useMemo(() => countWords(content), [content]);
  const isHindiFont = mode === 'inscript' || mode === 'remington' || mode === 'system';

  const insertAtCursor = (insertText: string) => {
    const el = editorRef.current;
    if (!el) {
      setContent((prev) => prev + insertText);
      setIsDirty(true);
      return;
    }

    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const next = `${content.slice(0, start)}${insertText}${content.slice(end)}`;
    const nextCaret = start + insertText.length;

    setContent(next);
    setIsDirty(true);

    window.requestAnimationFrame(() => {
      if (editorRef.current) {
        editorRef.current.selectionStart = nextCaret;
        editorRef.current.selectionEnd = nextCaret;
      }
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      insertAtCursor('    ');
      return;
    }

    if (mode !== 'inscript' && mode !== 'remington') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Backspace' && pendingChhotiI) {
      e.preventDefault();
      setPendingChhotiI(false);
      return;
    }

    if (e.key === ' ' || e.key === 'Enter' || e.key.length !== 1) {
      if ((e.key === ' ' || e.key === 'Enter') && pendingChhotiI) {
        e.preventDefault();
        setPendingChhotiI(false);
        insertAtCursor(`ि${e.key === 'Enter' ? '\n' : ' '}`);
      }
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      const prefix = pendingChhotiI ? 'ि' : '';
      setPendingChhotiI(false);
      insertAtCursor(`${prefix}${e.key}`);
      return;
    }

    // Remington Gail smart chhoti-i (ि) pre-consonant reordering
    if (mode === 'remington' && e.key === 'f') {
      e.preventDefault();
      setPendingChhotiI(true);
      return;
    }

    const mapped = mapKeyToHindiChar(e.key, mode);
    if (mapped !== null) {
      e.preventDefault();
      if (pendingChhotiI) {
        setPendingChhotiI(false);
        insertAtCursor(`${mapped}ि`);
      } else {
        insertAtCursor(mapped);
      }
    }
  };

  const handleNewNote = () => {
    setActiveNoteId(null);
    setLockedNotePending(null);
    setActiveNotePassword(null);
    setTitle('Untitled Note');
    setContent('');
    setPendingChhotiI(false);
    setIsDirty(false);
    setUnlockInput('');
    setUnlockError(null);
    editorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => editorRef.current?.focus(), 30);
  };

  const handleSelectNote = (note: SavedNote) => {
    setDeleteConfirmId(null);
    setPendingChhotiI(false);
    setUnlockError(null);
    setUnlockInput('');

    if (note.locked && note.encrypted) {
      setActiveNoteId(note.id);
      setLockedNotePending(note);
      setActiveNotePassword(null);
      setTitle(note.title);
      setContent('');
      setMode(note.mode);
      setIsDirty(false);
      editorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setLockedNotePending(null);
    setActiveNotePassword(null);
    setActiveNoteId(note.id);
    setTitle(note.title);
    setContent(note.content || '');
    setMode(note.mode);
    setIsDirty(false);
    editorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => editorRef.current?.focus(), 30);
  };

  const handleUnlockNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockedNotePending?.encrypted) return;
    if (!unlockInput) {
      setUnlockError('Enter your password to unlock this note.');
      return;
    }

    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const decrypted = await decryptNoteContent(lockedNotePending.encrypted, unlockInput);
      setContent(decrypted);
      setTitle(lockedNotePending.title);
      setMode(lockedNotePending.mode);
      setActiveNoteId(lockedNotePending.id);
      setActiveNotePassword(unlockInput);
      setLockedNotePending(null);
      setUnlockInput('');
      setIsDirty(false);
      flashStatus('Note unlocked');
      window.setTimeout(() => editorRef.current?.focus(), 30);
    } catch {
      setUnlockError('Wrong password. Please try again.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleRelockCurrentNote = () => {
    if (!activeSavedNote || !activeSavedNote.locked || !activeSavedNote.encrypted) return;
    setLockedNotePending(activeSavedNote);
    setContent('');
    setActiveNotePassword(null);
    setIsDirty(false);
    setUnlockInput('');
    setUnlockError(null);
    flashStatus('Note locked');
  };

  const openSaveDialog = () => {
    setSaveTitle(title.trim() || 'Untitled Note');
    setSaveError(null);
    setSavePassword('');
    setSavePasswordConfirm('');
    setShowSavePassword(false);
    if (activeSavedNote?.locked && activeNotePassword) {
      setLockChoice('keep');
    } else {
      setLockChoice('none');
    }
    setSaveModalOpen(true);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = saveTitle.trim() || 'Untitled Note';
    const textToSave = pendingChhotiI ? `${content}ि` : content;

    let passwordToUse: string | null = null;
    if (lockChoice === 'keep' && activeNotePassword) {
      passwordToUse = activeNotePassword;
    } else if (lockChoice === 'new') {
      if (savePassword.length < 1) {
        setSaveError('Please enter a password or choose "No Password".');
        return;
      }
      if (savePassword !== savePasswordConfirm) {
        setSaveError('Passwords do not match.');
        return;
      }
      passwordToUse = savePassword;
    }

    setSaveBusy(true);
    setSaveError(null);
    try {
      const id = activeNoteId || `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const updatedAtMs = Date.now();
      const words = countWords(textToSave);
      const chars = textToSave.length;

      let record: SavedNote;
      if (passwordToUse) {
        const encrypted = await encryptNoteContent(textToSave, passwordToUse);
        record = {
          id,
          title: cleanTitle,
          mode,
          locked: true,
          encrypted,
          wordCount: words,
          charCount: chars,
          updatedAtMs,
        };
      } else {
        record = {
          id,
          title: cleanTitle,
          mode,
          locked: false,
          content: textToSave,
          wordCount: words,
          charCount: chars,
          updatedAtMs,
        };
      }

      const nextNotes = notes.some((n) => n.id === id)
        ? notes.map((n) => (n.id === id ? record : n))
        : [record, ...notes];

      setNotes(nextNotes);
      persistNotes(nextNotes);
      setActiveNoteId(id);
      setTitle(cleanTitle);
      setContent(textToSave);
      setPendingChhotiI(false);
      setActiveNotePassword(passwordToUse);
      setIsDirty(false);
      setSaveModalOpen(false);
      flashStatus(passwordToUse ? 'Saved with password lock' : 'Note saved');
    } catch {
      setSaveError('Could not encrypt note in this browser. Try saving without password.');
    } finally {
      setSaveBusy(false);
    }
  };

  const handleDownload = () => {
    const finalText = pendingChhotiI ? `${content}ि` : content;
    const fileName = `${sanitizeFileName(title)}.txt`;
    // Include UTF-8 BOM so Hindi Mangal Devanagari opens cleanly in Windows Notepad / MS Word
    const blob = new Blob([`\uFEFF${finalText}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    flashStatus(`Downloaded ${fileName}`);
  };

  const requestDeleteNote = (note: SavedNote) => {
    if (note.locked && note.encrypted) {
      setDeleteConfirmId(null);
      setDeleteLockedTarget(note);
      setDeletePassword('');
      setShowDeletePassword(false);
      setDeleteError(null);
      return;
    }
    setDeleteConfirmId(note.id);
  };

  const handleDeleteNote = (noteId: string) => {
    const nextNotes = notes.filter((n) => n.id !== noteId);
    setNotes(nextNotes);
    persistNotes(nextNotes);
    setDeleteConfirmId(null);
    setDeleteLockedTarget(null);
    setDeletePassword('');
    setDeleteError(null);

    if (activeNoteId === noteId) {
      handleNewNote();
    }
    flashStatus('Note deleted');
  };

  const handleConfirmLockedDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteLockedTarget?.encrypted) return;
    if (!deletePassword) {
      setDeleteError('Enter password to delete this protected note.');
      return;
    }

    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await decryptNoteContent(deleteLockedTarget.encrypted, deletePassword);
      handleDeleteNote(deleteLockedTarget.id);
    } catch {
      setDeleteError('Wrong password. Cannot delete this note.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeKeymap = mode === 'remington' ? REMINGTON_KEYMAP : INSCRIPT_KEYMAP;

  return (
    <section className="space-y-6 w-full">
      {/* Main Full-Screen Editor Pane */}
      <div
        ref={editorSectionRef}
        className={
          isFullscreen
            ? 'fixed inset-0 z-40 bg-[#0B0F17] p-3 sm:p-5 flex flex-col gap-3 overflow-y-auto'
            : 'space-y-3 w-full'
        }
      >
        {lockedNotePending ? (
          <div
            className={`surface-card border border-slate-800/80 rounded-xl p-8 sm:p-12 flex flex-col items-center justify-center text-center space-y-5 animate-pop-in ${
              isFullscreen ? 'flex-1' : 'min-h-[calc(100vh-190px)]'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Lock className="w-6 h-6 text-amber-400" />
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold text-white">
                {lockedNotePending.title}
              </h2>
              <p className="text-xs text-slate-400">
                This file is password-protected. Enter the password to view, edit, or download.
              </p>
            </div>

            <form onSubmit={handleUnlockNote} className="w-full max-w-xs space-y-3">
              <div className="relative">
                <input
                  type={showUnlockPassword ? 'text' : 'password'}
                  value={unlockInput}
                  onChange={(e) => {
                    setUnlockInput(e.target.value);
                    setUnlockError(null);
                  }}
                  placeholder="Enter password"
                  autoFocus
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 focus:border-amber-400 text-sm text-white placeholder:text-slate-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                  aria-label={showUnlockPassword ? 'Hide password' : 'Show password'}
                >
                  {showUnlockPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {unlockError && (
                <p className="text-xs text-rose-400 font-medium">{unlockError}</p>
              )}

              <button
                type="submit"
                disabled={unlockBusy}
                className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LockOpen className="w-3.5 h-3.5" />
                {unlockBusy ? 'Unlocking...' : 'Unlock Note'}
              </button>
            </form>

            <button
              type="button"
              onClick={handleNewNote}
              className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              Start a new note instead
            </button>
          </div>
        ) : (
          <>
            {/* Toolbar: Language Mode + Actions */}
            <div className="surface-card border border-slate-800/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                  {LANGUAGE_MODES.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.hint}
                      onClick={() => {
                        setMode(opt.id);
                        setPendingChhotiI(false);
                        setIsDirty(true);
                        window.setTimeout(() => editorRef.current?.focus(), 20);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        mode === opt.id
                          ? 'bg-[#E11D48] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleNewNote}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0B0F17] border border-slate-800 hover:border-slate-600 text-slate-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(mode === 'inscript' || mode === 'remington') && (
                  <button
                    type="button"
                    onClick={() => setShowKeyGuide((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
                      showKeyGuide
                        ? 'bg-amber-500/15 border-amber-400/60 text-amber-300'
                        : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    Key Guide
                  </button>
                )}

                {activeSavedNote?.locked && (
                  <button
                    type="button"
                    onClick={handleRelockCurrentNote}
                    title="Hide note content behind password again"
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 border border-amber-400/40 text-amber-300 hover:bg-amber-500/25 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsFullscreen((v) => !v)}
                  title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Expand Full Screen'}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0B0F17] border border-slate-800 hover:border-slate-600 text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {isFullscreen ? 'Exit Full' : 'Full Screen'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={content.length === 0}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0B0F17] border border-slate-700 hover:border-slate-500 disabled:opacity-40 text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>

                <button
                  type="button"
                  onClick={openSaveDialog}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E11D48] hover:bg-[#BE123C] text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            </div>

            {/* Full-Width Editor Card */}
            <div
              className={`surface-card border border-slate-800/80 rounded-xl p-4 sm:p-6 flex flex-col gap-4 ${
                isFullscreen ? 'flex-1 min-h-0' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800/70">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Note title..."
                  className={`flex-1 bg-transparent text-xl sm:text-2xl font-bold text-white placeholder:text-slate-600 focus:outline-none ${
                    isHindiFont ? 'font-hindi' : 'font-display'
                  }`}
                />
                {activeNotePassword && (
                  <span className="shrink-0 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[11px] font-medium text-amber-300 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Protected
                  </span>
                )}
              </div>

              <textarea
                ref={editorRef}
                value={pendingChhotiI ? `${content}ि` : content}
                onKeyDown={handleEditorKeyDown}
                onChange={(e) => {
                  setPendingChhotiI(false);
                  setContent(e.target.value);
                  setIsDirty(true);
                }}
                spellCheck={mode === 'english'}
                placeholder={
                  mode === 'english'
                    ? 'Start writing freely...'
                    : mode === 'system'
                      ? 'यहाँ हिंदी या English में कुछ भी लिखें...'
                      : 'यहाँ लिखना शुरू करें (English keyboard se Mangal Hindi)...'
                }
                className={`w-full bg-[#0B0F17] border border-slate-800 focus:border-[#E11D48] rounded-lg p-4 sm:p-6 text-white placeholder:text-slate-600 focus:outline-none ${
                  isFullscreen
                    ? 'flex-1 min-h-[260px] resize-none'
                    : 'min-h-[calc(100vh-290px)] resize-y'
                } ${
                  isHindiFont
                    ? 'font-hindi text-2xl leading-[1.85]'
                    : 'font-sans text-base sm:text-lg leading-relaxed'
                }`}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular text-slate-500">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Words <strong className="text-slate-300">{wordCount}</strong>
                  </span>
                  <span>
                    Chars <strong className="text-slate-300">{content.length}</strong>
                  </span>
                  {mode === 'remington' && (
                    <span className="font-sans text-slate-400">
                      Remington Gail · press f before consonant for ि
                    </span>
                  )}
                  {mode === 'inscript' && (
                    <span className="font-sans text-slate-400">
                      Inscript Mangal · d = Halant (्)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 font-sans">
                  {statusMessage ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      {statusMessage}
                    </span>
                  ) : isDirty ? (
                    <span className="text-amber-400">Unsaved changes</span>
                  ) : activeSavedNote ? (
                    <span className="text-slate-400">Saved</span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Optional Compact On-Screen Mangal Key Guide */}
            {showKeyGuide && (mode === 'inscript' || mode === 'remington') && (
              <div className="surface-card border border-slate-800/80 rounded-xl p-4 space-y-2 animate-pop-in overflow-x-auto">
                <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                  <span>
                    {mode === 'inscript' ? 'Inscript' : 'Remington Gail'} Key Chart
                  </span>
                  <span>Top = Shift · Bottom = Normal</span>
                </div>
                <div className="space-y-1.5 min-w-[540px]">
                  {KEY_GUIDE_ROWS.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="flex justify-center gap-1.5"
                      style={{ paddingLeft: rIdx === 1 ? '14px' : rIdx === 2 ? '32px' : '0px' }}
                    >
                      {row.map((k) => {
                        const normGlyph = activeKeymap[k.normal] || '';
                        const shiftGlyph = activeKeymap[k.shift] || '';
                        return (
                          <div
                            key={k.normal}
                            className="w-11 h-12 rounded-md border bg-[#0B0F17] border-slate-800/90 text-slate-300 flex flex-col items-center justify-between py-1 px-1 select-none"
                          >
                            <div className="w-full flex items-center justify-between text-[10px] leading-none">
                              <span className="font-mono text-slate-500 uppercase">
                                {k.normal}
                              </span>
                              <span className="font-hindi text-amber-400/90">{shiftGlyph}</span>
                            </div>
                            <span className="font-hindi text-base font-semibold leading-none text-white">
                              {normGlyph}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Saved Notes Section (Below Full-Screen Editor) */}
      <div className="surface-card border border-slate-800/80 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-white">
            <FileText className="w-4 h-4 text-[#E11D48]" />
            <h2 className="font-display text-lg font-bold">Saved Notes</h2>
            <span className="text-xs font-mono-tabular text-slate-500">{notes.length}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {notes.length > 0 && (
              <div className="relative w-56 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-[#E11D48] text-xs text-white placeholder:text-slate-600 focus:outline-none"
                />
              </div>
            )}
            <button
              type="button"
              onClick={handleNewNote}
              className="px-3 py-1.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-xs font-semibold text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Note
            </button>
          </div>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            {notes.length === 0
              ? 'No saved notes yet. Write anything above and click Save.'
              : 'No matching notes found.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredNotes.map((note) => {
              const isSelected = note.id === activeNoteId;
              const isConfirmingDelete = deleteConfirmId === note.id;
              const modeShort = LANGUAGE_MODES.find((m) => m.id === note.mode)?.short || 'EN';

              return (
                <div
                  key={note.id}
                  className={`rounded-lg border transition-colors flex flex-col justify-between ${
                    isSelected
                      ? 'bg-[#E11D48]/12 border-[#E11D48]/50'
                      : 'bg-[#0B0F17]/70 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectNote(note)}
                    className="w-full text-left p-3.5 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-white truncate">
                        {note.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {note.locked && (
                          <Lock
                            className="w-3.5 h-3.5 text-amber-400"
                            aria-label="Password protected"
                          />
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-[10px] font-mono-tabular text-slate-400">
                          {modeShort}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular">
                      <span>{note.locked ? 'Encrypted' : `${note.wordCount} words`}</span>
                      <span>{formatDateLabel(note.updatedAtMs)}</span>
                    </div>
                  </button>

                  <div className="px-3.5 pb-2.5 flex items-center justify-end gap-2">
                    {!isConfirmingDelete ? (
                      <button
                        type="button"
                        onClick={() => requestDeleteNote(note)}
                        className="text-[11px] text-slate-500 hover:text-rose-400 flex items-center gap-1 transition-colors cursor-pointer"
                        aria-label={`Delete ${note.title}`}
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 text-[11px] animate-pop-in">
                        <span className="text-slate-400">Delete?</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note.id)}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Save Modal with Optional Password Protection */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md surface-card border border-slate-700/80 rounded-xl p-6 space-y-5 animate-pop-in">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Save className="w-4 h-4 text-[#E11D48]" />
                Save Note
              </h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close save dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSave} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400" htmlFor="notepad-save-title">
                  File Name
                </label>
                <input
                  id="notepad-save-title"
                  type="text"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="Enter note title"
                  autoFocus
                  className={`w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 focus:border-[#E11D48] text-sm text-white focus:outline-none ${
                    isHindiFont ? 'font-hindi' : ''
                  }`}
                />
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-400 block">
                  Password Protection (Optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLockChoice('none');
                      setSaveError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      lockChoice === 'none'
                        ? 'bg-slate-200 border-slate-200 text-slate-950'
                        : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    No Password
                  </button>
                  {activeSavedNote?.locked && activeNotePassword && (
                    <button
                      type="button"
                      onClick={() => {
                        setLockChoice('keep');
                        setSaveError(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1 transition-colors cursor-pointer ${
                        lockChoice === 'keep'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Lock className="w-3 h-3" />
                      Keep Password
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLockChoice('new');
                      setSaveError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1 transition-colors cursor-pointer ${
                      lockChoice === 'new'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    {activeSavedNote?.locked ? 'Change Password' : 'Set Password'}
                  </button>
                </div>

                {lockChoice === 'new' && (
                  <div className="space-y-2.5 pt-2">
                    <div className="relative">
                      <input
                        type={showSavePassword ? 'text' : 'password'}
                        value={savePassword}
                        onChange={(e) => {
                          setSavePassword(e.target.value);
                          setSaveError(null);
                        }}
                        placeholder="Create password"
                        className="w-full pl-3.5 pr-10 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 focus:border-amber-400 text-sm text-white placeholder:text-slate-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSavePassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                        aria-label={showSavePassword ? 'Hide password' : 'Show password'}
                      >
                        {showSavePassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <input
                      type={showSavePassword ? 'text' : 'password'}
                      value={savePasswordConfirm}
                      onChange={(e) => {
                        setSavePasswordConfirm(e.target.value);
                        setSaveError(null);
                      }}
                      placeholder="Confirm password"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 focus:border-amber-400 text-sm text-white placeholder:text-slate-600 focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-500">
                      Encrypted locally with AES-256. Keep your password safe—forgotten passwords
                      cannot be recovered.
                    </p>
                  </div>
                )}
              </div>

              {saveError && <p className="text-xs text-rose-400 font-medium">{saveError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaveModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveBusy}
                  className="px-4 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {lockChoice !== 'none' ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {saveBusy
                    ? 'Saving...'
                    : lockChoice !== 'none'
                      ? 'Save Locked'
                      : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password Verification Modal before Deleting Locked Note */}
      {deleteLockedTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md surface-card border border-rose-500/40 rounded-xl p-6 space-y-5 animate-pop-in">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-400" />
                Delete Locked Note
              </h3>
              <button
                type="button"
                onClick={() => setDeleteLockedTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close delete dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              <strong className="text-white">{deleteLockedTarget.title}</strong> is
              password-protected. Enter its password to permanently delete it.
            </p>

            <form onSubmit={handleConfirmLockedDelete} className="space-y-4">
              <div className="relative">
                <input
                  type={showDeletePassword ? 'text' : 'password'}
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError(null);
                  }}
                  placeholder="Enter note password"
                  autoFocus
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 focus:border-rose-500 text-sm text-white placeholder:text-slate-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowDeletePassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                  aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                >
                  {showDeletePassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {deleteError && <p className="text-xs text-rose-400 font-medium">{deleteError}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteLockedTarget(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteBusy}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleteBusy ? 'Verifying...' : 'Verify & Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
