# Security Specification — Siglakas Tally

## Data Invariants
1. Every document in `orders`, `reminders`, and `settings` belongs strictly to a single verified `ownerId` (`request.auth.uid`), with bootstrap admin access restricted exclusively to verified email `jesummargacinio@gmail.com` or server-managed `/admins/{uid}` docs.
2. No unauthenticated or blanket `isSignedIn()` reads or list queries are permitted on any collection (`contactEmail` PII is restricted to owner/admin).
3. All writes require `request.auth.token.email_verified == true`, valid document IDs (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict schema keys (`hasAll` + `hasOnly`), bounded string/number/list sizes, and server-side timestamps (`request.time`).
4. `ownerId` and `createdAt` are immutable across updates. Reminder logs are append-only (`allow update: if false`).

## Dirty Dozen Adversarial Payloads (all rejected)
1. **Identity Spoofing**: Create `/orders/ord_1` with `ownerId: "victim_uid"` while signed in as `attacker_uid` -> denied.
2. **Unverified Admin Spoof**: Read/write `/orders` with `email: "jesummargacinio@gmail.com"` and `email_verified: false` -> denied.
3. **Shadow Field Injection**: Create `/orders/ord_2` with extra field `isVerified: true` -> denied by `hasOnly`.
4. **Value Poisoning**: Update `amountPaid` to `"999999"` (string) or `-500` -> denied by `isValidOrder`.
5. **Blanket List Scrape**: Non-admin executes collection query `/orders` without `where('ownerId', '==', uid)` -> denied by `allow list`.
6. **ID Poisoning**: Create `/orders/` with 200-character ID or invalid characters (`bad$id`) -> denied by `isValidId`.
7. **Timestamp Forgery**: Create `/orders/ord_3` with client-chosen past `createdAt` -> denied by `incoming().createdAt == request.time`.
8. **Immutable Field Overwrite**: Update `/orders/ord_1` changing `ownerId` or `createdAt` -> denied.
9. **Array Bomb**: Create `/reminders/rem_1` with 50 `orderIds` -> denied by `orderIds.size() <= 20`.
10. **Reminder Tampering**: Update an existing `/reminders/rem_1` log -> denied (`allow update: if false`).
11. **Self-Admin Escalation**: Create `/admins/{myUid}` -> denied (`allow create: if false`).
12. **Global Settings Hijack**: Non-admin attempts to create `/settings/siglakas_2027` -> denied.
