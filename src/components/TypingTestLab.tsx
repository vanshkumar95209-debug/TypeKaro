import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, EyeOff, RotateCcw, Trash2 } from 'lucide-react';
import { generateTestText } from '../data/typingContent';
import { evaluateFinalExam } from '../lib/examAccuracy';
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import type { Difficulty, TestContentOptions, TestResultRecord } from '../types/game';

interface TypingTestLabProps {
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

export const TypingTestLab: React.FC<TypingTestLabProps> = ({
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
  const [contentOpts, setContentOpts] = useState<TestContentOptions>({
    includeCapitals: true,
    includeNumbers: false,
    includePunctuation: true,
    includeSymbols: false,
  });

  const [text, setText] = useState(() =>
    generateTestText('intermediate', 100, {
      includeCapitals: true,
      includeNumbers: false,
      includePunctuation: true,
      includeSymbols: false,
    })
  );
  const [typed, setTyped] = useState('');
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

  const resetTest = useCallback(
    (
      nextDuration = duration,
      nextDiff = difficulty,
      nextOpts: TestContentOptions = contentOpts,
      shouldFocus = true
    ) => {
      const wordTarget = Math.max(90, Math.min(1200, Math.round(nextDuration * 2.2)));
      const fresh = generateTestText(nextDiff, wordTarget, nextOpts, textRef.current);
      setText(fresh);
      textRef.current = fresh;
      setTyped('');
      typedRef.current = '';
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

  const toggleContentOption = (key: keyof TestContentOptions) => {
    const nextOpts = { ...contentOpts, [key]: !contentOpts[key] };
    setContentOpts(nextOpts);
    resetTest(duration, difficulty, nextOpts);
  };

  const computeMetrics = useCallback(
    (typedStr: string, targetStr: string, elapsedSec: number, keys: number, errs: number) => {
      const mins = Math.max(elapsedSec / 60, 1 / 60);
      let correctChars = 0;
      for (let i = 0; i < typedStr.length; i++) {
        if (typedStr[i] === targetStr[i]) correctChars += 1;
      }
      const netWpm = Math.max(0, Math.round(correctChars / 5 / mins));
      const rawWpm = Math.max(netWpm, Math.round(keys / 5 / mins));
      const accuracy =
        keys > 0 ? Math.max(0, Math.min(100, Math.round(((keys - errs) / keys) * 100))) : 100;
      return { netWpm, rawWpm, accuracy, correctChars };
    },
    []
  );

  const finishTest = useCallback(
    (actualElapsedSec: number) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setStatus('FINISHED');
      if (!examMode) {
        soundEngine.playVictory();
      }

      const mins = Math.max(actualElapsedSec / 60, 1 / 60);
      const baseMetrics = computeMetrics(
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
    [computeMetrics, difficulty, examMode, onTestComplete]
  );

  useEffect(() => {
    if (status !== 'RUNNING') return;

    const timer = window.setInterval(() => {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      const { netWpm, rawWpm } = computeMetrics(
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
  }, [status, duration, computeMetrics, finishTest]);

  const handleTyping = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (status === 'FINISHED') return;
    const nextVal = e.target.value.replace(/\r?\n/g, ' ');

    if (status === 'IDLE' && nextVal.length > 0) {
      startedAtRef.current = Date.now();
      setStatus('RUNNING');
    }

    if (nextVal.length > typed.length) {
      const idx = nextVal.length - 1;
      const expectedChar = text[idx];
      const typedChar = nextVal[idx];
      setTotalKeystrokes((k) => k + 1);

      if (expectedChar !== undefined && typedChar !== expectedChar) {
        setTotalErrors((err) => err + 1);
        secErrorsRef.current += 1;
        const keyLabel = expectedChar === ' ' ? 'Space' : expectedChar;
        setMistakeMap((prev) => ({ ...prev, [keyLabel]: (prev[keyLabel] || 0) + 1 }));
        if (!examMode) {
          soundEngine.playError();
        }
      } else if (!examMode) {
        soundEngine.playKeyClick();
      }
    }

    setTyped(nextVal);

    if (nextVal.length >= text.length) {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      finishTest(elapsedSec);
    }
  };

  const examEvaluation = useMemo(() => {
    if (status !== 'FINISHED' || !examMode) return null;
    return evaluateFinalExam(typed, text);
  }, [status, examMode, typed, text]);

  const elapsedNow = status === 'IDLE' ? 0 : Math.max(1, duration - timeLeft);
  const liveMetrics = useMemo(() => {
    const base = computeMetrics(typed, text, Math.max(1, elapsedNow), totalKeystrokes, totalErrors);
    if (status === 'FINISHED' && examEvaluation) {
      const mins = Math.max(Math.max(1, duration - timeLeft) / 60, 1 / 60);
      const netWpm = Math.max(0, Math.round(examEvaluation.correctChars / 5 / mins));
      const rawWpm = Math.max(netWpm, Math.round(typed.length / 5 / mins));
      return {
        netWpm,
        rawWpm,
        accuracy: examEvaluation.accuracy,
        correctChars: examEvaluation.correctChars,
      };
    }
    return base;
  }, [computeMetrics, typed, text, elapsedNow, totalKeystrokes, totalErrors, status, examEvaluation, duration, timeLeft]);

  const displayErrors = status === 'FINISHED' && examEvaluation ? examEvaluation.finalErrors : totalErrors;

  const consistencyScore = useMemo(() => {
    const vals = samples.map((s) => s.wpm).filter((v) => v > 0);
    if (vals.length < 2) return liveMetrics.accuracy;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const std = Math.sqrt(vals.reduce((a, v) => a + Math.pow(v - mean, 2), 0) / vals.length);
    return Math.max(20, Math.min(100, Math.round(100 - (std / Math.max(mean, 1)) * 100)));
  }, [samples, liveMetrics.accuracy]);

  const problemKeys = useMemo(() => {
    const source = status === 'FINISHED' && examEvaluation ? examEvaluation.weakMap : mistakeMap;
    return Object.entries(source)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [status, examEvaluation, mistakeMap]);

  const chartData = useMemo(() => {
    if (samples.length < 2) return null;
    const W = 680;
    const H = 190;
    const padX = 36;
    const padY = 20;
    const maxWpm = Math.max(60, ...samples.map((s) => Math.max(s.wpm, s.rawWpm))) + 10;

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

  const visibleSlice = useMemo(() => {
    const start = Math.max(0, Math.floor(typed.length / 80) * 80 - 20);
    const clampedStart = start > 0 ? text.indexOf(' ', start) + 1 : 0;
    const end = Math.min(text.length, clampedStart + 260);
    return { start: clampedStart, slice: text.slice(clampedStart, end) };
  }, [text, typed.length]);

  const contentToggles: { key: keyof TestContentOptions; label: string }[] = [
    { key: 'includeCapitals', label: 'Capitals' },
    { key: 'includeNumbers', label: 'Numbers' },
    { key: 'includePunctuation', label: 'Punctuation' },
    { key: 'includeSymbols', label: 'Symbols' },
  ];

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

          <div className="surface-card border border-slate-800/80 rounded-xl p-6 sm:p-8 space-y-5">
            {examMode ? (
              <div
                onClick={() => inputRef.current?.focus()}
                className="font-mono text-lg sm:text-xl leading-relaxed tracking-wide text-slate-200 select-none break-words max-h-[240px] overflow-y-auto pr-2 cursor-text"
              >
                {text}
              </div>
            ) : (
              <div
                onClick={() => inputRef.current?.focus()}
                className="font-mono text-xl sm:text-2xl leading-relaxed tracking-wide select-none break-words cursor-text"
              >
                {visibleSlice.slice.split('').map((char, offset) => {
                  const absIndex = visibleSlice.start + offset;
                  const typedChar = typed[absIndex];
                  let cls = 'text-slate-500';
                  if (typedChar !== undefined) {
                    cls =
                      typedChar === char
                        ? 'text-emerald-400'
                        : 'text-rose-400 bg-rose-500/20 rounded-sm';
                  } else if (absIndex === typed.length) {
                    cls = 'text-white border-b-2 border-[#E11D48] animate-caret';
                  }
                  return (
                    <span key={absIndex} className={cls}>
                      {char}
                    </span>
                  );
                })}
              </div>
            )}

            <textarea
              ref={inputRef}
              rows={4}
              value={typed}
              onChange={handleTyping}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                }
              }}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Start typing here..."
              className="w-full min-h-[150px] p-4 sm:p-5 rounded-lg bg-[#0B0F17] border border-slate-700/80 focus:border-[#E11D48] font-mono text-lg sm:text-xl leading-relaxed text-white placeholder:text-slate-600 focus:outline-none transition-colors resize-y"
            />

            <div className="flex justify-end text-[11px] font-mono-tabular text-slate-500">
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-400">Tab</kbd>
                {' + '}
                <kbd className="px-1.5 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-400">Enter</kbd>
                {' for instant new passage'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Post-Test Analysis */}
      {status === 'FINISHED' && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-6 animate-pop-in">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 text-white">
              <BarChart3 className="w-5 h-5 text-[#E11D48]" />
              <h2 className="font-display text-2xl font-bold">
                {formatDurationLabel(duration)} · {difficulty.charAt(0).toUpperCase() + difficulty.slice(1)}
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
              <div className="text-xs text-slate-500">WPM</div>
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
              <div className="text-xs text-slate-500">Raw WPM</div>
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
                aria-label="WPM over time chart"
              >
                <defs>
                  <linearGradient id="wpmFill" x1="0" y1="0" x2="0" y2="1">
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

                <path d={chartData.areaPath} fill="url(#wpmFill)" />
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
              <span>Correct <strong className="text-emerald-400">{liveMetrics.correctChars}</strong></span>
              <span>Errors <strong className="text-rose-400">{displayErrors}</strong></span>
              {problemKeys.length > 0 && (
                <span>
                  Weak:{' '}
                  {problemKeys.map(([key, count], i) => (
                    <span key={key}>
                      <strong className="text-white">{key}</strong>({count})
                      {i < problemKeys.length - 1 ? ', ' : ''}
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
              <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80 font-mono text-sm leading-relaxed flex flex-wrap gap-x-2.5 gap-y-1.5 max-h-48 overflow-y-auto">
                {wordReview.map((item, idx) =>
                  item.ok ? (
                    <span key={idx} className="text-emerald-400/90">
                      {item.expected}
                    </span>
                  ) : (
                    <span key={idx} className="text-rose-400 bg-rose-500/15 rounded px-1">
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
