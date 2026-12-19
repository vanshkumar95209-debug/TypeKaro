export interface ExamWordReview {
  expected: string;
  actual: string;
  ok: boolean;
}

export interface FinalExamEvaluation {
  finalErrors: number;
  comparedChars: number;
  correctChars: number;
  correctWords: number;
  accuracy: number;
  weakMap: Record<string, number>;
  review: ExamWordReview[];
}

/**
 * Evaluates final submitted text against the target passage word-by-word.
 * Errors fixed using Backspace are NOT penalized—only remaining uncorrected
 * mistakes in the final text count toward errors and accuracy.
 */
export function evaluateFinalExam(typedStr: string, targetStr: string): FinalExamEvaluation {
  const expectedWords = targetStr.split(' ');
  const endsWithSpace = /\s$/.test(typedStr);
  const trimmed = typedStr.trim();
  const typedWords = trimmed ? trimmed.split(/\s+/) : [];

  let finalErrors = 0;
  let comparedChars = 0;
  let correctChars = 0;
  let correctWords = 0;
  const weakMap: Record<string, number> = {};
  const review: ExamWordReview[] = [];

  for (let w = 0; w < typedWords.length; w++) {
    const tw = typedWords[w];
    const ew = expectedWords[w] ?? '';
    const isPartialLastWord = w === typedWords.length - 1 && !endsWithSpace;

    if (isPartialLastWord) {
      const limit = Math.min(tw.length, ew.length);
      let wordErrs = 0;
      for (let i = 0; i < limit; i++) {
        comparedChars += 1;
        if (tw[i] === ew[i]) {
          correctChars += 1;
        } else {
          finalErrors += 1;
          wordErrs += 1;
        }
      }
      if (tw.length > ew.length) {
        const extra = tw.length - ew.length;
        comparedChars += extra;
        finalErrors += extra;
        wordErrs += extra;
      }
      const ok = wordErrs === 0;
      if (ok && tw === ew) {
        correctWords += 1;
      }
      if (!ok && ew) {
        weakMap[ew] = (weakMap[ew] || 0) + 1;
      }
      review.push({ expected: ew, actual: tw, ok });
    } else {
      const maxLen = Math.max(tw.length, ew.length);
      let wordErrs = 0;
      for (let i = 0; i < maxLen; i++) {
        comparedChars += 1;
        if (tw[i] !== undefined && tw[i] === ew[i]) {
          correctChars += 1;
        } else {
          finalErrors += 1;
          wordErrs += 1;
        }
      }
      const ok = tw === ew && wordErrs === 0;
      if (ok) {
        correctWords += 1;
        correctChars += 1; // space credit for completed accurate word
      } else if (ew) {
        weakMap[ew] = (weakMap[ew] || 0) + 1;
      }
      review.push({ expected: ew, actual: tw, ok });
    }
  }

  const accuracy =
    comparedChars > 0
      ? Math.max(0, Math.min(100, Math.round(((comparedChars - finalErrors) / comparedChars) * 100)))
      : 100;

  return {
    finalErrors,
    comparedChars,
    correctChars,
    correctWords,
    accuracy,
    weakMap,
    review,
  };
}
