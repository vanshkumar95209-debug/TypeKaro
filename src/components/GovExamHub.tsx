import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  EyeOff,
  RotateCcw,
  ShieldAlert,
  Target,
  XCircle,
} from 'lucide-react';
import { GOV_EXAMS } from '../data/govExams';
import { evaluateFinalExam } from '../lib/examAccuracy';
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
      const mins = Math.max(safeElapsed / 60, 1 / 60);
      const examEval = evaluateFinalExam(finalTyped, passageRef.current);
      const netWpm = Math.max(0, Math.round(examEval.correctChars / 5 / mins));
      const grossWpm = Math.max(netWpm, Math.round(finalTyped.length / 5 / mins));
      const accuracy =
        examEval.comparedChars > 0
          ? Number(
              Math.max(
                0,
                Math.min(
                  100,
                  ((examEval.comparedChars - examEval.finalErrors) / examEval.comparedChars) * 100
                )
              ).toFixed(1)
            )
          : 100;
      const errorPercent = Number(Math.max(0, 100 - accuracy).toFixed(1));

      const passed =
        netWpm >= exam.requiredWpm &&
        accuracy >= exam.requiredAccuracy &&
        finalTyped.length >= 25;

      const attempt: GovExamAttempt = {
        examId: exam.id,
        testId: currentTest.id,
        testNumber: currentTest.testNumber,
        wpm: netWpm,
        rawWpm: grossWpm,
        accuracy,
        errorPercent,
        keystrokes: finalTyped.length,
        passed,
        completedAtMs: Date.now(),
      };
      onSaveAttempt(attempt);

      const wpmVals = samplesRef.current.map((s) => s.wpm).filter((v) => v > 0);
      let consistency = Math.round(accuracy);
      if (wpmVals.length >= 2) {
        const mean = wpmVals.reduce((a, b) => a + b, 0) / wpmVals.length;
        const variance =
          wpmVals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / wpmVals.length;
        consistency = Math.max(
          20,
          Math.min(100, Math.round(100 - (Math.sqrt(variance) / Math.max(mean, 1)) * 100))
        );
      }

      if (netWpm > 0) {
        onRecordRun({
          wpm: netWpm,
          rawWpm: grossWpm,
          accuracy: Math.round(accuracy),
          score: Math.round(netWpm * (accuracy / 100) * 14),
          difficulty: exam.difficulty,
          durationSec: safeElapsed,
          errors: examEval.finalErrors,
          consistency,
        }).catch(() => {});
      }
    },
    [currentTest.id, currentTest.testNumber, exam, onRecordRun, onSaveAttempt]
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

      const remaining = Math.max(0, exam.durationSec - elapsedSec);
      setTimeLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        finishExamSession(exam.durationSec);
      }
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
      }
    }

    setTyped(nextVal);
    typedRef.current = nextVal;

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

  const examEvaluation = useMemo(() => {
    if (stage !== 'RESULT') return null;
    return evaluateFinalExam(typed, currentTest.passage);
  }, [stage, typed, currentTest.passage]);

  const liveMetrics = useMemo(() => {
    if (stage === 'RESULT' && examEvaluation) {
      const mins = Math.max(Math.max(1, elapsedRecorded) / 60, 1 / 60);
      const netWpm = Math.max(0, Math.round(examEvaluation.correctChars / 5 / mins));
      const grossWpm = Math.max(netWpm, Math.round(typed.length / 5 / mins));
      const accuracy =
        examEvaluation.comparedChars > 0
          ? Number(
              Math.max(
                0,
                Math.min(
                  100,
                  ((examEvaluation.comparedChars - examEvaluation.finalErrors) /
                    examEvaluation.comparedChars) *
                    100
                )
              ).toFixed(1)
            )
          : 100;
      const errorPercent = Number(Math.max(0, 100 - accuracy).toFixed(1));
      return {
        netWpm,
        grossWpm,
        accuracy,
        errorPercent,
        correctChars: examEvaluation.correctChars,
        wrongChars: examEvaluation.finalErrors,
      };
    }
    return computeExamMetrics(typed, currentTest.passage, Math.max(1, elapsedNow), totalKeystrokes);
  }, [stage, examEvaluation, elapsedRecorded, typed, currentTest.passage, computeExamMetrics, elapsedNow, totalKeystrokes]);

  const finalPassed =
    liveMetrics.netWpm >= exam.requiredWpm &&
    liveMetrics.accuracy >= exam.requiredAccuracy &&
    typed.length >= 25;

  const problemKeys = useMemo(() => {
    const source = stage === 'RESULT' && examEvaluation ? examEvaluation.weakMap : mistakeMap;
    return Object.entries(source)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [stage, examEvaluation, mistakeMap]);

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
        <div className="w-full max-w-6xl mx-auto surface-card border border-slate-800/80 rounded-xl p-6 sm:p-8 space-y-6 animate-pop-in">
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

          {/* Strict Exam Mode Info & Primary CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800/70">
            <div className="flex items-center gap-2 text-xs text-amber-300">
              <EyeOff className="w-4 h-4 shrink-0" />
              <span>
                Strict Exam Mode · Live errors &amp; stats stay off until time ends
              </span>
            </div>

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
              <span className="text-xs font-sans text-amber-300/90 flex items-center gap-1.5">
                <EyeOff className="w-3.5 h-3.5" />
                Exam Mode · Live stats hidden
              </span>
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

          {/* Exam Passage & Typing Sheet (Strict Exam Mode: uniform plain text, no progress giveaways) */}
          <div className="surface-card border border-slate-800/80 rounded-xl p-5 sm:p-6 space-y-5">
            {/* Scrollable Plain Exam Passage */}
            <div
              ref={passageBoxRef}
              onClick={() => textareaRef.current?.focus()}
              className="max-h-[260px] overflow-y-auto pr-2 font-mono text-lg sm:text-xl leading-relaxed tracking-wide text-slate-200 select-none break-words cursor-text"
            >
              {currentTest.passage}
            </div>

            {/* Spacious Exam Typing Input Area */}
            <div className="space-y-2">
              <textarea
                ref={textareaRef}
                rows={4}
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
                    : `Type the first character to start your ${Math.round(exam.durationSec / 60)}-minute ${exam.shortName} exam timer...`
                }
                className="w-full min-h-[160px] p-4 sm:p-5 rounded-lg bg-[#0B0F17] border border-slate-700/80 focus:border-[#E11D48] font-mono text-lg sm:text-xl leading-relaxed text-white placeholder:text-slate-600 focus:outline-none resize-y"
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
                      {exam.backspaceAllowed ? 'Backspace Allowed' : 'Backspace Locked'}
                    </span>
                  )}
                </span>
                <span>Results revealed on submit or time end</span>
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

          {examEvaluation && examEvaluation.review.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-slate-800/80">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-300">Exam Review</span>
                <span>
                  <strong className="text-emerald-400">
                    {examEvaluation.review.filter((w) => w.ok).length}
                  </strong>
                  /{examEvaluation.review.length} words correct
                </span>
              </div>
              <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80 font-mono text-sm leading-relaxed flex flex-wrap gap-x-2.5 gap-y-1.5 max-h-52 overflow-y-auto">
                {examEvaluation.review.map((item, idx) =>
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
    </section>
  );
};
