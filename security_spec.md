# Security Specification for VeloID Firestore Rules

## 1. Data Invariants
- Every document under `/users/{userId}` contains PII (`email`, `phone`) and is strictly readable and writable only by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
- Every document under `/oauth_clients/{clientId}` contains zero PII; single-document lookup (`get`) is permitted for valid client IDs so the `/authorize` screen can verify `redirect_uri`, while mutations (`create`, `update`, `delete`) require a verified owner matching `ownerId == request.auth.uid` and `isSystemDemo == false`.
- Every document under `/oauth_grants/{grantId}` is strictly owned (`ownerId == request.auth.uid`) for all reads, list queries, creates, updates, and deletes.
- All timestamps (`createdAt`, `updatedAt`, `lastUsedAt`) are enforced server-side with `request.time`.

## 2. Dirty Dozen Attack Vectors & Expected Denials
1. Unauthenticated read of `/users/{userId}` -> `PERMISSION_DENIED`.
2. Cross-user read (`uid_A` reading `/users/uid_B`) -> `PERMISSION_DENIED`.
3. Unverified email user writing `/users/{userId}` -> `PERMISSION_DENIED`.
4. Shadow field injection on `/users/{userId}` (`isAdmin: true`) -> `PERMISSION_DENIED`.
5. Oversized ID poisoning on `/oauth_clients/{2KB_id}` -> `PERMISSION_DENIED`.
6. User attempting to create `/oauth_clients/{id}` with `isSystemDemo: true` -> `PERMISSION_DENIED`.
7. User spoofing `ownerId` of another user when creating `/oauth_clients/{id}` -> `PERMISSION_DENIED`.
8. Unbounded array injection (`redirectUris` > 10 items or non-string item) -> `PERMISSION_DENIED`.
9. Cross-user deletion or update of `/oauth_clients/{id}` -> `PERMISSION_DENIED`.
10. Client-forged `createdAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`.
11. Unscoped `list` query on `/oauth_grants` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
12. Modifying immutable `createdAt` or `ownerId` during `update` -> `PERMISSION_DENIED`.
