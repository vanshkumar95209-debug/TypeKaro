import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, EyeOff, Keyboard, RotateCcw, Trash2 } from 'lucide-react';
import {
  computeHindiMetrics,
  generateHindiTestText,
  getKeyHintForChar,
  INSCRIPT_KEYMAP,
  KEY_GUIDE_ROWS,
  mapKeyToHindiChar,
  REMINGTON_KEYMAP,
} from '../data/hindiTypingContent';
import { evaluateFinalExam } from '../lib/examAccuracy';
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import type {
  Difficulty,
  HindiKeyboardLayout,
  HindiTestContentOptions,
  TestResultRecord,
} from '../types/game';

interface HindiTypingTestLabProps {
  history: TestResultRecord[];
  onClearHistory: () => void;
  onTestComplete: (result: {
    wpm: number;
    rawWpm: number;
    accuracy: number;
    score: number;
    difficulty: Difficulty;
    durationSec: number;
    errors: number;
    consistency: number;
  }) => Promise<void>;
}

interface SecondSample {
  second: number;
  wpm: number;
  rawWpm: number;
  errorsInSec: number;
}

const PRESET_DURATIONS = [15, 30, 60, 120] as const;

function formatTimer(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDurationLabel(sec: number): string {
  if (sec >= 60 && sec % 60 === 0) return `${sec / 60} min`;
  return `${sec}s`;
}

const LAYOUT_OPTIONS: { id: HindiKeyboardLayout; label: string; hint: string }[] = [
  { id: 'inscript', label: 'Inscript', hint: 'BIS Mangal Unicode (Standard)' },
  { id: 'remington', label: 'Remington Gail', hint: 'SSC / UPSSSC Mangal Style' },
  { id: 'system', label: 'System IME', hint: 'Use your Windows / Mobile Hindi keyboard' },
];

export const HindiTypingTestLab: React.FC<HindiTypingTestLabProps> = ({
  history,
  onClearHistory,
  onTestComplete,
}) => {
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [examMode, setExamMode] = useState(false);
  const [duration, setDuration] = useState<number>(30);
  const [isCustomTime, setIsCustomTime] = useState(false);
  const [customMinutesInput, setCustomMinutesInput] = useState('5');
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediate');
  const [layout, setLayout] = useState<HindiKeyboardLayout>(() => {
    try {
      const saved = localStorage.getItem('typekaro_hindi_layout') as HindiKeyboardLayout | null;
      if (saved === 'inscript' || saved === 'remington' || saved === 'system') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'inscript';
  });
  const [showKeyGuide, setShowKeyGuide] = useState(false);
  const [contentOpts, setContentOpts] = useState<HindiTestContentOptions>({
    includeMatras: true,
    includeConjuncts: false,
    includePunctuation: true,
    includeNumbers: false,
  });

  const [text, setText] = useState(() =>
    generateHindiTestText('intermediate', 90, {
      includeMatras: true,
      includeConjuncts: false,
      includePunctuation: true,
      includeNumbers: false,
    })
  );
  const [typed, setTyped] = useState('');
  const [pendingChhotiI, setPendingChhotiI] = useState(false); // Remington Gail 'f' (ि) pre-buffer
  const [status, setStatus] = useState<'IDLE' | 'RUNNING' | 'FINISHED'>('IDLE');
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [samples, setSamples] = useState<SecondSample[]>([]);
  const [mistakeMap, setMistakeMap] = useState<Record<string, number>>({});
  const [totalErrors, setTotalErrors] = useState(0);
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const secErrorsRef = useRef(0);
  const typedRef = useRef('');
  const textRef = useRef(text);
  const totalKeystrokesRef = useRef(0);
  const totalErrorsRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const samplesRef = useRef<SecondSample[]>([]);
  const finishedRef = useRef(false);

  useEffect(() => {
    typedRef.current = typed;
  }, [typed]);

  useEffect(() => {
    textRef.current = text;
  }, [text]);

  useEffect(() => {
    totalKeystrokesRef.current = totalKeystrokes;
    totalErrorsRef.current = totalErrors;
  }, [totalKeystrokes, totalErrors]);

  const handleLayoutChange = (nextLayout: HindiKeyboardLayout) => {
    setLayout(nextLayout);
    setPendingChhotiI(false);
    try {
      localStorage.setItem('typekaro_hindi_layout', nextLayout);
    } catch {
      // Ignore storage errors
    }
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  const resetTest = useCallback(
    (
      nextDuration = duration,
      nextDiff = difficulty,
      nextOpts: HindiTestContentOptions = contentOpts,
      shouldFocus = true
    ) => {
      const wordTarget = Math.max(70, Math.min(1000, Math.round(nextDuration * 1.8)));
      const fresh = generateHindiTestText(nextDiff, wordTarget, nextOpts, textRef.current);
      setText(fresh);
      textRef.current = fresh;
      setTyped('');
      typedRef.current = '';
      setPendingChhotiI(false);
      setStatus('IDLE');
      setTimeLeft(nextDuration);
      setSamples([]);
      samplesRef.current = [];
      setMistakeMap({});
      setTotalErrors(0);
      setTotalKeystrokes(0);
      secErrorsRef.current = 0;
      startedAtRef.current = null;
      finishedRef.current = false;
      if (shouldFocus) {
        window.setTimeout(() => inputRef.current?.focus(), 30);
      }
    },
    [duration, difficulty, contentOpts]
  );

  const { tabArmed } = useTabEnterRestart(
    () => resetTest(duration, difficulty, contentOpts),
    true
  );

  const commitCustomMinutes = (rawVal: string, focusTyping = false) => {
    const parsed = parseInt(rawVal, 10);
    const validMins = Number.isFinite(parsed)
      ? Math.max(1, Math.min(30, parsed))
      : Math.max(1, Math.round(duration / 60));
    setCustomMinutesInput(String(validMins));
    const secs = validMins * 60;
    if (secs !== duration) {
      setDuration(secs);
      resetTest(secs, difficulty, contentOpts, focusTyping);
    } else if (focusTyping) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  };

  const toggleContentOption = (key: keyof HindiTestContentOptions) => {
    const nextOpts = { ...contentOpts, [key]: !contentOpts[key] };
    setContentOpts(nextOpts);
    resetTest(duration, difficulty, nextOpts);
  };

  const finishTest = useCallback(
    (actualElapsedSec: number) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setStatus('FINISHED');
      if (!examMode) {
        soundEngine.playVictory();
      }

      const mins = Math.max(actualElapsedSec / 60, 1 / 60);
      const baseMetrics = computeHindiMetrics(
        typedRef.current,
        textRef.current,
        actualElapsedSec,
        totalKeystrokesRef.current,
        totalErrorsRef.current
      );
      const examEval = examMode ? evaluateFinalExam(typedRef.current, textRef.current) : null;
      const netWpm = examEval
        ? Math.max(0, Math.round(examEval.correctChars / 5 / mins))
        : baseMetrics.netWpm;
      const rawWpm = examEval
        ? Math.max(netWpm, Math.round(typedRef.current.length / 5 / mins))
        : baseMetrics.rawWpm;
      const accuracy = examEval ? examEval.accuracy : baseMetrics.accuracy;
      const finalErrors = examEval ? examEval.finalErrors : totalErrorsRef.current;

      const wpmVals = samplesRef.current.map((s) => s.wpm).filter((v) => v > 0);
      let consistency = accuracy;
      if (wpmVals.length >= 2) {
        const mean = wpmVals.reduce((a, b) => a + b, 0) / wpmVals.length;
        const variance =
          wpmVals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / wpmVals.length;
        const stdDev = Math.sqrt(variance);
        consistency = Math.max(
          20,
          Math.min(100, Math.round(100 - (stdDev / Math.max(mean, 1)) * 100))
        );
      }

      if (netWpm > 0) {
        onTestComplete({
          wpm: netWpm,
          rawWpm,
          accuracy,
          score: Math.round(netWpm * (accuracy / 100) * 12),
          difficulty,
          durationSec: Math.max(1, actualElapsedSec),
          errors: finalErrors,
          consistency,
        }).catch(() => {});
      }
    },
    [difficulty, examMode, onTestComplete]
  );

  useEffect(() => {
    if (status !== 'RUNNING') return;

    const timer = window.setInterval(() => {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      const { netWpm, rawWpm } = computeHindiMetrics(
        typedRef.current,
        textRef.current,
        elapsedSec,
        totalKeystrokesRef.current,
        totalErrorsRef.current
      );

      const sample: SecondSample = {
        second: elapsedSec,
        wpm: netWpm,
        rawWpm,
        errorsInSec: secErrorsRef.current,
      };
      secErrorsRef.current = 0;
      samplesRef.current = [...samplesRef.current, sample];
      setSamples(samplesRef.current);

      const remaining = Math.max(0, duration - elapsedSec);
      setTimeLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        finishTest(duration);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [status, duration, finishTest]);

  const applyTypedString = (nextVal: string, addedLen: number) => {
    if (status === 'IDLE' && nextVal.length > 0) {
      startedAtRef.current = Date.now();
      setStatus('RUNNING');
    }

    if (addedLen > 0) {
      setTotalKeystrokes((k) => k + 1);
      const checkIdx = nextVal.length - 1;
      const expectedChar = textRef.current[checkIdx];
      const typedChar = nextVal[checkIdx];

      if (expectedChar !== undefined && typedChar !== expectedChar) {
        setTotalErrors((err) => err + 1);
        secErrorsRef.current += 1;
        const targetWords = textRef.current.split(' ');
        const wordIdx = nextVal.split(' ').length - 1;
        const weakLabel = targetWords[wordIdx] || (expectedChar === ' ' ? 'Space' : expectedChar);
        setMistakeMap((prev) => ({ ...prev, [weakLabel]: (prev[weakLabel] || 0) + 1 }));
        if (!examMode) {
          soundEngine.playError();
        }
      } else if (!examMode) {
        soundEngine.playKeyClick();
      }
    }

    setTyped(nextVal);
    typedRef.current = nextVal;

    if (nextVal.length >= textRef.current.length) {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      finishTest(elapsedSec);
    }
  };

  // Built-in Inscript / Remington Gail key interception on the text input
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (status === 'FINISHED') return;
    if (e.key === 'Enter') {
      e.preventDefault();
      return;
    }
    if (layout === 'system') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Backspace') {
      if (pendingChhotiI) {
        e.preventDefault();
        setPendingChhotiI(false);
        return;
      }
      // Allow native backspace (and let onChange sync)
      return;
    }

    if (e.key === ' ' || e.key.length !== 1) return;

    // Pass digits 0-9 directly when user types numbers
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      const suffix = pendingChhotiI ? 'ि' : '';
      setPendingChhotiI(false);
      applyTypedString(`${typedRef.current}${suffix}${e.key}`, 1);
      return;
    }

    // Remington Gail smart chhoti-i (ि) reordering: press 'f' before consonant -> consonant + ि
    if (layout === 'remington' && e.key === 'f') {
      e.preventDefault();
      setPendingChhotiI(true);
      if (!examMode) {
        soundEngine.playKeyClick();
      }
      return;
    }

    const mapped = mapKeyToHindiChar(e.key, layout);
    if (mapped !== null) {
      e.preventDefault();
      if (pendingChhotiI) {
        setPendingChhotiI(false);
        applyTypedString(`${typedRef.current}${mapped}ि`, 1);
      } else {
        applyTypedString(`${typedRef.current}${mapped}`, 1);
      }
    }
  };

  // Works natively for System IME, paste, mobile Hindi keyboards & Backspace
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (status === 'FINISHED') return;
    const nextVal = e.target.value.replace(/\r?\n/g, ' ');
    if (layout === 'system') {
      const added = Math.max(0, nextVal.length - typedRef.current.length);
      applyTypedString(nextVal, added);
      return;
    }
    // In custom layouts, handle deletions & spaces cleanly
    if (nextVal.length < typedRef.current.length) {
      setTyped(nextVal);
      typedRef.current = nextVal;
      return;
    }
    const diff = nextVal.slice(typedRef.current.length);
    if (diff === ' ') {
      const suffix = pendingChhotiI ? 'ि' : '';
      setPendingChhotiI(false);
      applyTypedString(`${typedRef.current}${suffix} `, 1);
    } else if (/[^\x00-\x7F]/.test(diff)) {
      // Allow direct Devanagari characters (e.g., if OS IME happens to be active)
      applyTypedString(nextVal, diff.length);
    }
  };

  const examEvaluation = useMemo(() => {
    if (status !== 'FINISHED' || !examMode) return null;
    return evaluateFinalExam(typed, text);
  }, [status, examMode, typed, text]);

  const elapsedNow = status === 'IDLE' ? 0 : Math.max(1, duration - timeLeft);
  const liveMetrics = useMemo(() => {
    const base = computeHindiMetrics(typed, text, Math.max(1, elapsedNow), totalKeystrokes, totalErrors);
    if (status === 'FINISHED' && examEvaluation) {
      const mins = Math.max(Math.max(1, duration - timeLeft) / 60, 1 / 60);
      const netWpm = Math.max(0, Math.round(examEvaluation.correctChars / 5 / mins));
      const rawWpm = Math.max(netWpm, Math.round(typed.length / 5 / mins));
      return {
        netWpm,
        rawWpm,
        accuracy: examEvaluation.accuracy,
        correctChars: examEvaluation.correctChars,
        correctWords: examEvaluation.correctWords,
      };
    }
    return base;
  }, [typed, text, elapsedNow, totalKeystrokes, totalErrors, status, examEvaluation, duration, timeLeft]);

  const displayErrors = status === 'FINISHED' && examEvaluation ? examEvaluation.finalErrors : totalErrors;

  const consistencyScore = useMemo(() => {
    const vals = samples.map((s) => s.wpm).filter((v) => v > 0);
    if (vals.length < 2) return liveMetrics.accuracy;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const std = Math.sqrt(vals.reduce((a, v) => a + Math.pow(v - mean, 2), 0) / vals.length);
    return Math.max(20, Math.min(100, Math.round(100 - (std / Math.max(mean, 1)) * 100)));
  }, [samples, liveMetrics.accuracy]);

  const problemWords = useMemo(() => {
    const source = status === 'FINISHED' && examEvaluation ? examEvaluation.weakMap : mistakeMap;
    return Object.entries(source)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [status, examEvaluation, mistakeMap]);

  const targetWords = useMemo(() => text.split(' '), [text]);
  const typedWords = useMemo(() => typed.split(' '), [typed]);
  const activeWordIdx = Math.max(0, typedWords.length - 1);
  const activeTargetWord = targetWords[activeWordIdx] || '';
  const activeTypedWord = typedWords[activeWordIdx] || '';

  // Next character keystroke hint for Inscript / Remington Gail learners (hidden in Exam Mode)
  const nextCharHint = useMemo(() => {
    if (layout === 'system' || status === 'FINISHED' || examMode) return null;
    if (activeTypedWord.length >= activeTargetWord.length) {
      return { char: '␣', key: 'Space' };
    }
    const nextChar = activeTargetWord[activeTypedWord.length];
    if (!nextChar) return null;
    const key = getKeyHintForChar(nextChar, layout);
    return key ? { char: nextChar, key } : null;
  }, [layout, status, examMode, activeTypedWord.length, activeTargetWord]);

  // Word-window slicing so long tests remain clean and readable without breaking Devanagari shaping
  const wordWindow = useMemo(() => {
    const start = Math.max(0, Math.floor(activeWordIdx / 18) * 18 - 3);
    const clampedStart = start > 0 ? start : 0;
    const end = Math.min(targetWords.length, clampedStart + 38);
    return { start: clampedStart, words: targetWords.slice(clampedStart, end) };
  }, [targetWords, activeWordIdx]);

  const chartData = useMemo(() => {
    if (samples.length < 2) return null;
    const W = 680;
    const H = 190;
    const padX = 36;
    const padY = 20;
    const maxWpm = Math.max(40, ...samples.map((s) => Math.max(s.wpm, s.rawWpm))) + 10;

    const toX = (i: number) => padX + (i / (samples.length - 1)) * (W - padX * 2);
    const toY = (val: number) => H - padY - (val / maxWpm) * (H - padY * 2);

    const wpmPath = samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(s.wpm).toFixed(1)}`)
      .join(' ');
    const rawPath = samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(s.rawWpm).toFixed(1)}`)
      .join(' ');
    const areaPath = `${wpmPath} L ${toX(samples.length - 1).toFixed(1)} ${(H - padY).toFixed(1)} L ${toX(0).toFixed(1)} ${(H - padY).toFixed(1)} Z`;

    return { W, H, padX, padY, maxWpm, toX, toY, wpmPath, rawPath, areaPath };
  }, [samples]);

  const contentToggles: { key: keyof HindiTestContentOptions; label: string }[] = [
    { key: 'includeMatras', label: 'Matras' },
    { key: 'includeConjuncts', label: 'Conjuncts' },
    { key: 'includePunctuation', label: 'Punctuation' },
    { key: 'includeNumbers', label: 'Numbers' },
  ];

  const activeKeymap = layout === 'remington' ? REMINGTON_KEYMAP : INSCRIPT_KEYMAP;

  const wordReview = examEvaluation?.review ?? [];

  return (
    <section className="space-y-5">
      {/* Unified Minimal Control Bar: Time (+ Custom) | Content Toggles | Level */}
      <div className="surface-card border border-slate-800/80 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
            {PRESET_DURATIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  setIsCustomTime(false);
                  setDuration(sec);
                  resetTest(sec, difficulty, contentOpts);
                }}
                className={`px-2.5 py-1 text-xs font-mono-tabular font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  !isCustomTime && duration === sec
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {sec}s
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setIsCustomTime(true);
                const parsed = parseInt(customMinutesInput, 10);
                const validMins = Number.isFinite(parsed) && parsed >= 1 && parsed <= 30 ? parsed : 5;
                setCustomMinutesInput(String(validMins));
                const secs = validMins * 60;
                setDuration(secs);
                resetTest(secs, difficulty, contentOpts);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                isCustomTime ? 'bg-[#E11D48] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Custom
            </button>
          </div>

          {isCustomTime && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={30}
                value={customMinutesInput}
                onChange={(e) => setCustomMinutesInput(e.target.value)}
                onBlur={() => commitCustomMinutes(customMinutesInput, false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitCustomMinutes(customMinutesInput, true);
                  }
                }}
                aria-label="Custom minutes"
                className="w-16 px-2 py-1 rounded-md bg-[#0B0F17] border border-slate-700 focus:border-[#E11D48] font-mono-tabular text-xs text-white focus:outline-none"
              />
              <span className="text-xs text-slate-400">min</span>
            </div>
          )}

          <div className="h-5 w-px bg-slate-800 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-1">
            {contentToggles.map((item) => {
              const active = contentOpts[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleContentOption(item.key)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#E11D48]/20 text-white'
                      : 'text-slate-500 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setExamMode((prev) => !prev);
              resetTest(duration, difficulty, contentOpts);
            }}
            aria-pressed={examMode}
            title="Hide mistakes & live stats until time ends"
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              examMode
                ? 'bg-amber-500/15 border-amber-400/70 text-amber-300'
                : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            Exam Mode
          </button>

          <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
            {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => {
                  setDifficulty(level);
                  resetTest(duration, level, contentOpts);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                  difficulty === level
                    ? 'bg-slate-200 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mangal Font & Keyboard Layout Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">
            Font: <strong className="text-slate-200 font-hindi">मंगल (Mangal)</strong>
          </span>
          <div className="h-4 w-px bg-slate-800" />
          <div className="flex items-center gap-1 p-0.5 bg-[#121826] border border-slate-800/80 rounded-lg">
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.hint}
                onClick={() => handleLayoutChange(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  layout === opt.id
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {layout !== 'system' && (
          <button
            type="button"
            onClick={() => setShowKeyGuide((v) => !v)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
              showKeyGuide
                ? 'bg-amber-500/15 border-amber-400/60 text-amber-300'
                : 'bg-[#121826] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>{showKeyGuide ? 'Hide Key Guide' : 'Key Guide'}</span>
          </button>
        )}
      </div>

      {/* Active Test View */}
      {status !== 'FINISHED' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 font-mono-tabular text-sm px-1">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <span className="text-slate-500 mr-1.5">TIME</span>
                <strong className={`text-xl ${timeLeft <= 5 ? 'text-rose-400' : 'text-amber-400'}`}>
                  {formatTimer(timeLeft)}
                </strong>
              </div>
              {examMode ? (
                <span className="text-xs font-sans text-amber-300/90 flex items-center gap-1.5">
                  <EyeOff className="w-3.5 h-3.5" />
                  Exam Mode · Results hidden until time ends
                </span>
              ) : (
                <>
                  <div>
                    <span className="text-slate-500 mr-1.5">WPM</span>
                    <strong className="text-xl text-white">
                      {status === 'IDLE' ? 0 : liveMetrics.netWpm}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 mr-1.5">ACC</span>
                    <strong className="text-xl text-emerald-400">{liveMetrics.accuracy}%</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 mr-1.5">ERR</span>
                    <strong className="text-xl text-slate-300">{totalErrors}</strong>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              {nextCharHint && (
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B0F17] border border-slate-800 text-xs">
                  <span className="font-hindi text-sm text-amber-300 font-semibold">
                    {nextCharHint.char}
                  </span>
                  <span className="text-slate-500">→</span>
                  <kbd className="font-mono text-white font-semibold">{nextCharHint.key}</kbd>
                </div>
              )}

              <button
                type="button"
                onClick={() => resetTest(duration, difficulty, contentOpts)}
                title="Shortcut: Tab + Enter"
                className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                  tabArmed
                    ? 'text-amber-300 bg-amber-500/15 border border-amber-400 animate-tab-armed'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {tabArmed ? 'Press Enter' : 'Restart'}
              </button>
            </div>
          </div>

          <div className="surface-card border border-slate-800/80 rounded-xl p-6 sm:p-8 space-y-5">
            {/* Word-level intact Devanagari rendering prevents broken matra/conjunct shaping */}
            {examMode ? (
              <div
                onClick={() => inputRef.current?.focus()}
                className="font-hindi text-2xl sm:text-[26px] leading-[1.9] text-slate-200 select-none flex flex-wrap gap-x-3 gap-y-1.5 max-h-[250px] overflow-y-auto pr-2 cursor-text"
              >
                {targetWords.map((word, wIdx) => (
                  <span key={`${wIdx}-${word}`}>{word}</span>
                ))}
              </div>
            ) : (
              <div
                onClick={() => inputRef.current?.focus()}
                className="font-hindi text-2xl sm:text-[26px] leading-[1.9] select-none flex flex-wrap gap-x-3 gap-y-1.5 cursor-text"
              >
                {wordWindow.words.map((word, offset) => {
                  const wIdx = wordWindow.start + offset;
                  const isPast = wIdx < activeWordIdx;
                  const isActive = wIdx === activeWordIdx;
                  const typedWord = typedWords[wIdx] ?? '';

                  let cls = 'text-slate-400';
                  if (isPast) {
                    cls =
                      typedWord === word
                        ? 'text-emerald-400'
                        : 'text-rose-400 bg-rose-500/15 rounded px-1';
                  } else if (isActive) {
                    const prefixMatches = word.startsWith(typedWord);
                    cls = prefixMatches
                      ? 'text-white bg-slate-800/80 border-b-2 border-[#E11D48] rounded px-1.5 animate-caret'
                      : 'text-rose-300 bg-rose-500/20 border-b-2 border-rose-500 rounded px-1.5';
                  }

                  return (
                    <span key={`${wIdx}-${word}`} className={cls}>
                      {word}
                    </span>
                  );
                })}
              </div>
            )}

            <div className="relative">
              <textarea
                ref={inputRef}
                rows={4}
                value={pendingChhotiI ? `${typed}ि` : typed}
                onKeyDown={handleKeyDown}
                onChange={handleChange}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={
                  layout === 'system'
                    ? 'हिंदी में टाइप करना शुरू करें...'
                    : 'यहाँ टाइप करें (English keyboard se Mangal Hindi)...'
                }
                className="w-full min-h-[160px] p-4 sm:p-5 rounded-lg bg-[#0B0F17] border border-slate-700/80 focus:border-[#E11D48] font-hindi text-2xl leading-[1.85] text-white placeholder:text-slate-600 focus:outline-none transition-colors resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-slate-500">
              <span>
                {layout === 'remington'
                  ? 'Remington Gail active · Type f (ि) before consonant'
                  : layout === 'inscript'
                    ? 'Inscript active · Type matra after consonant · d = Halant (्)'
                    : 'System IME active · Switch OS input to Hindi Mangal'}
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-400">Tab</kbd>
                {' + '}
                <kbd className="px-1.5 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-400">Enter</kbd>
                {' for instant new passage'}
              </span>
            </div>
          </div>

          {/* Optional Compact On-Screen Mangal Key Guide */}
          {showKeyGuide && layout !== 'system' && (
            <div className="surface-card border border-slate-800/80 rounded-xl p-4 space-y-2 animate-pop-in overflow-x-auto">
              <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                <span>
                  {layout === 'inscript' ? 'Inscript' : 'Remington Gail'} Key Chart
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
                      const isNextKey =
                        nextCharHint &&
                        (nextCharHint.key === k.normal || nextCharHint.key === `Shift + ${k.shift}`);
                      return (
                        <div
                          key={k.normal}
                          className={`w-11 h-12 rounded-md border flex flex-col items-center justify-between py-1 px-1 select-none ${
                            isNextKey
                              ? 'bg-[#E11D48]/25 border-[#E11D48] text-white'
                              : 'bg-[#0B0F17] border-slate-800/90 text-slate-300'
                          }`}
                        >
                          <div className="w-full flex items-center justify-between text-[10px] leading-none">
                            <span className="font-mono text-slate-500 uppercase">{k.normal}</span>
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
        </div>
      )}

      {/* Post-Test Analysis */}
      {status === 'FINISHED' && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-6 animate-pop-in">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 text-white">
              <BarChart3 className="w-5 h-5 text-[#E11D48]" />
              <h2 className="font-display text-2xl font-bold">
                Hindi Mangal · {formatDurationLabel(duration)} · {difficulty.charAt(0).toUpperCase() + difficulty.slice(1)}
              </h2>
              {examMode && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-[11px] font-medium text-amber-300">
                  Exam Mode
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => resetTest(duration, difficulty, contentOpts)}
              title="Shortcut: Tab + Enter"
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                tabArmed
                  ? 'bg-amber-500 text-slate-950 animate-tab-armed'
                  : 'text-white bg-[#E11D48] hover:bg-[#BE123C]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {tabArmed ? 'Press Enter' : 'Retake'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Net WPM</div>
              <div className="font-mono-tabular text-3xl font-bold text-[#FB7185] mt-0.5">
                {liveMetrics.netWpm}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Accuracy</div>
              <div className="font-mono-tabular text-3xl font-bold text-emerald-400 mt-0.5">
                {liveMetrics.accuracy}%
              </div>
            </div>
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Gross WPM</div>
              <div className="font-mono-tabular text-3xl font-bold text-white mt-0.5">
                {liveMetrics.rawWpm}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Consistency</div>
              <div className="font-mono-tabular text-3xl font-bold text-amber-400 mt-0.5">
                {consistencyScore}%
              </div>
            </div>
          </div>

          {chartData && (
            <div className="w-full overflow-x-auto bg-[#0B0F17] border border-slate-800/80 rounded-lg p-3">
              <svg
                viewBox={`0 0 ${chartData.W} ${chartData.H}`}
                className="w-full h-44 min-w-[460px]"
                role="img"
                aria-label="Hindi WPM over time chart"
              >
                <defs>
                  <linearGradient id="hindiWpmFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E11D48" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#E11D48" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {[0.25, 0.5, 0.75, 1].map((frac) => {
                  const val = Math.round(chartData.maxWpm * frac);
                  const y = chartData.toY(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={chartData.padX}
                        x2={chartData.W - chartData.padX}
                        y1={y}
                        y2={y}
                        stroke="#1E293B"
                        strokeWidth="1"
                      />
                      <text
                        x={4}
                        y={y + 4}
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                <path d={chartData.areaPath} fill="url(#hindiWpmFill)" />
                <path
                  d={chartData.rawPath}
                  fill="none"
                  stroke="#64748B"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <path d={chartData.wpmPath} fill="none" stroke="#E11D48" strokeWidth="2.5" />

                {!examMode &&
                  samples.map((s, idx) =>
                    s.errorsInSec > 0 ? (
                      <circle
                        key={idx}
                        cx={chartData.toX(idx)}
                        cy={chartData.toY(s.wpm)}
                        r="4"
                        fill="#F59E0B"
                        stroke="#0B0F17"
                        strokeWidth="1.5"
                      />
                    ) : null
                  )}
              </svg>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono-tabular text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Correct Words <strong className="text-emerald-400">{liveMetrics.correctWords}</strong>
              </span>
              <span>
                Errors <strong className="text-rose-400">{displayErrors}</strong>
              </span>
              {problemWords.length > 0 && (
                <span>
                  Weak:{' '}
                  {problemWords.map(([word, count], i) => (
                    <span key={word}>
                      <strong className="text-white font-hindi text-sm">{word}</strong>({count})
                      {i < problemWords.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>

          {examMode && wordReview.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-300">Exam Review</span>
                <span>
                  <strong className="text-emerald-400">{wordReview.filter((w) => w.ok).length}</strong>/{wordReview.length} words correct
                </span>
              </div>
              <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80 font-hindi text-lg leading-[1.85] flex flex-wrap gap-x-3 gap-y-1.5 max-h-52 overflow-y-auto">
                {wordReview.map((item, idx) =>
                  item.ok ? (
                    <span key={idx} className="text-emerald-400/90">
                      {item.expected}
                    </span>
                  ) : (
                    <span key={idx} className="text-rose-400 bg-rose-500/15 rounded px-1.5">
                      <span className="line-through">{item.actual}</span>
                      <span className="text-slate-400 ml-1">({item.expected})</span>
                    </span>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Personal Recent Runs */}
      {history.length > 0 && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-white">Recent Runs</h2>
            {!confirmClearHistory ? (
              <button
                type="button"
                onClick={() => setConfirmClearHistory(true)}
                className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Reset History
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs animate-pop-in">
                <span className="text-slate-400">Clear all?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClearHistory(false);
                  }}
                  className="px-2.5 py-1 font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  className="px-2 py-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Mode</th>
                  <th className="py-2 pr-4 font-medium text-right">WPM</th>
                  <th className="py-2 pr-4 font-medium text-right">Acc</th>
                  <th className="py-2 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {history.slice(0, 6).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 pr-4 text-slate-300 capitalize">
                      {row.mode === 'hindi-test' ? 'Hindi Mangal' : row.mode} · {row.difficulty}
                    </td>
                    <td className="py-2 pr-4 font-mono-tabular text-right font-semibold text-white">
                      {row.wpm}
                    </td>
                    <td className="py-2 pr-4 font-mono-tabular text-right text-emerald-400">
                      {row.accuracy}%
                    </td>
                    <td className="py-2 font-mono-tabular text-right text-slate-500">
                      {row.durationSec}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
