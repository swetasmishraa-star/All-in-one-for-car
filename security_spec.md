# KiloTrack Cloud Sync Security Specification

## 1. Data Invariants
1. A user document at `/users/{userId}` can only be read, created, or updated by the authenticated, email-verified user whose `request.auth.uid == userId` and `incoming().uid == request.auth.uid`.
2. Every subcollection document (`sessions`, `vehicles`, `fuelFills`) requires the parent `/users/{userId}` root document to exist (`exists(...)`), and must have `ownerId == request.auth.uid` (immutable on update).
3. Document IDs (`userId`, `sessionId`, `vehicleId`, `fillId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. All timestamp audit fields (`createdAt`, `updatedAt`) are strictly bound to `request.time` on write, and `createdAt` is immutable on update.
5. Arrays (`splits`, `points`, `security.theftRoutePoints`) have strict `.size()` upper bounds to prevent resource exhaustion, and all strings have explicit `.size()` limits.
6. Every `list` rule enforces `resource.data.ownerId == request.auth.uid` without `get()`/`exists()` calls.

## 2. Dirty Dozen Payloads (Must All Be Denied)
1. Unauthenticated read/write to `/users/uid1/vehicles/car1` -> `PERMISSION_DENIED`
2. Authenticated user `uid2` reading `/users/uid1` or `/users/uid1/vehicles/car1` -> `PERMISSION_DENIED`
3. Unverified email (`email_verified: false`) writing to `/users/uid1` -> `PERMISSION_DENIED`
4. Identity spoofing: `uid1` creating `/users/uid1/vehicles/car1` with `ownerId: "uid2"` -> `PERMISSION_DENIED`
5. Shadow field injection: `uid1` creating a vehicle with extra `"isAdmin": true` ghost field -> `PERMISSION_DENIED`
6. Path ID poisoning: `uid1` creating `/users/uid1/sessions/bad$id!with*spaces` -> `PERMISSION_DENIED`
7. Client-forged timestamps: `uid1` creating vehicle with `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`
8. Mutating immutable fields: `uid1` updating `ownerId` or `createdAt` on an existing session -> `PERMISSION_DENIED`
9. Invalid enum value: `uid1` creating a vehicle with `fuelType: "jetfuel"` -> `PERMISSION_DENIED`
10. Oversized string: `uid1` setting `carNumber` to a 500-character string -> `PERMISSION_DENIED`
11. Unbounded array: `uid1` writing 5000 GPS points in `points` -> `PERMISSION_DENIED`
12. Orphaned subcollection write: `uid1` creating a session when `/users/uid1` does not exist -> `PERMISSION_DENIED`
