import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  createFreshWordQueue,
  pickFreshRacePassage,
  SPRINT_WORDS,
} from '../data/typingContent';
import type {
  CarColor,
  Difficulty,
  FriendGameMode,
  RoomPlayer,
} from '../types/game';

export interface CloudFriendRoom {
  code: string;
  hostId: string;
  gameMode: FriendGameMode;
  difficulty: Difficulty;
  status: 'LOBBY' | 'COUNTDOWN' | 'RACING' | 'FINISHED';
  passage: string;
  countdownEndsAtMs: number;
  startedAtMs: number;
  ropePos: number;
  tugEndsAtMs: number;
  tugWords: string[];
  tugWinner: '' | 'left' | 'right' | 'draw';
  bombHolderId: string;
  bombWord: string;
  bombTyped: string;
  bombMaxTimeMs: number;
  bombDeadlineMs: number;
  bombRound: number;
  bombLastBoomName: string;
  bombWinnerId: string;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAR_COLORS: CarColor[] = ['crimson', 'amber', 'cobalt', 'emerald', 'ivory'];

function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return out;
}

function sanitizeName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned.length > 0 ? cleaned : 'Racer';
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length > 0 ? cleaned : `racer_${Date.now()}`;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function pickNextBombWord(difficulty: Difficulty, prevWord?: string): string {
  const pool = SPRINT_WORDS[difficulty] || SPRINT_WORDS.intermediate;
  const fresh = createFreshWordQueue(pool, 12, prevWord);
  const chosen = fresh.find((w) => w.toLowerCase() !== (prevWord || '').toLowerCase()) || fresh[0] || 'turbo';
  return chosen.slice(0, 40);
}

/**
 * Verifies live Firebase Firestore cloud connectivity (works on Netlify, Vercel, AI Studio, mobile).
 */
export async function checkCloudOnline(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'friendRooms', 'PING00'));
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    // Offline / unavailable means truly disconnected; any server response confirms online
    if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
      return false;
    }
    return true;
  }
}

export async function createFriendRoom(params: {
  playerId: string;
  name: string;
  carColor: CarColor;
  difficulty: Difficulty;
  gameMode: FriendGameMode;
}): Promise<string> {
  const pid = sanitizeId(params.playerId);
  const cleanName = sanitizeName(params.name);

  let code = generateRoomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await getDoc(doc(db, 'friendRooms', code));
    if (!existing.exists()) break;
    code = generateRoomCode();
  }

  const passage = pickFreshRacePassage(params.difficulty).slice(0, 900);
  const tugWords = createFreshWordQueue(SPRINT_WORDS[params.difficulty], 50).map((w) =>
    w.slice(0, 30)
  );

  const roomRef = doc(db, 'friendRooms', code);
  const playerRef = doc(db, 'friendRooms', code, 'players', pid);

  await setDoc(roomRef, {
    code,
    hostId: pid,
    gameMode: params.gameMode,
    difficulty: params.difficulty,
    status: 'LOBBY',
    passage,
    countdownEndsAtMs: 0,
    startedAtMs: 0,
    ropePos: 0,
    tugEndsAtMs: 0,
    tugWords,
    tugWinner: '',
    bombHolderId: '',
    bombWord: '',
    bombTyped: '',
    bombMaxTimeMs: 7500,
    bombDeadlineMs: 0,
    bombRound: 0,
    bombLastBoomName: '',
    bombWinnerId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await setDoc(playerRef, {
    id: pid,
    roomCode: code,
    name: cleanName,
    carColor: params.carColor,
    ready: true,
    progress: 0,
    wpm: 0,
    accuracy: 100,
    finishedAtMs: 0,
    finishRank: 0,
    connected: true,
    team: 'left',
    pulls: 0,
    hearts: 3,
    eliminated: false,
    defuses: 0,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return code;
}

export async function joinFriendRoom(params: {
  code: string;
  playerId: string;
  name: string;
  carColor: CarColor;
}): Promise<string> {
  const code = params.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new Error('Enter a valid 6-character room code.');
  }

  const pid = sanitizeId(params.playerId);
  const cleanName = sanitizeName(params.name);

  const roomSnap = await getDoc(doc(db, 'friendRooms', code));
  if (!roomSnap.exists()) {
    throw new Error('Room not found. Double-check the 6-character code.');
  }

  const playersQuery = query(
    collection(db, 'friendRooms', code, 'players'),
    where('roomCode', '==', code),
    limit(8)
  );
  const playersSnap = await getDocs(playersQuery);
  const existingPlayers = playersSnap.docs.map((d) => d.data());
  const alreadyJoined = existingPlayers.some((p) => p.id === pid);

  if (!alreadyJoined && existingPlayers.length >= 4) {
    throw new Error('Room is full (max 4 players).');
  }

  const usedColors = new Set(existingPlayers.map((p) => String(p.carColor)));
  const chosenColor: CarColor =
    alreadyJoined || !usedColors.has(params.carColor)
      ? params.carColor
      : CAR_COLORS.find((c) => !usedColors.has(c)) || params.carColor;

  const leftCount = existingPlayers.filter((p) => p.team === 'left').length;
  const rightCount = existingPlayers.filter((p) => p.team === 'right').length;
  const assignedTeam: 'left' | 'right' = leftCount <= rightCount ? 'left' : 'right';

  const playerRef = doc(db, 'friendRooms', code, 'players', pid);
  if (alreadyJoined) {
    await updateDoc(playerRef, {
      name: cleanName,
      carColor: chosenColor,
      connected: true,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(playerRef, {
      id: pid,
      roomCode: code,
      name: cleanName,
      carColor: chosenColor,
      ready: false,
      progress: 0,
      wpm: 0,
      accuracy: 100,
      finishedAtMs: 0,
      finishRank: 0,
      connected: true,
      team: assignedTeam,
      pulls: 0,
      hearts: 3,
      eliminated: false,
      defuses: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  return code;
}

export async function leaveFriendRoom(
  code: string,
  playerId: string,
  players: RoomPlayer[],
  hostId: string
): Promise<void> {
  const pid = sanitizeId(playerId);
  try {
    await deleteDoc(doc(db, 'friendRooms', code, 'players', pid));
    if (hostId === pid) {
      const nextHost = players.find((p) => p.id !== pid);
      if (nextHost) {
        await updateDoc(doc(db, 'friendRooms', code), {
          hostId: nextHost.id,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-blocking cleanup on leave
  }
}

export function subscribeToFriendRoom(
  code: string,
  callbacks: {
    onRoom: (room: CloudFriendRoom | null) => void;
    onPlayers: (players: RoomPlayer[]) => void;
    onError: (msg: string) => void;
  }
): Unsubscribe {
  const roomRef = doc(db, 'friendRooms', code);
  const playersQuery = query(
    collection(db, 'friendRooms', code, 'players'),
    where('roomCode', '==', code),
    limit(8)
  );

  const unsubRoom = onSnapshot(
    roomRef,
    (snap) => {
      if (!snap.exists()) {
        callbacks.onRoom(null);
        return;
      }
      const d = snap.data();
      callbacks.onRoom({
        code: String(d.code || code),
        hostId: String(d.hostId || ''),
        gameMode: (d.gameMode || 'race') as FriendGameMode,
        difficulty: (d.difficulty || 'intermediate') as Difficulty,
        status: (d.status || 'LOBBY') as CloudFriendRoom['status'],
        passage: String(d.passage || ''),
        countdownEndsAtMs: Number(d.countdownEndsAtMs) || 0,
        startedAtMs: Number(d.startedAtMs) || 0,
        ropePos: Number(d.ropePos) || 0,
        tugEndsAtMs: Number(d.tugEndsAtMs) || 0,
        tugWords: Array.isArray(d.tugWords) ? d.tugWords.map(String) : [],
        tugWinner: (d.tugWinner || '') as CloudFriendRoom['tugWinner'],
        bombHolderId: String(d.bombHolderId || ''),
        bombWord: String(d.bombWord || ''),
        bombTyped: String(d.bombTyped || ''),
        bombMaxTimeMs: Number(d.bombMaxTimeMs) || 7500,
        bombDeadlineMs: Number(d.bombDeadlineMs) || 0,
        bombRound: Number(d.bombRound) || 0,
        bombLastBoomName: String(d.bombLastBoomName || ''),
        bombWinnerId: String(d.bombWinnerId || ''),
      });
    },
    (err) => {
      callbacks.onError(err.message || 'Room sync interrupted.');
    }
  );

  const unsubPlayers = onSnapshot(
    playersQuery,
    (snap) => {
      const list: RoomPlayer[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const finMs = Number(d.finishedAtMs) || 0;
        const finRank = Number(d.finishRank) || 0;
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || 'Racer'),
          carColor: (d.carColor || 'crimson') as CarColor,
          ready: Boolean(d.ready),
          progress: Number(d.progress) || 0,
          wpm: Number(d.wpm) || 0,
          accuracy: Number(d.accuracy) || 100,
          finishedAt: finMs > 0 ? finMs : null,
          finishRank: finRank > 0 ? finRank : null,
          connected: d.connected !== false,
          team: d.team === 'right' ? 'right' : 'left',
          pulls: Number(d.pulls) || 0,
          hearts: typeof d.hearts === 'number' ? d.hearts : 3,
          eliminated: Boolean(d.eliminated),
          defuses: Number(d.defuses) || 0,
        };
      });
      // Deterministic sort so lanes and pods stay stable
      list.sort((a, b) => a.id.localeCompare(b.id));
      callbacks.onPlayers(list);
    },
    (err) => {
      callbacks.onError(err.message || 'Players sync interrupted.');
    }
  );

  return () => {
    unsubRoom();
    unsubPlayers();
  };
}

export async function updateRoomConfig(
  code: string,
  updates: { gameMode?: FriendGameMode; difficulty?: Difficulty; prevPassage?: string }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.gameMode) payload.gameMode = updates.gameMode;
  if (updates.difficulty) {
    payload.difficulty = updates.difficulty;
    payload.passage = pickFreshRacePassage(updates.difficulty, updates.prevPassage).slice(0, 900);
  }
  await updateDoc(doc(db, 'friendRooms', code), payload);
}

export async function togglePlayerReady(
  code: string,
  playerId: string,
  ready: boolean
): Promise<void> {
  await updateDoc(doc(db, 'friendRooms', code, 'players', sanitizeId(playerId)), {
    ready,
    updatedAt: serverTimestamp(),
  });
}

export async function startFriendMatch(
  code: string,
  room: CloudFriendRoom,
  players: RoomPlayer[]
): Promise<void> {
  const now = Date.now();
  const countdownEndsAtMs = now + 3000;
  const startedAtMs = countdownEndsAtMs;
  const freshPassage = pickFreshRacePassage(room.difficulty, room.passage).slice(0, 900);
  const tugWords = createFreshWordQueue(SPRINT_WORDS[room.difficulty], 50).map((w) =>
    w.slice(0, 30)
  );
  const firstHolder =
    players.length > 0
      ? players[Math.floor(Math.random() * players.length)].id
      : room.hostId;
  const bombMaxTimeMs =
    room.difficulty === 'pro' ? 6200 : room.difficulty === 'intermediate' ? 7400 : 8600;
  const bombWord = pickNextBombWord(room.difficulty, room.bombWord);

  const batch = writeBatch(db);

  // Reset every player cleanly with balanced teams
  players.forEach((p, idx) => {
    batch.update(doc(db, 'friendRooms', code, 'players', p.id), {
      progress: 0,
      wpm: 0,
      accuracy: 100,
      finishedAtMs: 0,
      finishRank: 0,
      team: idx % 2 === 0 ? 'left' : 'right',
      pulls: 0,
      hearts: 3,
      eliminated: false,
      defuses: 0,
      updatedAt: serverTimestamp(),
    });
  });

  batch.update(doc(db, 'friendRooms', code), {
    status: 'COUNTDOWN',
    passage: freshPassage,
    countdownEndsAtMs,
    startedAtMs,
    ropePos: 0,
    tugEndsAtMs: startedAtMs + 45000,
    tugWords,
    tugWinner: '',
    bombHolderId: firstHolder,
    bombWord,
    bombTyped: '',
    bombMaxTimeMs,
    bombDeadlineMs: startedAtMs + bombMaxTimeMs,
    bombRound: 1,
    bombLastBoomName: '',
    bombWinnerId: '',
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function activateRoomRacing(code: string): Promise<void> {
  await updateDoc(doc(db, 'friendRooms', code), {
    status: 'RACING',
    updatedAt: serverTimestamp(),
  });
}

export async function updateRacePlayerProgress(
  code: string,
  playerId: string,
  players: RoomPlayer[],
  stats: { progress: number; wpm: number; accuracy: number; finished: boolean }
): Promise<void> {
  const pid = sanitizeId(playerId);
  const payload: Record<string, unknown> = {
    progress: clamp(Math.round(stats.progress * 10) / 10, 0, 100),
    wpm: clamp(Math.round(stats.wpm), 0, 350),
    accuracy: clamp(Math.round(stats.accuracy), 0, 100),
    updatedAt: serverTimestamp(),
  };

  if (stats.finished) {
    const alreadyFinished = players.filter((p) => p.id !== pid && p.finishRank !== null).length;
    payload.progress = 100;
    payload.finishedAtMs = Date.now();
    payload.finishRank = clamp(alreadyFinished + 1, 1, 8);
  }

  await updateDoc(doc(db, 'friendRooms', code, 'players', pid), payload);

  if (stats.finished) {
    const othersUnfinished = players.some((p) => p.id !== pid && !p.finishedAt);
    if (!othersUnfinished) {
      await updateDoc(doc(db, 'friendRooms', code), {
        status: 'FINISHED',
        updatedAt: serverTimestamp(),
      });
    }
  }
}

export async function pullTugRope(params: {
  code: string;
  playerId: string;
  team: 'left' | 'right';
  wordLen: number;
  streak: number;
  wpm: number;
  accuracy: number;
  currentPulls: number;
}): Promise<void> {
  const pid = sanitizeId(params.playerId);
  const strength = Math.min(18, Math.max(5, Math.round(params.wordLen * 1.15 + Math.min(6, params.streak * 0.6))));
  const delta = params.team === 'left' ? -strength : strength;

  const roomRef = doc(db, 'friendRooms', params.code);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'RACING') return;

    const nextRope = clamp((Number(data.ropePos) || 0) + delta, -100, 100);
    const update: Record<string, unknown> = {
      ropePos: nextRope,
      updatedAt: serverTimestamp(),
    };
    if (nextRope <= -100) {
      update.status = 'FINISHED';
      update.tugWinner = 'left';
    } else if (nextRope >= 100) {
      update.status = 'FINISHED';
      update.tugWinner = 'right';
    }
    tx.update(roomRef, update);
  });

  await updateDoc(doc(db, 'friendRooms', params.code, 'players', pid), {
    pulls: clamp(params.currentPulls + 1, 0, 5000),
    wpm: clamp(Math.round(params.wpm), 0, 350),
    accuracy: clamp(Math.round(params.accuracy), 0, 100),
    updatedAt: serverTimestamp(),
  });
}

export async function finishTugByTimeout(code: string): Promise<void> {
  const roomRef = doc(db, 'friendRooms', code);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'RACING') return;
    const pos = Number(data.ropePos) || 0;
    const winner = pos < -1 ? 'left' : pos > 1 ? 'right' : 'draw';
    tx.update(roomRef, {
      status: 'FINISHED',
      tugWinner: winner,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function updateBombTypedText(code: string, typed: string): Promise<void> {
  await updateDoc(doc(db, 'friendRooms', code), {
    bombTyped: typed.slice(0, 40),
    updatedAt: serverTimestamp(),
  });
}

export async function defuseAndPassBomb(params: {
  code: string;
  room: CloudFriendRoom;
  players: RoomPlayer[];
  holderId: string;
  wpm: number;
  currentDefuses: number;
}): Promise<void> {
  const alive = params.players.filter((p) => !p.eliminated && (p.hearts ?? 3) > 0);
  const others = alive.filter((p) => p.id !== params.holderId);
  const nextHolder =
    others.length > 0
      ? others[Math.floor(Math.random() * others.length)].id
      : params.holderId;

  const nextRound = clamp(params.room.bombRound + 1, 1, 200);
  const baseMs =
    params.room.difficulty === 'pro'
      ? 6200
      : params.room.difficulty === 'intermediate'
        ? 7400
        : 8600;
  const nextMaxMs = clamp(Math.round(baseMs - nextRound * 220), 3000, 12000);
  const nextWord = pickNextBombWord(params.room.difficulty, params.room.bombWord);

  const batch = writeBatch(db);
  batch.update(doc(db, 'friendRooms', params.code), {
    bombHolderId: nextHolder,
    bombWord: nextWord,
    bombTyped: '',
    bombMaxTimeMs: nextMaxMs,
    bombDeadlineMs: Date.now() + nextMaxMs,
    bombRound: nextRound,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'friendRooms', params.code, 'players', sanitizeId(params.holderId)), {
    defuses: clamp(params.currentDefuses + 1, 0, 500),
    wpm: clamp(Math.round(params.wpm), 0, 350),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function triggerBombExplosion(
  code: string,
  players: RoomPlayer[],
  expectedDeadlineMs: number
): Promise<void> {
  const roomRef = doc(db, 'friendRooms', code);
  let explodedHolderId = '';
  let nextHearts = 0;
  let becameEliminated = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'RACING') return;
    if (Number(data.bombDeadlineMs) !== expectedDeadlineMs) return; // Already handled!

    const holderId = String(data.bombHolderId || '');
    const holder = players.find((p) => p.id === holderId);
    if (!holder) return;

    explodedHolderId = holder.id;
    nextHearts = Math.max(0, (holder.hearts ?? 3) - 1);
    becameEliminated = nextHearts <= 0;

    const remainingAlive = players.filter((p) =>
      p.id === holder.id ? !becameEliminated : !p.eliminated && (p.hearts ?? 3) > 0
    );

    const diff = (data.difficulty || 'intermediate') as Difficulty;
    const baseMs = diff === 'pro' ? 6200 : diff === 'intermediate' ? 7400 : 8600;
    const nextRound = clamp((Number(data.bombRound) || 1) + 1, 1, 200);
    const nextMaxMs = clamp(Math.round(baseMs - nextRound * 200), 3200, 12000);

    if (players.length > 1 && remainingAlive.length <= 1) {
      tx.update(roomRef, {
        status: 'FINISHED',
        bombLastBoomName: holder.name.slice(0, 40),
        bombWinnerId: remainingAlive[0]?.id || '',
        bombTyped: '',
        updatedAt: serverTimestamp(),
      });
    } else if (players.length === 1 && remainingAlive.length === 0) {
      tx.update(roomRef, {
        status: 'FINISHED',
        bombLastBoomName: holder.name.slice(0, 40),
        bombWinnerId: '',
        bombTyped: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      const nextHolder =
        remainingAlive.find((p) => p.id !== holder.id)?.id ||
        remainingAlive[0]?.id ||
        holder.id;
      const nextWord = pickNextBombWord(diff, String(data.bombWord || ''));
      tx.update(roomRef, {
        bombHolderId: nextHolder,
        bombWord: nextWord,
        bombTyped: '',
        bombMaxTimeMs: nextMaxMs,
        bombDeadlineMs: Date.now() + nextMaxMs,
        bombRound: nextRound,
        bombLastBoomName: holder.name.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    }
  });

  if (explodedHolderId) {
    await updateDoc(doc(db, 'friendRooms', code, 'players', sanitizeId(explodedHolderId)), {
      hearts: nextHearts,
      eliminated: becameEliminated,
      updatedAt: serverTimestamp(),
    });
  }
}
