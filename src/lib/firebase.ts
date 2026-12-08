import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  CarColor,
  Difficulty,
  GameMode,
  LeaderboardEntry,
  TestResultRecord,
  UserProfile,
} from '../types/game';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function subscribeAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User | null> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

function sanitizeDisplayName(name: string | null | undefined): string {
  const cleaned = (name || 'Racer').trim().replace(/\s+/g, ' ').slice(0, 40);
  return cleaned.length >= 1 ? cleaned : 'Racer';
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function getOrCreateUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: sanitizeDisplayName(data.displayName || user.displayName),
        bestWpm: Number(data.bestWpm) || 0,
        avgAccuracy: Number(data.avgAccuracy) || 100,
        totalRaces: Number(data.totalRaces) || 0,
        totalTests: Number(data.totalTests) || 0,
        completedLessons: Array.isArray(data.completedLessons)
          ? data.completedLessons.slice(0, 20).map((x) => String(x).slice(0, 40))
          : [],
        carColor: (['crimson', 'amber', 'cobalt', 'emerald', 'ivory'].includes(data.carColor)
          ? data.carColor
          : 'crimson') as CarColor,
      };
    }

    const freshProfile = {
      uid: user.uid,
      displayName: sanitizeDisplayName(user.displayName || user.email?.split('@')[0]),
      bestWpm: 0,
      avgAccuracy: 100,
      totalRaces: 0,
      totalTests: 0,
      completedLessons: [] as string[],
      carColor: 'crimson' as CarColor,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, freshProfile);
    return {
      uid: freshProfile.uid,
      displayName: freshProfile.displayName,
      bestWpm: 0,
      avgAccuracy: 100,
      totalRaces: 0,
      totalTests: 0,
      completedLessons: [],
      carColor: 'crimson',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileStats(
  uid: string,
  updates: Partial<{
    displayName: string;
    bestWpm: number;
    avgAccuracy: number;
    totalRaces: number;
    totalTests: number;
    completedLessons: string[];
    carColor: CarColor;
  }>
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.displayName !== undefined) {
    payload.displayName = sanitizeDisplayName(updates.displayName);
  }
  if (updates.bestWpm !== undefined) {
    payload.bestWpm = clamp(updates.bestWpm, 0, 350);
  }
  if (updates.avgAccuracy !== undefined) {
    payload.avgAccuracy = clamp(updates.avgAccuracy, 0, 100);
  }
  if (updates.totalRaces !== undefined) {
    payload.totalRaces = clamp(updates.totalRaces, 0, 1000000);
  }
  if (updates.totalTests !== undefined) {
    payload.totalTests = clamp(updates.totalTests, 0, 1000000);
  }
  if (updates.completedLessons !== undefined) {
    payload.completedLessons = Array.from(new Set(updates.completedLessons))
      .slice(0, 20)
      .map((s) => String(s).slice(0, 40));
  }
  if (updates.carColor !== undefined) {
    payload.carColor = updates.carColor;
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitLeaderboardScore(params: {
  uid: string;
  displayName: string;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  score: number;
  mode: GameMode;
  difficulty: Difficulty;
  carColor: CarColor;
}): Promise<string> {
  const entryId = makeSafeId('lb');
  const path = `leaderboard/${entryId}`;
  const safeWpm = clamp(params.wpm, 1, 300);
  const safeRawWpm = clamp(Math.max(params.rawWpm, safeWpm), 1, 350);

  try {
    await setDoc(doc(db, 'leaderboard', entryId), {
      uid: params.uid,
      displayName: sanitizeDisplayName(params.displayName),
      wpm: safeWpm,
      rawWpm: safeRawWpm,
      accuracy: clamp(params.accuracy, 0, 100),
      score: clamp(params.score, 0, 1000000),
      mode: params.mode,
      difficulty: params.difficulty,
      carColor: params.carColor,
      isPublic: true,
      createdAt: serverTimestamp(),
    });
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveTestResult(params: {
  uid: string;
  mode: GameMode;
  difficulty: Difficulty;
  durationSec: number;
  wpm: number;
  rawWpm: number;
  accuracy: number;
  consistency: number;
  errors: number;
}): Promise<string> {
  const resultId = makeSafeId('tr');
  const path = `testHistory/${resultId}`;
  try {
    await setDoc(doc(db, 'testHistory', resultId), {
      uid: params.uid,
      mode: params.mode,
      difficulty: params.difficulty,
      durationSec: clamp(params.durationSec, 1, 600),
      wpm: clamp(params.wpm, 0, 350),
      rawWpm: clamp(params.rawWpm, 0, 400),
      accuracy: clamp(params.accuracy, 0, 100),
      consistency: clamp(params.consistency, 0, 100),
      errors: clamp(params.errors, 0, 5000),
      createdAt: serverTimestamp(),
    });
    return resultId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchLeaderboardEntries(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    const entries: LeaderboardEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
      entries.push({
        id: docSnap.id,
        uid: String(d.uid || ''),
        displayName: sanitizeDisplayName(d.displayName),
        wpm: Number(d.wpm) || 0,
        rawWpm: Number(d.rawWpm) || 0,
        accuracy: Number(d.accuracy) || 0,
        score: Number(d.score) || 0,
        mode: (d.mode || 'racing') as GameMode,
        difficulty: (d.difficulty || 'intermediate') as Difficulty,
        carColor: (d.carColor || 'crimson') as CarColor,
        isPublic: true,
        createdAtMs: ts,
      });
    });
    return entries.sort((a, b) => b.wpm - a.wpm || b.accuracy - a.accuracy);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserTestHistory(uid: string): Promise<TestResultRecord[]> {
  const path = 'testHistory';
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const rows: TestResultRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
      rows.push({
        id: docSnap.id,
        uid: String(d.uid || uid),
        mode: (d.mode || 'test') as GameMode,
        difficulty: (d.difficulty || 'intermediate') as Difficulty,
        durationSec: Number(d.durationSec) || 30,
        wpm: Number(d.wpm) || 0,
        rawWpm: Number(d.rawWpm) || 0,
        accuracy: Number(d.accuracy) || 0,
        consistency: Number(d.consistency) || 0,
        errors: Number(d.errors) || 0,
        createdAtMs: ts,
      });
    });
    return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
