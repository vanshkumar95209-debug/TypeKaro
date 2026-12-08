/**
 * Security Rule Adversarial Verification Suite (Dirty Dozen Payloads)
 * Covers Users, Leaderboard, and TestHistory collections against
 * Identity Spoofing, Shadow Updates, Value/Resource Poisoning, and Query Scraping.
 */

export interface DirtyDozenCase {
  id: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    collection: 'users/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Shadow Field Injection: includes unauthorized isAdmin flag',
    payload: { uid: 'userA', displayName: 'Racer', isAdmin: true },
  },
  {
    id: 'DD-02',
    collection: 'leaderboard/entry1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Identity Spoofing: sets uid to another user',
    payload: { uid: 'victimUser', displayName: 'Spoof', wpm: 95, isPublic: true },
  },
  {
    id: 'DD-03',
    collection: 'leaderboard/entry2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Unverified Email Write: email_verified is false',
    payload: { uid: 'userA', displayName: 'Unverified', wpm: 80, isPublic: true },
  },
  {
    id: 'DD-04',
    collection: 'leaderboard/entry3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Value Poisoning: impossible WPM value exceeding 300 cap',
    payload: { uid: 'userA', displayName: 'SpeedHack', wpm: 9999, isPublic: true },
  },
  {
    id: 'DD-05',
    collection: `leaderboard/${'x'.repeat(150)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'ID Poisoning: document ID exceeds 128 characters',
    payload: { uid: 'userA', displayName: 'Racer', wpm: 75, isPublic: true },
  },
  {
    id: 'DD-06',
    collection: 'leaderboard/entry4',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'String Size Poisoning: displayName exceeds 40 chars',
    payload: { uid: 'userA', displayName: 'A'.repeat(120), wpm: 75, isPublic: true },
  },
  {
    id: 'DD-07',
    collection: 'testHistory/res1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Timestamp Forgery: client backdated timestamp instead of serverTimestamp',
    payload: { uid: 'userA', wpm: 88, createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-08',
    collection: 'users/userA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Immortal Field Mutation: attempts to overwrite createdAt',
    payload: { createdAt: '2026-01-01T00:00:00Z' },
  },
  {
    id: 'DD-09',
    collection: 'leaderboard/entry1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Terminal Record Mutation: leaderboard entries are immutable',
    payload: { wpm: 250 },
  },
  {
    id: 'DD-10',
    collection: 'users/victimUser',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Cross-User Profile Read: attempts to access private profile of another user',
    payload: {},
  },
  {
    id: 'DD-11',
    collection: 'users/userA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Unbounded Array Attack: completedLessons exceeds 20 item bound',
    payload: { completedLessons: Array.from({ length: 25 }, (_, i) => `lesson-${i}`) },
  },
  {
    id: 'DD-12',
    collection: 'testHistory',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Blanket Query Scraping: lists testHistory without uid == request.auth.uid',
    payload: {},
  },
];
