
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import {
  WebSocket,
  WebSocketServer,
} from "ws";
import type { Server } from "node:http";
import { BlockLockingService } from "./block-locking.service.js";

interface DocumentRoom {
  doc: Y.Doc;
  clients: Set<WebSocket>;
  locks: BlockLockingService;
  users: Map<WebSocket, string>;
}

const rooms = new Map<string, DocumentRoom>();

const messageSync = 0;
const messageLock = 1;

function broadcast(
  room: DocumentRoom,
  message: object,
  exclude?: WebSocket
): void {
  const payload = JSON.stringify(message);

  for (const client of room.clients) {
    if (
      client !== exclude &&
      client.readyState === WebSocket.OPEN
    ) {
      client.send(payload);
    }
  }
}

function getDocumentRoom(documentId: string): DocumentRoom {
  let room = rooms.get(documentId);

  if (!room) {
    const doc = new Y.Doc();
    const clients = new Set<WebSocket>();

    room = {
      doc,
      clients,
      locks: new BlockLockingService(),
      users: new Map(),
    };

    rooms.set(documentId, room);

    doc.on("update", (update: Uint8Array, origin: WebSocket | null) => {
      const encoder = encoding.createEncoder();

      encoding.writeVarUint(encoder, messageSync);
      syncProtocol.writeUpdate(encoder, update);

      const message = Buffer.from(encoding.toUint8Array(encoder));

      for (const client of clients) {
        if (
          client !== origin &&
          client.readyState === WebSocket.OPEN
        ) {
          client.send(message);
        }
      }
    });
  }

  return room;
}

function sendSyncStep1(ws: WebSocket, doc: Y.Doc): void {
  const encoder = encoding.createEncoder();

  encoding.writeVarUint(encoder, messageSync);
  syncProtocol.writeSyncStep1(encoder, doc);

  ws.send(Buffer.from(encoding.toUint8Array(encoder)));
}

function handleSyncMessage(
  ws: WebSocket,
  doc: Y.Doc,
  data: Buffer
): void {
  const decoder = decoding.createDecoder(new Uint8Array(data));
  const messageType = decoding.readVarUint(decoder);

  if (messageType !== messageSync) {
    return;
  }

  const encoder = encoding.createEncoder();

  encoding.writeVarUint(encoder, messageSync);

  syncProtocol.readSyncMessage(decoder, encoder, doc, ws);

  if (encoding.length(encoder) > 1) {
    ws.send(Buffer.from(encoding.toUint8Array(encoder)));
  }
}

function handleLockMessage(
  ws: WebSocket,
  room: DocumentRoom,
  message: Record<string, unknown>
): void {
  const userId = room.users.get(ws);

  if (!userId) {
    ws.send(JSON.stringify({
      type: "error",
      message: "Register your user ID before using block locking.",
    }));
    return;
  }

  if (
    typeof message.blockId !== "string" ||
    message.blockId.length === 0 ||
    message.blockId.length > 100
  ) {
    ws.send(JSON.stringify({
      type: "error",
      message: "Invalid block ID.",
    }));
    return;
  }

  if (message.action === "lock") {
    const result = room.locks.lockBlock(message.blockId, userId);

    if (result.success) {
      broadcast(room, {
        type: "block-locked",
        lock: result.lock,
      });

      return;
    }

    ws.send(JSON.stringify({
      type: "lock-rejected",
      blockId: message.blockId,
      message: result.message,
      currentLock: result.currentLock,
    }));

    return;
  }

  if (message.action === "unlock") {
    const unlocked = room.locks.unlockBlock(
      message.blockId,
      userId
    );

    if (unlocked) {
      broadcast(room, {
        type: "block-unlocked",
        blockId: message.blockId,
        userId,
      });
    } else {
      ws.send(JSON.stringify({
        type: "unlock-rejected",
        blockId: message.blockId,
        message: "You do not own this block lock.",
      }));
    }

    return;
  }

  ws.send(JSON.stringify({
    type: "error",
    message: "Unknown block-locking action.",
  }));
}

export function attachSynchronization(server: Server): void {
  const wss = new WebSocketServer({
    noServer: true,
  });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(
      request.url ?? "/",
      "http://localhost"
    );

    const match = url.pathname.match(
      /^\/sync\/([a-zA-Z0-9_-]{1,100})$/
    );

    if (!match) {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    const documentId = match[1];

    wss.handleUpgrade(request, socket, head, (ws) => {
      const room = getDocumentRoom(documentId);

      room.clients.add(ws);

      sendSyncStep1(ws, room.doc);

      ws.on("message", (data, isBinary) => {
        if (isBinary) {
          try {
            const buffer = Buffer.isBuffer(data)
              ? data
              : Buffer.from(data as ArrayBuffer);

            handleSyncMessage(ws, room.doc, buffer);
          } catch {
            ws.close(1003, "Invalid synchronization message");
          }

          return;
        }

        try {
          const message: unknown = JSON.parse(data.toString());

          if (
            typeof message !== "object" ||
            message === null ||
            Array.isArray(message)
          ) {
            throw new Error("Invalid message");
          }

          const payload = message as Record<string, unknown>;

          if (payload.type === "register") {
            if (
              typeof payload.userId !== "string" ||
              !/^[a-zA-Z0-9_-]{1,100}$/.test(payload.userId)
            ) {
              ws.send(JSON.stringify({
                type: "error",
                message: "Invalid user ID.",
              }));
              return;
            }

            if (room.users.has(ws)) {
              ws.send(JSON.stringify({
                type: "error",
                message: "User already registered.",
              }));
              return;
            }

            room.users.set(ws, payload.userId);

            ws.send(JSON.stringify({
              type: "registered",
              userId: payload.userId,
            }));

            ws.send(JSON.stringify({
              type: "lock-state",
              locks: room.locks.getAllLocks(),
            }));

            return;
          }

          if (payload.type === "lock") {
            handleLockMessage(ws, room, {
              ...payload,
              action: "lock",
            });
            return;
          }

          if (payload.type === "unlock") {
            handleLockMessage(ws, room, {
              ...payload,
              action: "unlock",
            });
            return;
          }

          ws.send(JSON.stringify({
            type: "error",
            message: "Unknown message type.",
          }));
        } catch {
          ws.send(JSON.stringify({
            type: "error",
            message: "Invalid JSON message.",
          }));
        }
      });

      ws.on("close", () => {
        room.clients.delete(ws);

        const userId = room.users.get(ws);

        if (userId) {
          room.users.delete(ws);

          const hasActiveSession = Array.from(room.users.values()).includes(userId);

          if (!hasActiveSession) {
            const releasedBlocks = room.locks.releaseUserLocks(userId);

            for (const blockId of releasedBlocks) {
              broadcast(room, {
                type: "block-unlocked",
                blockId,
                userId,
                reason: "user-disconnected",
              });
            }
          }
        }
      });
    });
  });
}
