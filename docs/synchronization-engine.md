
# SyncDoc - Synchronization Engine

## 1. Module Overview

The Synchronization Engine is responsible for maintaining document consistency when multiple users edit a shared document simultaneously.

It provides real-time communication between connected clients using WebSocket and synchronizes document changes using Yjs and CRDT.

The backend maintains separate document rooms and coordinates updates between connected clients.

## 2. Main Responsibilities

The Synchronization Engine implements the following responsibilities:

- Real-time document synchronization.
- Managing concurrent user edits.
- Handling simultaneous document updates.
- Maintaining consistency between connected clients.
- Supporting conflict-free collaborative editing.
- Managing WebSocket connections.
- Supporting client reconnection and document resynchronization.
- Managing operational block locks.

## 3. Yjs Implementation

Yjs is a CRDT-based collaboration framework used to represent shared document data.

Implementation details:

- Each document is represented using a Yjs `Y.Doc` instance.
- Shared text content is managed using `Y.Text`.
- Shared document metadata can be managed using `Y.Map`.
- Document changes generate Yjs updates.
- Updates are exchanged between clients and the synchronization server.
- Incoming updates are applied to the shared document.

Yjs helps multiple clients maintain consistent document states without requiring a single central editing order.

## 4. CRDT Implementation

CRDT stands for Conflict-free Replicated Data Type.

The synchronization engine uses Yjs CRDT functionality to handle concurrent document modifications.

Implemented scenarios:

- Concurrent text insertions.
- Concurrent text deletion and insertion.
- Multiple users inserting content at the same position.
- Concurrent updates to the same Y.Map property.
- Merging updates from different clients.

Yjs resolves compatible concurrent updates and allows document replicas to converge to a consistent state.

For conflicting updates to the same map property, Yjs applies deterministic conflict resolution. Both clients converge on the same resolved value.

## 5. WebSocket Synchronization

WebSocket provides persistent, two-way communication between clients and the backend synchronization server.

WebSocket endpoint:

`ws://localhost:5000/sync/:documentId`

Implementation details:

1. A client connects using a document ID.
2. The server creates or retrieves the corresponding document room.
3. The client is added to the room's connected-client collection.
4. The server sends a Yjs synchronization step.
5. Clients exchange missing document updates.
6. Incoming updates are applied to the shared Yjs document.
7. Updated document states are broadcast to other connected clients.

The synchronization server uses:

- `ws` for WebSocket communication.
- `yjs` for shared document state.
- `y-protocols` for synchronization messages.
- `lib0` for binary message encoding and decoding.

## 6. Document Room Management

The backend maintains document rooms using an in-memory Map.

Each document room contains:

- A Yjs document instance.
- A collection of connected WebSocket clients.
- A block-locking service.
- A mapping of WebSocket connections to registered user IDs.

Separate document IDs maintain separate document rooms.

This implementation supports multiple collaborative documents within the running backend process.

## 7. Concurrent Editing

The synchronization engine supports multiple clients editing the same document simultaneously.

Implemented functionality:

- Processing updates from multiple clients.
- Broadcasting document updates.
- Merging concurrent changes through Yjs.
- Maintaining consistency between connected document replicas.
- Supporting multiple simultaneous WebSocket connections.

Concurrent editing has been manually verified using two clients and a ten-client stress test.

## 8. Operational Block Locking

A separate `BlockLockingService` manages block-level editing coordination.

Implemented operations:

- `lockBlock()` - Requests a lock for a document block.
- `unlockBlock()` - Releases a lock owned by the requesting user.
- `releaseUserLocks()` - Releases locks when a user disconnects.
- `getBlockLock()` - Retrieves the lock for a specific block.
- `getAllLocks()` - Retrieves all active locks.

Locking behavior:

- A user can acquire an available block lock.
- The same user can request an already-owned lock.
- Another user cannot acquire a block that is already locked.
- Only the lock owner can release the lock.
- Disconnecting a registered user releases their active locks.

Block locking currently provides coordination metadata. It does not yet enforce restrictions on incoming Yjs content updates.

## 9. Reconnection and Synchronization Reliability

The synchronization server supports reconnection to an existing document room while the backend process remains running.

When a client reconnects:

1. The server retrieves the existing document room.
2. The new WebSocket connection is registered.
3. The server sends a synchronization step.
4. Yjs exchanges missing document updates.
5. The reconnected client receives the latest available document state.

Reconnection has been manually tested by disconnecting a client, modifying the document through another client, and reconnecting the disconnected client.

## 10. Testing Strategy and Results

### Automated Tests

Automated tests are executed using Vitest.

Command:

`npm run test`

Verified automated test cases:

**Block Locking Service**
- Lock an available block.
- Allow repeated lock requests from the same user.
- Reject another user's lock request.
- Prevent non-owners from unlocking a block.
- Release all locks belonging to a disconnected user.

**Yjs CRDT Conflict Resolution**
- Merge concurrent text insertion and deletion.
- Converge after same-position concurrent insertions.
- Resolve concurrent updates to the same map property consistently.

Latest automated test results:

- Test files passed: 2
- Total tests passed: 8
- Failed tests: 0

### Manual Integration Tests

Manual tests are executed using:

`node --import tsx ./tests/<test-file>.manual.ts`

Verified scenarios:

- Two-client real-time document synchronization.
- Two-client concurrent editing.
- Ten-client simultaneous editing and document consistency.
- WebSocket block locking and automatic lock release.
- Advanced CRDT conflict resolution.
- Client disconnection and reconnection synchronization.

The ten-client test verified that all ten submitted updates were present and all clients had the same final document.

## 11. Build Verification

The backend TypeScript build is executed using:

`npm run build`

Latest build verification:

- TypeScript compilation successful.
- No compilation errors reported.

## 12. Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | Backend runtime |
| TypeScript | Backend implementation |
| Express | HTTP server |
| WebSocket (ws) | Real-time communication |
| Yjs | Collaborative document state |
| CRDT | Conflict-free update merging |
| y-protocols | Yjs synchronization protocol |
| lib0 | Binary encoding and decoding |
| Vitest | Automated testing |

## 13. Current Implementation Limitations

- Document rooms and document states are stored in server memory.
- Document data is not persisted across backend restarts.
- Block locks are stored in memory.
- User IDs used for block-lock registration are currently client-supplied and are not authenticated by this module.
- Block locks do not currently prevent incoming document content updates.
- Reconnection reliability has been verified while the same backend process remains running.

These limitations identify areas for future production-level improvements.

## 14. Expected Outcome

The Synchronization Engine implements real-time collaborative document synchronization using Yjs, CRDT, and WebSocket.

It supports concurrent editing, update propagation, document consistency, operational block locking, multiple-client testing, and reconnection synchronization.

The implementation has passed its current automated and manual verification scenarios.
