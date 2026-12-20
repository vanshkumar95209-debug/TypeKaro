export type AppTab = 'race' | 'arcade' | 'friends' | 'test' | 'learn' | 'leaderboard';

export type GameMode = 'racing' | 'meteor' | 'sprint' | 'runner' | 'siege' | 'highway' | 'test' | 'hindi-test';
export type FriendGameMode = 'race' | 'tug' | 'bomb';
export type Difficulty = 'beginner' | 'intermediate' | 'pro';
export type CarColor = 'crimson' | 'amber' | 'cobalt' | 'emerald' | 'ivory';
export type KeyboardRowCategory = 'home' | 'top' | 'bottom' | 'numbers';
export type HindiKeyboardLayout = 'inscript' | 'remington' | 'system';

export interface HindiTestContentOptions {
  includeMatras: boolean;
  includeConjuncts: boolean;
  includePunctuation: boolean;
  includeNumbers: boolean;
}

export interface CarPalette {
  id: CarColor;
  label: string;
  body: string;
  accent: string;
  stripe: string;
}

export const CAR_PALETTES: Record<CarColor, CarPalette> = {
  crimson: {
    id: 'crimson',
    label: 'Scuderia Red',
    body: '#E11D48',
    accent: '#FB7185',
    stripe: '#FFF1F2',
  },
  amber: {
    id: 'amber',
    label: 'Papaya Gold',
    body: '#F59E0B',
    accent: '#FCD34D',
    stripe: '#1E293B',
  },
  cobalt: {
    id: 'cobalt',
    label: 'Circuit Blue',
    body: '#2563EB',
    accent: '#60A5FA',
    stripe: '#EFF6FF',
  },
  emerald: {
    id: 'emerald',
    label: 'British Green',
    body: '#059669',
    accent: '#34D399',
    stripe: '#ECFDF5',
  },
  ivory: {
    id: 'ivory',
    label: 'Silver Arrow',
    body: '#E2E8F0',
    accent: '#94A3B8',
    stripe: '#E11D48',
  },
};

export interface UserProfile {
  uid: string;
  displayName: string;
  bestWpm: number;
  avgAccuracy: number;
  totalRaces: number;
  totalTests: number;
  completedLessons: string[];
  carColor: CarColor;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  id: string;
  uid: string;
  displayName: string;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  score: number;
  mode: GameMode;
  difficulty: Difficulty;
  carColor: CarColor;
  isPublic: true;
  createdAtMs: number;
}

export interface TestResultRecord {
  id: string;
  uid: string;
  mode: GameMode;
  difficulty: Difficulty;
  durationSec: number;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  consistency: number;
  errors: number;
  createdAtMs: number;
}

export interface RoomPlayer {
  id: string;
  name: string;
  carColor: CarColor;
  ready: boolean;
  progress: number;
  wpm: number;
  accuracy: number;
  finishedAt: number | null;
  finishRank: number | null;
  connected: boolean;
  // Multiplayer arcade fields
  team?: 'left' | 'right';
  pulls?: number;
  hearts?: number;
  eliminated?: boolean;
  defuses?: number;
}

export interface RaceRoomState {
  code: string;
  hostId: string;
  gameMode: FriendGameMode;
  difficulty: Difficulty;
  status: 'LOBBY' | 'COUNTDOWN' | 'RACING' | 'FINISHED';
  passage: string;
  countdown: number;
  startedAt: number | null;
  players: RoomPlayer[];
  // Tug-of-War state
  ropePos?: number; // -100 (left wins) to +100 (right wins)
  tugTimeLeft?: number;
  tugWords?: string[];
  tugWinner?: 'left' | 'right' | 'draw' | null;
  // Bomb Pass state
  bombHolderId?: string | null;
  bombWord?: string;
  bombTyped?: string;
  bombTimeLeftMs?: number;
  bombMaxTimeMs?: number;
  bombRound?: number;
  bombLastBoomName?: string | null;
  bombWinnerId?: string | null;
}

export interface TestContentOptions {
  includeCapitals: boolean;
  includeNumbers: boolean;
  includePunctuation: boolean;
  includeSymbols: boolean;
}

export interface AcademyLesson {
  id: string;
  number: number;
  rowCategory: KeyboardRowCategory;
  rowLabel: string;
  title: string;
  focusLabel: string;
  description: string;
  postureTip: string;
  targetKeys: string[];
  minAccuracy: number;
  targetWpm: number;
  drills: string[];
}

export type GovExamId =
  | 'ssc-chsl'
  | 'ssc-cgl'
  | 'upsssc'
  | 'rrb-ntpc'
  | 'dsssb-police'
  | 'high-court';

export interface GovExamTest {
  id: string;
  testNumber: number;
  title: string;
  level: 'Standard' | 'Moderate' | 'Challenging';
  passage: string;
  wordCount: number;
  charCount: number;
}

export interface GovExamProfile {
  id: GovExamId;
  name: string;
  shortName: string;
  postName: string;
  requiredWpm: number;
  requiredAccuracy: number;
  maxErrorPercent: number;
  durationSec: number;
  targetKeystrokes: number;
  backspaceAllowed: boolean;
  difficulty: Difficulty;
  instructions: string[];
  tests: GovExamTest[];
}

export interface GovExamAttempt {
  examId: GovExamId;
  testId: string;
  testNumber: number;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  errorPercent: number;
  keystrokes: number;
  passed: boolean;
  completedAtMs: number;
}

export type NotepadLanguageMode = 'english' | 'inscript' | 'remington' | 'system';

export interface SavedNote {
  id: string;
  title: string;
  mode: NotepadLanguageMode;
  locked: boolean;
  content?: string;
  encrypted?: {
    ciphertext: string;
    iv: string;
    salt: string;
  };
  wordCount: number;
  charCount: number;
  updatedAtMs: number;
}
