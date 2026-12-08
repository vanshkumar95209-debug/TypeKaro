import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldAlert,
  Target,
  XCircle,
} from 'lucide-react';
import { GOV_EXAMS } from '../data/govExams';
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import type {
  Difficulty,
  GovExamAttempt,
  GovExamId,
  GovExamProfile,
  GovExamTest,
} from '../types/game';

interface GovExamHubProps {
  attempts: Record<string, GovExamAttempt>;
  onSaveAttempt: (attempt: GovExamAttempt) => void;
  onRecordRun: (result: {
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

type ExamStage = 'CATALOG' | 'INSTRUCTIONS' | 'RUNNING' | 'RESULT';

interface SecondSample {
  second: number;
  wpm: number;
  rawWpm: number;
  errorsInSec: number;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const GovExamHub: React.FC<GovExamHubProps> = ({
  attempts,
  onSaveAttempt,
  onRecordRun,
}) => {
  const [selectedExamId, setSelectedExamId] = useState<GovExamId>('ssc-chsl');
  const [selectedTestNum, setSelectedTestNum] = useState<number>(1);
  const [stage, setStage] = useState<ExamStage>('CATALOG');
  const [liveHighlight, setLiveHighlight] = useState<boolean>(true);

  // Active exam session state
  const [typed, setTyped] = useState('');
  const [hasStarted, setHasStarted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(600);
  const [elapsedRecorded, setElapsedRecorded] = useState(0);
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [rawErrors, setRawErrors] = useState(0);
  const [backspacesUsed, setBackspacesUsed] = useState(0);
  const [backspaceNotice, setBackspaceNotice] = useState(false);
  const [mistakeMap, setMistakeMap] = useState<Record<string, number>>({});
  const [samples, setSamples] = useState<SecondSample[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeCharRef = useRef<HTMLSpanElement | null>(null);
  const passageBoxRef = useRef<HTMLDivElement | null>(null);
  const typedRef = useRef('');
  const passageRef = useRef('');
  const totalKeystrokesRef = useRef(0);
  const secErrorsRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const samplesRef = useRef<SecondSample[]>([]);
  const finishedGuardRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);
  const usedTestNumsRef = useRef<Record<string, number[]>>({});

  const exam: GovExamProfile = useMemo(
    () => GOV_EXAMS.find((e) => e.id === selectedExamId) || GOV_EXAMS[0],
    [selectedExamId]
  );

  const currentTest: GovExamTest = useMemo(
    () => exam.tests.find((t) => t.testNumber === selectedTestNum) || exam.tests[0],
    [exam, selectedTestNum]
  );

  useEffect(() => {
    typedRef.current = typed;
  }, [typed]);

  useEffect(() => {
    passageRef.current = currentTest.passage;
  }, [currentTest.passage]);

  useEffect(() => {
    totalKeystrokesRef.current = totalKeystrokes;
  }, [totalKeystrokes]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Auto-scroll active character gently into view inside the passage container
  useEffect(() => {
    if (stage !== 'RUNNING') return;
    const activeEl = activeCharRef.current;
    const container = passageBoxRef.current;
    if (!activeEl || !container) return;

    const topRel = activeEl.offsetTop - container.offsetTop;
    const targetScroll = Math.max(0, topRel - container.clientHeight * 0.35);
    if (Math.abs(container.scrollTop - targetScroll) > 36) {
      container.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  }, [typed.length, stage]);

  const examStats = useMemo(() => {
    let passed = 0;
    let attempted = 0;
    for (const t of exam.tests) {
      const rec = attempts[t.id];
      if (rec) {
        attempted += 1;
        if (rec.passed) passed += 1;
      }
    }
    return { passed, attempted };
  }, [exam, attempts]);

  const computeExamMetrics = useCallback(
    (typedStr: string, targetStr: string, elapsedSec: number, rawKeys: number) => {
      const mins = Math.max(elapsedSec / 60, 1 / 60);
      let correctChars = 0;
      for (let i = 0; i < typedStr.length; i++) {
        if (typedStr[i] === targetStr[i]) correctChars += 1;
      }
      const wrongChars = Math.max(0, typedStr.length - correctChars);
      const netWpm = Math.max(0, Math.round(correctChars / 5 / mins));
      const grossWpm = Math.max(netWpm, Math.round(Math.max(typedStr.length, rawKeys) / 5 / mins));
      const errorPercent =
        typedStr.length > 0 ? Number(((wrongChars / typedStr.length) * 100).toFixed(1)) : 0;
      const accuracy =
        typedStr.length > 0 ? Number(Math.max(0, 100 - errorPercent).toFixed(1)) : 100;
      return { netWpm, grossWpm, accuracy, errorPercent, correctChars, wrongChars };
    },
    []
  );

  const openInstructions = (testNum: number) => {
    setSelectedTestNum(testNum);
    setStage('INSTRUCTIONS');
  };

  const startExamSession = useCallback(
    (targetExam: GovExamProfile = exam, explicitTestNum?: number) => {
      const testNumberToUse = explicitTestNum ?? selectedTestNum;
      const targetTest =
        targetExam.tests.find((t) => t.testNumber === testNumberToUse) || targetExam.tests[0];
      const usedForExam = usedTestNumsRef.current[targetExam.id] || [];
      if (!usedForExam.includes(targetTest.testNumber)) {
        usedTestNumsRef.current[targetExam.id] = [...usedForExam, targetTest.testNumber];
      }

      finishedGuardRef.current = false;
      passageRef.current = targetTest.passage;
      setTyped('');
      typedRef.current = '';
      setHasStarted(false);
      setTimeLeft(targetExam.durationSec);
      setElapsedRecorded(0);
      setTotalKeystrokes(0);
      totalKeystrokesRef.current = 0;
      setRawErrors(0);
      setBackspacesUsed(0);
      setBackspaceNotice(false);
      setMistakeMap({});
      setSamples([]);
      samplesRef.current = [];
      secErrorsRef.current = 0;
      startedAtRef.current = null;
      setStage('RUNNING');
      window.setTimeout(() => {
        if (passageBoxRef.current) passageBoxRef.current.scrollTop = 0;
        textareaRef.current?.focus();
      }, 40);
    },
    [exam, selectedTestNum]
  );

  const restartWithFreshPassage = useCallback(() => {
    const usedForExam = usedTestNumsRef.current[exam.id] || [selectedTestNum];
    const remaining = exam.tests
      .map((t) => t.testNumber)
      .filter((num) => !usedForExam.includes(num));

    let nextTestNum: number;
    if (remaining.length > 0) {
      nextTestNum = remaining[0];
    } else {
      // All 20 tests cycled — start a new cycle excluding the immediate current test
      const pool = exam.tests.map((t) => t.testNumber).filter((n) => n !== selectedTestNum);
      nextTestNum = pool[0] ?? 1;
      usedTestNumsRef.current[exam.id] = [];
    }

    setSelectedTestNum(nextTestNum);
    startExamSession(exam, nextTestNum);
  }, [exam, selectedTestNum, startExamSession]);

  const { tabArmed } = useTabEnterRestart(
    restartWithFreshPassage,
    stage === 'RUNNING' || stage === 'RESULT'
  );

  const finishExamSession = useCallback(
    (actualElapsedSec: number) => {
      if (finishedGuardRef.current) return;
      finishedGuardRef.current = true;

      const safeElapsed = Math.max(1, Math.min(exam.durationSec, Math.round(actualElapsedSec)));
      setElapsedRecorded(safeElapsed);
      setStage('RESULT');

      const finalTyped = typedRef.current;
      const metrics = computeExamMetrics(
        finalTyped,
        passageRef.current,
        safeElapsed,
        totalKeystrokesRef.current
      );

      const passed =
        metrics.netWpm >= exam.requiredWpm &&
        metrics.accuracy >= exam.requiredAccuracy &&
        finalTyped.length >= 25;

      if (passed) {
        soundEngine.playVictory();
      } else {
        soundEngine.playError();
      }

      const attempt: GovExamAttempt = {
        examId: exam.id,
        testId: currentTest.id,
        testNumber: currentTest.testNumber,
        wpm: metrics.netWpm,
        rawWpm: metrics.grossWpm,
        accuracy: metrics.accuracy,
        errorPercent: metrics.errorPercent,
        keystrokes: finalTyped.length,
        passed,
        completedAtMs: Date.now(),
      };
      onSaveAttempt(attempt);

      const wpmVals = samplesRef.current.map((s) => s.wpm).filter((v) => v > 0);
      let consistency = Math.round(metrics.accuracy);
      if (wpmVals.length >= 2) {
        const mean = wpmVals.reduce((a, b) => a + b, 0) / wpmVals.length;
        const variance =
          wpmVals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / wpmVals.length;
        consistency = Math.max(
          20,
          Math.min(100, Math.round(100 - (Math.sqrt(variance) / Math.max(mean, 1)) * 100))
        );
      }

      if (metrics.netWpm > 0) {
        onRecordRun({
          wpm: metrics.netWpm,
          rawWpm: metrics.grossWpm,
          accuracy: Math.round(metrics.accuracy),
          score: Math.round(metrics.netWpm * (metrics.accuracy / 100) * 14),
          difficulty: exam.difficulty,
          durationSec: safeElapsed,
          errors: metrics.wrongChars,
          consistency,
        }).catch(() => {});
      }
    },
    [computeExamMetrics, currentTest.id, currentTest.testNumber, exam, onRecordRun, onSaveAttempt]
  );

  // Exam countdown timer
  useEffect(() => {
    if (stage !== 'RUNNING' || !hasStarted) return;

    const timer = window.setInterval(() => {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      const { netWpm, grossWpm } = computeExamMetrics(
        typedRef.current,
        passageRef.current,
        elapsedSec,
        totalKeystrokesRef.current
      );

      // Sample every second for short runs, or thin gently while keeping smooth graph
      const sample: SecondSample = {
        second: elapsedSec,
        wpm: netWpm,
        rawWpm: grossWpm,
        errorsInSec: secErrorsRef.current,
      };
      secErrorsRef.current = 0;
      samplesRef.current = [...samplesRef.current, sample];
      setSamples(samplesRef.current);

      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          finishExamSession(exam.durationSec);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [stage, hasStarted, exam.durationSec, computeExamMetrics, finishExamSession]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      return;
    }

    if ((e.key === 'Backspace' || e.key === 'Delete') && !exam.backspaceAllowed) {
      e.preventDefault();
      soundEngine.playError();
      setBackspaceNotice(true);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => setBackspaceNotice(false), 1800);
      return;
    }

    if (e.key === 'Backspace' && exam.backspaceAllowed && typed.length > 0) {
      setBackspacesUsed((b) => b + 1);
    }
  };

  const handleTypingChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (stage !== 'RUNNING') return;
    const nextVal = e.target.value.replace(/\r?\n/g, ' ');

    // Enforce disabled backspace even on mobile/virtual keyboards
    if (!exam.backspaceAllowed && nextVal.length < typed.length) {
      soundEngine.playError();
      setBackspaceNotice(true);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => setBackspaceNotice(false), 1800);
      return;
    }

    if (!hasStarted && nextVal.length > 0) {
      startedAtRef.current = Date.now();
      setHasStarted(true);
    }

    if (nextVal.length > typed.length) {
      const addedCount = nextVal.length - typed.length;
      setTotalKeystrokes((k) => k + addedCount);

      const idx = nextVal.length - 1;
      const expectedChar = currentTest.passage[idx];
      const typedChar = nextVal[idx];

      if (expectedChar !== undefined && typedChar !== expectedChar) {
        setRawErrors((err) => err + 1);
        secErrorsRef.current += 1;
        const label = expectedChar === ' ' ? 'Space' : expectedChar;
        setMistakeMap((prev) => ({ ...prev, [label]: (prev[label] || 0) + 1 }));
        soundEngine.playError();
      } else {
        soundEngine.playKeyClick();
      }
    }

    setTyped(nextVal);

    if (nextVal.length >= currentTest.passage.length) {
      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      finishExamSession(elapsedSec);
    }
  };

  const elapsedNow =
    stage === 'RESULT'
      ? Math.max(1, elapsedRecorded)
      : hasStarted
        ? Math.max(1, exam.durationSec - timeLeft)
        : 0;

  const liveMetrics = useMemo(
    () =>
      computeExamMetrics(
        typed,
        currentTest.passage,
        Math.max(1, elapsedNow),
        totalKeystrokes
      ),
    [computeExamMetrics, typed, currentTest.passage, elapsedNow, totalKeystrokes]
  );

  const finalPassed =
    liveMetrics.netWpm >= exam.requiredWpm &&
    liveMetrics.accuracy >= exam.requiredAccuracy &&
    typed.length >= 25;

  const problemKeys = useMemo(
    () =>
      Object.entries(mistakeMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6),
    [mistakeMap]
  );

  const chartData = useMemo(() => {
    if (samples.length < 2) return null;
    // Downsample gently if more than 60 points so 15-minute charts stay crisp
    const step = Math.max(1, Math.ceil(samples.length / 60));
    const pts = samples.filter((_, i) => i % step === 0 || i === samples.length - 1);
    if (pts.length < 2) return null;

    const W = 680;
    const H = 180;
    const padX = 36;
    const padY = 20;
    const maxWpm = Math.max(
      exam.requiredWpm + 15,
      ...pts.map((s) => Math.max(s.wpm, s.rawWpm))
    ) + 8;

    const toX = (i: number) => padX + (i / (pts.length - 1)) * (W - padX * 2);
    const toY = (val: number) => H - padY - (val / maxWpm) * (H - padY * 2);

    const wpmPath = pts
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(s.wpm).toFixed(1)}`)
      .join(' ');
    const rawPath = pts
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(s.rawWpm).toFixed(1)}`)
      .join(' ');
    const areaPath = `${wpmPath} L ${toX(pts.length - 1).toFixed(1)} ${(H - padY).toFixed(1)} L ${toX(0).toFixed(1)} ${(H - padY).toFixed(1)} Z`;
    const targetY = toY(exam.requiredWpm);

    return { W, H, padX, padY, maxWpm, toX, toY, wpmPath, rawPath, areaPath, targetY };
  }, [samples, exam.requiredWpm]);

  const progressPct = Math.min(
    100,
    Math.round((typed.length / Math.max(1, currentTest.passage.length)) * 100)
  );

  return (
    <section className="space-y-5">
      {/* Stage 1: Exam Catalog & 20 Ready Tests */}
      {stage === 'CATALOG' && (
        <>
          {/* Exam Switcher */}
          <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-2 flex items-center gap-1 overflow-x-auto">
            {GOV_EXAMS.map((item) => {
              const active = item.id === exam.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedExamId(item.id);
                    setSelectedTestNum(1);
                  }}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#E11D48] text-white'
                      : 'text-slate-400 hover:text-white hover:bg-[#0B0F17]/60'
                  }`}
                >
                  {item.shortName}
                </button>
              );
            })}
          </div>

          {/* Exam Official Criteria Bar */}
          <div className="surface-card border border-slate-800/80 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="font-display text-2xl font-bold text-white">{exam.name}</h1>
                <span className="text-xs text-slate-400">{exam.postName}</span>
              </div>
              <div className="text-xs text-slate-400 font-mono-tabular flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>20 Ready Tests</span>
                <span aria-hidden="true">·</span>
                <span>{examStats.passed}/20 Passed</span>
                <span aria-hidden="true">·</span>
                <span>
                  Backspace {exam.backspaceAllowed ? 'Allowed' : 'Disabled'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 font-mono-tabular text-sm">
              <div>
                <div className="text-xs text-slate-500">Speed</div>
                <div className="text-lg font-bold text-white">{exam.requiredWpm} WPM</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Accuracy</div>
                <div className="text-lg font-bold text-emerald-400">{exam.requiredAccuracy}%</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Time</div>
                <div className="text-lg font-bold text-amber-400">
                  {Math.round(exam.durationSec / 60)} Min
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Keystrokes</div>
                <div className="text-lg font-bold text-slate-200">
                  {exam.targetKeystrokes.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* 20 Ready Tests Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {exam.tests.map((test) => {
              const rec = attempts[test.id];
              return (
                <button
                  key={test.id}
                  type="button"
                  onClick={() => openInstructions(test.testNumber)}
                  className="group text-left surface-card border border-slate-800/80 hover:border-[#E11D48]/70 rounded-xl p-4 flex flex-col justify-between gap-3 interactive-lift cursor-pointer"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-mono-tabular">
                      <span>
                        Test {String(test.testNumber).padStart(2, '0')} · {test.level}
                      </span>
                      {rec?.passed && (
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-400 shrink-0"
                          aria-label="Passed"
                        />
                      )}
                    </div>
                    <h2 className="text-sm font-semibold text-white group-hover:text-[#FB7185] transition-colors leading-snug">
                      {test.title}
                    </h2>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/60 text-xs font-mono-tabular">
                    <span className="text-slate-500">{test.wordCount} words</span>
                    {rec ? (
                      <span className={rec.passed ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                        {rec.passed ? 'Pass' : 'Retry'} · {rec.wpm} WPM
                      </span>
                    ) : (
                      <span className="text-slate-400 group-hover:text-white transition-colors">
                        Start →
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Stage 2: Pre-Test Exam Instructions Briefing */}
      {stage === 'INSTRUCTIONS' && (
        <div className="max-w-3xl mx-auto surface-card border border-slate-800/80 rounded-xl p-6 sm:p-7 space-y-6 animate-pop-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStage('CATALOG')}
              className="text-xs font-medium text-slate-400 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All {exam.shortName} Tests
            </button>
            <span className="text-xs font-mono-tabular text-slate-500">
              Test {String(currentTest.testNumber).padStart(2, '0')} of 20 · {currentTest.wordCount} words
            </span>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-[#FB7185]">
              {exam.name} · {exam.postName}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Test {String(currentTest.testNumber).padStart(2, '0')}: {currentTest.title}
            </h1>
          </div>

          {/* 4-Column Official Qualifying Requirements */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Target className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>Required Speed</span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-white mt-1.5">
                {exam.requiredWpm} <span className="text-sm font-normal text-slate-400">WPM</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Min Accuracy</span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-emerald-400 mt-1.5">
                {exam.requiredAccuracy}%
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                Max {exam.maxErrorPercent}% error
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Time Allowed</span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-amber-400 mt-1.5">
                {Math.round(exam.durationSec / 60)}{' '}
                <span className="text-sm font-normal text-slate-400">Min</span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                {formatClock(exam.durationSec)} countdown
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <ClipboardList className="w-3.5 h-3.5 text-slate-400" />
                <span>Target Keys</span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-white mt-1.5">
                {exam.targetKeystrokes.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Backspace {exam.backspaceAllowed ? 'Allowed' : 'Disabled'}
              </div>
            </div>
          </div>

          {/* Exam Instructions List */}
          <div className="space-y-3 pt-2 border-t border-slate-800/70">
            <h2 className="text-sm font-semibold text-white">Exam Instructions</h2>
            <ol className="space-y-2.5 text-sm text-slate-300">
              {exam.instructions.map((rule, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="font-mono-tabular text-xs text-slate-500 pt-0.5 shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span className="leading-relaxed">{rule}</span>
                </li>
              ))}
            </ol>
          </div>

          {!exam.backspaceAllowed && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Official RRB NTPC rule active: Backspace and Delete keys are locked during this test.
              </span>
            </div>
          )}

          {/* Mode Toggle & Primary CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800/70">
            <button
              type="button"
              onClick={() => setLiveHighlight((prev) => !prev)}
              className="flex items-center gap-2 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {liveHighlight ? (
                <Eye className="w-4 h-4 text-emerald-400" />
              ) : (
                <EyeOff className="w-4 h-4 text-slate-500" />
              )}
              <span>
                Live Error Highlight:{' '}
                <strong className="text-white">{liveHighlight ? 'On' : 'Off (Exam Strict)'}</strong>
              </span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStage('CATALOG')}
                className="px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white bg-[#0B0F17] border border-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => startExamSession(exam)}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                Start Exam Test
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage 3: Active Exam Typing Interface */}
      {stage === 'RUNNING' && (
        <div className="space-y-4">
          {/* Compact Inline Exam Telemetry Bar */}
          <div className="bg-[#121826] border border-slate-800/80 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-display text-base font-bold text-white whitespace-nowrap">
                {exam.shortName} · Test {String(currentTest.testNumber).padStart(2, '0')}
              </span>
              <span className="text-slate-500 hidden sm:inline truncate max-w-[200px]">
                {currentTest.title}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-5 font-mono-tabular text-xs">
              <div>
                <span className="text-slate-500 mr-1.5">TIME</span>
                <strong className={`text-lg ${timeLeft <= 60 ? 'text-rose-400' : 'text-amber-400'}`}>
                  {formatClock(timeLeft)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 mr-1.5">WPM</span>
                <strong
                  className={`text-lg ${
                    !hasStarted
                      ? 'text-white'
                      : liveMetrics.netWpm >= exam.requiredWpm
                        ? 'text-emerald-400'
                        : 'text-white'
                  }`}
                >
                  {hasStarted ? liveMetrics.netWpm : 0}
                </strong>
                <span className="text-slate-500">/{exam.requiredWpm}</span>
              </div>
              <div>
                <span className="text-slate-500 mr-1.5">ACC</span>
                <strong
                  className={`text-lg ${
                    liveMetrics.accuracy >= exam.requiredAccuracy
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {liveMetrics.accuracy}%
                </strong>
                <span className="text-slate-500">/{exam.requiredAccuracy}%</span>
              </div>
              <div>
                <span className="text-slate-500 mr-1.5">KEYS</span>
                <strong className="text-lg text-slate-200">{typed.length}</strong>
                <span className="text-slate-500">/{exam.targetKeystrokes}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {hasStarted && (
                <button
                  type="button"
                  onClick={() => {
                    const elapsed = Math.max(
                      1,
                      Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
                    );
                    finishExamSession(elapsed);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Submit Test
                </button>
              )}
              <button
                type="button"
                onClick={restartWithFreshPassage}
                className={`px-2.5 py-1.5 text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  tabArmed
                    ? 'text-amber-300 bg-amber-500/15 border border-amber-400 animate-tab-armed'
                    : 'text-slate-400 hover:text-white hover:bg-[#0B0F17]'
                }`}
                title="Shortcut: Tab + Enter (New Passage)"
                aria-label="Restart with New Passage"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {tabArmed && <span>Press Enter</span>}
              </button>
              <button
                type="button"
                onClick={() => setStage('CATALOG')}
                className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>

          {/* Exam Passage & Typing Sheet */}
          <div
            onClick={() => textareaRef.current?.focus()}
            className="surface-card border border-slate-800/80 rounded-xl p-5 sm:p-6 space-y-4 cursor-text"
          >
            {/* Progress hairline */}
            <div className="h-1 w-full bg-[#0B0F17] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#E11D48] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Scrollable Exam Passage */}
            <div
              ref={passageBoxRef}
              className="max-h-[260px] overflow-y-auto pr-2 font-mono text-lg sm:text-xl leading-relaxed tracking-wide select-none break-words"
            >
              {currentTest.passage.split('').map((char, idx) => {
                const typedChar = typed[idx];
                const isActive = idx === typed.length;
                let cls = 'text-slate-500';

                if (typedChar !== undefined) {
                  if (liveHighlight) {
                    cls =
                      typedChar === char
                        ? 'text-emerald-400'
                        : 'text-rose-400 bg-rose-500/20 rounded-sm';
                  } else {
                    cls = 'text-slate-300';
                  }
                } else if (isActive) {
                  cls = 'text-white border-b-2 border-[#E11D48] animate-caret';
                }

                return (
                  <span
                    key={idx}
                    ref={isActive ? activeCharRef : null}
                    className={cls}
                  >
                    {char}
                  </span>
                );
              })}
            </div>

            {/* Exam Typing Input Area */}
            <div className="space-y-2">
              <textarea
                ref={textareaRef}
                rows={3}
                value={typed}
                onKeyDown={handleKeyDown}
                onChange={handleTypingChange}
                onPaste={(e) => e.preventDefault()}
                onCopy={(e) => e.preventDefault()}
                onCut={(e) => e.preventDefault()}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={
                  hasStarted
                    ? 'Continue typing...'
                    : `Type the first character to start your ${Math.round(exam.durationSec / 60)}-minute ${exam.shortName} timer...`
                }
                className="w-full px-4 py-3 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-[#E11D48] font-mono text-sm text-white placeholder:text-slate-600 focus:outline-none resize-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono-tabular">
                <span>
                  {backspaceNotice ? (
                    <span className="text-amber-400 font-medium">
                      Backspace is disabled in {exam.shortName} exam mode.
                    </span>
                  ) : (
                    <span>
                      Target: {exam.requiredWpm} WPM · {exam.requiredAccuracy}% Acc ·{' '}
                      {exam.backspaceAllowed ? 'Backspace On' : 'Backspace Locked'}
                    </span>
                  )}
                </span>
                <span>{progressPct}% passage</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stage 4: Official Exam Qualification Result Sheet */}
      {stage === 'RESULT' && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-6 animate-pop-in">
          {/* Pass / Fail Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800/70">
            <div className="flex items-start gap-3">
              {finalPassed ? (
                <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-7 h-7 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2
                    className={`font-display text-2xl sm:text-3xl font-bold ${
                      finalPassed ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {finalPassed ? 'QUALIFIED' : 'NOT QUALIFIED'}
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {exam.name} · Test {String(currentTest.testNumber).padStart(2, '0')}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {finalPassed
                    ? `Met ${exam.requiredWpm} WPM speed and ${exam.requiredAccuracy}% accuracy criteria.`
                    : [
                        liveMetrics.netWpm < exam.requiredWpm
                          ? `Speed short by ${exam.requiredWpm - liveMetrics.netWpm} WPM`
                          : null,
                        liveMetrics.accuracy < exam.requiredAccuracy
                          ? `Accuracy short by ${(exam.requiredAccuracy - liveMetrics.accuracy).toFixed(1)}%`
                          : null,
                        typed.length < 25 ? 'Insufficient characters typed' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                  {elapsedRecorded < exam.durationSec && typed.length < currentTest.passage.length
                    ? ` · Submitted at ${formatClock(elapsedRecorded)} of ${formatClock(exam.durationSec)}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={restartWithFreshPassage}
                title="Shortcut: Tab + Enter"
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  tabArmed
                    ? 'text-amber-300 bg-amber-500/15 border-amber-400 animate-tab-armed'
                    : 'text-slate-200 bg-[#0B0F17] border-slate-800 hover:border-slate-600'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {tabArmed ? 'Press Enter' : 'Restart (New Passage)'}
              </button>
              {currentTest.testNumber < 20 && (
                <button
                  type="button"
                  onClick={() => openInstructions(currentTest.testNumber + 1)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  Next Test ({String(currentTest.testNumber + 1).padStart(2, '0')})
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setStage('CATALOG')}
                className="px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                All Tests
              </button>
            </div>
          </div>

          {/* Score vs Required Criteria Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Net Speed</div>
              <div
                className={`font-mono-tabular text-3xl font-bold mt-1 ${
                  liveMetrics.netWpm >= exam.requiredWpm ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {liveMetrics.netWpm}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                Required {exam.requiredWpm} WPM
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Accuracy</div>
              <div
                className={`font-mono-tabular text-3xl font-bold mt-1 ${
                  liveMetrics.accuracy >= exam.requiredAccuracy
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {liveMetrics.accuracy}%
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                Required {exam.requiredAccuracy}%
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Error Rate</div>
              <div
                className={`font-mono-tabular text-3xl font-bold mt-1 ${
                  liveMetrics.errorPercent <= exam.maxErrorPercent
                    ? 'text-white'
                    : 'text-rose-400'
                }`}
              >
                {liveMetrics.errorPercent}%
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                Max {exam.maxErrorPercent}% allowed
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Keystrokes</div>
              <div className="font-mono-tabular text-3xl font-bold text-white mt-1">
                {typed.length.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                Target {exam.targetKeystrokes.toLocaleString()}
              </div>
            </div>
          </div>

          {/* WPM Pace Curve with Target Speed Line */}
          {chartData && (
            <div className="w-full overflow-x-auto bg-[#0B0F17] border border-slate-800/80 rounded-lg p-3">
              <svg
                viewBox={`0 0 ${chartData.W} ${chartData.H}`}
                className="w-full h-44 min-w-[460px]"
                role="img"
                aria-label="Exam typing speed chart"
              >
                <defs>
                  <linearGradient id="examWpmFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E11D48" stopOpacity="0.22" />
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

                {/* Qualifying Target WPM Reference Line */}
                <line
                  x1={chartData.padX}
                  x2={chartData.W - chartData.padX}
                  y1={chartData.targetY}
                  y2={chartData.targetY}
                  stroke="#34D399"
                  strokeWidth="1.25"
                  strokeDasharray="5 4"
                />
                <text
                  x={chartData.W - chartData.padX - 4}
                  y={chartData.targetY - 5}
                  textAnchor="end"
                  fill="#34D399"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Target {exam.requiredWpm} WPM
                </text>

                <path d={chartData.areaPath} fill="url(#examWpmFill)" />
                <path
                  d={chartData.rawPath}
                  fill="none"
                  stroke="#64748B"
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                />
                <path d={chartData.wpmPath} fill="none" stroke="#E11D48" strokeWidth="2.5" />
              </svg>
            </div>
          )}

          {/* Detailed Inline Breakdown */}
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono-tabular text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Gross <strong className="text-white">{liveMetrics.grossWpm} WPM</strong>
              </span>
              <span>
                Correct <strong className="text-emerald-400">{liveMetrics.correctChars}</strong>
              </span>
              <span>
                Wrong <strong className="text-rose-400">{liveMetrics.wrongChars}</strong>
              </span>
              <span>
                Raw Errors <strong className="text-slate-300">{rawErrors}</strong>
              </span>
              <span>
                Backspaces <strong className="text-slate-300">{backspacesUsed}</strong>
              </span>
              <span>
                Time <strong className="text-white">{formatClock(elapsedRecorded)}</strong>
              </span>
            </div>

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
      )}
    </section>
  );
};
