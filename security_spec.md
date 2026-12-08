# ApexType Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are explicitly denied for read and write.
2. **Owner-Only Profiles**: `users/{userId}` can only be read, created, or updated by the verified user whose `request.auth.uid == userId`. Listing all users is forbidden.
3. **Immutable Identity & Timestamps**: `uid` and `createdAt` are strictly locked to `request.auth.uid` and `request.time` on creation and cannot be modified on update.
4. **Strict Public Leaderboard Boundaries**: `leaderboard/{entryId}` exposes zero PII, mandates `isPublic == true`, validates realistic WPM (1..300), accuracy (0..100), and string lengths (<= 40), and forbids updates so historical runs cannot be tampered with.
5. **Scoped Test History**: `testHistory/{resultId}` list queries strictly enforce `resource.data.uid == request.auth.uid`.
6. **Bounded Arrays**: `completedLessons` on `users/{userId}` is capped at 20 items and checks index 0 type when non-empty.

## 2. Dirty Dozen Adversarial Payloads
1. **Shadow Field Injection (UserProfile)**: `{ ..., isAdmin: true }` -> DENIED via `hasOnly`.
2. **Identity Spoofing (LeaderboardEntry)**: `{ uid: "victim_uid", ... }` while signed in as `attacker_uid` -> DENIED via `data.uid == request.auth.uid`.
3. **Unverified Email Write**: Creating a leaderboard score with `email_verified: false` -> DENIED via `isVerifiedUser()`.
4. **WPM Manipulation**: `{ wpm: 99999 }` on leaderboard -> DENIED via `data.wpm <= 300`.
5. **Resource Poisoning (Oversized ID)**: Writing to `/leaderboard/<150-char-id>` -> DENIED via `isValidId()`.
6. **Resource Poisoning (Oversized Display Name)**: `{ displayName: "A".repeat(200) }` -> DENIED via `.size() <= 40`.
7. **Timestamp Forgery**: Providing client timestamp for `createdAt` instead of `request.time` -> DENIED.
8. **Immutable Field Tampering**: Updating `users/{userId}` with altered `createdAt` or `uid` -> DENIED via `affectedKeys().hasOnly(...)` + equality checks.
9. **Leaderboard Tampering**: Sending `update` to `/leaderboard/{entryId}` to inflate WPM -> DENIED via `allow update: if false`.
10. **Cross-User Profile Read**: Reading `/users/otherUserId` -> DENIED via `request.auth.uid == userId`.
11. **Unbounded Array Attack**: Setting `completedLessons` with 50 entries -> DENIED via `.size() <= 20`.
12. **Blanket TestHistory Scraping**: Listing `/testHistory` without scoping `uid == request.auth.uid` -> DENIED via `resource.data.uid == request.auth.uid`.
