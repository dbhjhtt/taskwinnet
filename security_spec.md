# TASK WINNER Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Owner & Role Integrity**: A user document `/users/{userId}` can only be created with `role == 'user'`, `uid == request.auth.uid`, and verified email status. Users cannot modify `role`, `uid`, `email`, or `createdAt`.
2. **Wallet Immutability for Users**: A user wallet `/wallets/{userId}` can only be created by the owner with zeroed balances (`balance == 0`, `totalEarnings == 0`, `totalDeposited == 0`, `totalWithdrawn == 0`, `completedTasks == 0`). Only verified admins can update wallet balances.
3. **PII Isolation**: `/users/{userId}`, `/wallets/{userId}`, `/submissions/{id}`, `/transactions/{id}`, `/withdrawalRequests/{id}`, and `/depositRequests/{id}` restrict reads and list queries to the document owner or a verified admin.
4. **Duplicate Submission Prevention**: Task submissions use deterministic ID `{taskId}_{userId}`. Firestore enforces ID format, task existence, active status, reward matching the live task document, and disallows overwriting or deleting existing submissions.
5. **Terminal State Locking**: Once a submission, withdrawal request, or deposit request moves from `pending` to `approved` or `rejected`, no further status transitions are permitted by non-admins (and non-admins cannot update these documents at all).
6. **Admin Verification**: Admin privileges require `request.auth.token.email_verified == true` when matching the bootstrapped admin email `toaimgreater27@gmail.com`, or existence of `/admins/{request.auth.uid}`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Assigned Admin Role**: `SET /users/u1` with `{ role: "admin", ... }` -> DENIED.
2. **Direct Wallet Balance Tampering**: `UPDATE /wallets/u1` with `{ balance: 99999 }` as user `u1` -> DENIED.
3. **Non-Zero Wallet Initialization**: `CREATE /wallets/u1` with `{ balance: 500, ... }` as user `u1` -> DENIED.
4. **Unverified Admin Email Spoof**: `CREATE /tasks/t1` with `email: "toaimgreater27@gmail.com"` and `email_verified: false` -> DENIED.
5. **Shadow Field Injection on Profile**: `CREATE /users/u1` with extra `{ isVerified: true }` -> DENIED.
6. **Reward Spoofing on Submission**: `CREATE /submissions/t1_u1` with `{ reward: 999 }` when task `t1.reward == 2.5` -> DENIED.
7. **Duplicate / Random-ID Submission**: `CREATE /submissions/randomId` for task `t1` -> DENIED (ID does not match `t1_u1`).
8. **Self-Approval of Submission**: `UPDATE /submissions/t1_u1` with `{ status: "approved" }` as user `u1` -> DENIED.
9. **Over-Balance Withdrawal Request**: `CREATE /withdrawalRequests/w1` with `{ amount: 500 }` when `wallets/u1.balance == 10` -> DENIED.
10. **Forged Transaction Entry**: `CREATE /transactions/tx1` with `{ type: "task_reward", amount: 100 }` as user `u1` -> DENIED.
11. **Cross-User PII Read**: `GET /users/u2` as user `u1` -> DENIED.
12. **Blanket List Query Scraping**: `LIST /users` or `LIST /transactions` without owner filter as non-admin -> DENIED.
