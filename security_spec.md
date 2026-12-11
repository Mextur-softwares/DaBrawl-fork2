# DaBrawl Firestore Security Specification

## 1. Data Invariants
1. Private account progress (`users/{userId}`) is strictly readable and writable only by `request.auth.uid == userId`.
2. Public player profiles (`playerProfiles/{userId}`) and username reservations (`usernames/{username}`) contain zero PII (no email, phone, or address) and cannot be scraped via `list` queries.
3. Friendships (`friendRequests/{requestId}`) can only be read, created, accepted/declined, or removed by the two participants (`requesterId` or `addresseeId`), and only `addresseeId` can transition `'pending'` to `'accepted'` or `'declined'`. Once accepted or declined, status cannot be mutated again (terminal state lock).
4. Room invites (`roomInvites/{inviteId}`) must reference an existing `/rooms/{roomCode}`, can only be sent by `senderId == request.auth.uid`, and can only be accepted/declined by `recipientId == request.auth.uid`.
5. Rooms (`rooms/{roomCode}`) use strict 6-character room codes (`^[A-Z2-9]{6}$`); only `hostId` can change `gameMode`, start the match, or disband the room; once disbanded, no further updates are allowed.
6. Room subcollections (`players`, `messages`) enforce Master Gate checks against `/rooms/{roomCode}` and membership in `/rooms/{roomCode}/players/{uid}`.
7. Friend direct messages (`friendChats/{pairId}/messages/{messageId}`) require an accepted friendship in `friendRequests/{pairId}` to open the chat and Master Gate verification that `request.auth.uid in friendChats/{pairId}.participants`.
8. Match results (`matches/{matchId}`) are immutable after creation and owned strictly by `ownerId == request.auth.uid`.
9. Quickplay queue entries (`quickplay/{mode}/entries/{userId}`) enforce `uid == request.auth.uid`, valid mode matching the parent path, and strict ownership on create/update/delete.
10. Live match sessions (`liveMatches/{matchId}`) are readable/listable only by UIDs present in `participantIds`, mutable only by `hostId`, and lock `world` and `status` transitions once `'ended'`. Subcollections (`states`, `actions`) enforce Master Gate membership checks against `liveMatches/{matchId}` and lock `senderId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B attempts `get` on `/users/userA`.
2. **Ghost Field Shadow Write**: User A creates `/users/userA` with extra field `isAdmin: true`.
3. **Username Spoofing**: User B creates `/usernames/coolname` with `uid: "userA"`.
4. **Profile List Scraping**: User A runs `list` on `/playerProfiles` without `where('uid', '==', 'userA')`.
5. **Self-Accept Friend Request**: User A creates `/friendRequests/userA_userB` with `status: 'accepted'` instead of `'pending'`.
6. **Requester Force-Accept**: User A updates `/friendRequests/userA_userB` from `'pending'` to `'accepted'` (only `addresseeId` may accept).
7. **Orphan Room Invite**: User A creates `/roomInvites/inv1` referencing nonexistent roomCode `ZZZZZZ`.
8. **Non-Host Mode Hijack**: User B (guest) updates `gameMode` on `/rooms/ABC234` hosted by User A.
9. **Post-Disband Mutation**: User A updates `/rooms/ABC234` after `status == 'disbanded'`.
10. **Non-Member Chat Injection**: User C writes to `/rooms/ABC234/messages/m1` without being a player in `/rooms/ABC234/players/userC`.
11. **Non-Friend DM Thread Creation**: User A creates `/friendChats/userA_userC` without an accepted `/friendRequests/userA_userC`.
12. **Client Timestamp Forgery / ID Poisoning**: User A writes `/matches/m1` with `createdAt: new Date(0)` instead of `serverTimestamp()` or injects a 500-char document ID.
13. **Live Match Eavesdrop / Action Spoofing**: Non-participant User C reads `/liveMatches/m1` or writes to `/liveMatches/m1/actions/a1`, or User B spoofs `senderId: 'userA'` inside `/liveMatches/m1/states/userA`.
14. **Quickplay Queue Impersonation**: User B creates or deletes `/quickplay/knockout/entries/userA`.
