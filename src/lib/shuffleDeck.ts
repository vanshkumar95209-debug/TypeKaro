import type { Difficulty } from '../types/game';

/**
 * Fisher-Yates shuffle returning a new array.
 */
export function shuffleItems<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

type DeckMap = Partial<Record<Difficulty, number[]>>;
const memoryFallback = new Map<string, DeckMap>();

function readDeckMap(storageKey: string): DeckMap {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as DeckMap;
      }
    } catch {
      // Fallback to in-memory map if storage is unavailable
    }
  }
  return memoryFallback.get(storageKey) ?? {};
}

function writeDeckMap(storageKey: string, map: DeckMap): void {
  memoryFallback.set(storageKey, map);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(map));
    } catch {
      // Ignore quota / privacy storage failures
    }
  }
}

/**
 * Draws the next item from a persistent shuffle-bag stored in localStorage.
 * Every item in `pool` is served exactly once before the deck reshuffles,
 * ensuring restarts never repeat until the full cycle completes.
 */
export function drawFromPersistentDeck(
  storageKey: string,
  difficulty: Difficulty,
  pool: readonly string[],
  avoidItem?: string
): string {
  if (pool.length === 0) return '';
  if (pool.length === 1) return pool[0];

  const map = readDeckMap(storageKey);
  const existing = map[difficulty];
  let deck = Array.isArray(existing)
    ? existing.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < pool.length)
    : [];

  if (deck.length === 0) {
    deck = shuffleItems(Array.from({ length: pool.length }, (_, i) => i));
    if (avoidItem && deck.length > 1 && pool[deck[deck.length - 1]] === avoidItem) {
      [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
    }
  }

  let nextIdx = deck.pop()!;
  if (avoidItem && pool[nextIdx] === avoidItem && deck.length > 0) {
    const swapIdx = deck.pop()!;
    deck.unshift(nextIdx);
    nextIdx = swapIdx;
  }

  map[difficulty] = deck;
  writeDeckMap(storageKey, map);
  return pool[nextIdx];
}
