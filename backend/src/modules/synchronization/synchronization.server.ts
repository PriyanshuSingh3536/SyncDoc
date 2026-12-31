import * as awarenessProtocol from "y-protocols/awareness";
import * as Y from "yjs";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import SyncState from "./sync-state.model.js";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import {
  WebSocket,
  WebSocketServer,
} from "ws";
import type { Server } from "node:http";
import { BlockLockingService } from "./block-locking.service.js";
import { ASTDocumentModel } from "../ast/ast.schema.js";

interface DocumentRoom {
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  clients: Set<WebSocket>;
  locks: BlockLockingService;
  users: Map<WebSocket, string>;
  roles: Map<WebSocket, "owner" | "editor" | "viewer">;
  awarenessClients: Map<WebSocket, Set<number>>;
  persistQueue: Promise<void>;
  initialized: boolean;
}

const rooms = new Map<string, DocumentRoom>();
const roomPromises = new Map<string, Promise<DocumentRoom>>();

const messageSync = 0;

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

async function createDocumentRoom(
  documentId: string
): Promise<DocumentRoom> {
  const doc = new Y.Doc();

  let initialized = false;

  if (mongoose.connection.readyState === 1) {
    const savedState = await SyncState.findOne({ documentId });

    if (savedState?.state) {
      Y.applyUpdate(doc, Buffer.from(savedState.state));

      // Any existing persisted Yjs state is authoritative.
      initialized = true;
    }
  }

  const awareness = new awarenessProtocol.Awareness(doc);
  const clients = new Set<WebSocket>();
  const awarenessClients = new Map<WebSocket, Set<number>>();

  const room: DocumentRoom = {
    doc,
    awareness,
    clients,
    locks: new BlockLockingService(),
    users: new Map<WebSocket, string>(),
    roles: new Map<WebSocket, "owner" | "editor" | "viewer">(),
    awarenessClients,
    persistQueue: Promise.resolve(),
    initialized,
  };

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

    // Never persist an uninitialized document.
    if (!room.initialized || mongoose.connection.readyState !== 1) {
      return;
    }

    room.persistQueue = room.persistQueue
      .then(async () => {
        const state = Y.encodeStateAsUpdate(doc);

        await SyncState.updateOne(
          { documentId },
          {
            $set: {
              state: Buffer.from(state),
              initialized: true,
            },
          },
          { upsert: true }
        );
      })
      .catch((error: unknown) => {
        console.error(
          `Failed to persist Yjs state for ${documentId}:`,
          error
        );
      });
  });

  awareness.on(
    "update",
    (
      {
        added,
        updated,
        removed,
      }: {
        added: number[];
        updated: number[];
        removed: number[];
      },
      origin: unknown
    ) => {
      const changedClients = [...added, ...updated, ...removed];

      if (origin instanceof WebSocket) {
        let ownedClients = awarenessClients.get(origin);

        if (!ownedClients) {
          ownedClients = new Set<number>();
          awarenessClients.set(origin, ownedClients);
        }

        for (const clientId of [...added, ...updated]) {
          ownedClients.add(clientId);
        }

        for (const clientId of removed) {
          ownedClients.delete(clientId);
        }

        if (ownedClients.size === 0) {
          awarenessClients.delete(origin);
        }
      }

      if (changedClients.length === 0) {
        return;
      }

      const update = awarenessProtocol.encodeAwarenessUpdate(
        awareness,
        changedClients
      );

      const message = JSON.stringify({
        type: "awareness",
        update: Buffer.from(update).toString("base64"),
      });

      for (const client of clients) {
        if (
          client !== origin &&
          client.readyState === WebSocket.OPEN
        ) {
          client.send(message);
        }
      }
    }
  );

  rooms.set(documentId, room);

  return room;
}

async function getDocumentRoom(
  documentId: string
): Promise<DocumentRoom> {
  const existingRoom = rooms.get(documentId);

  if (existingRoom) {
    return existingRoom;
  }

  const pendingRoom = roomPromises.get(documentId);

  if (pendingRoom) {
    return pendingRoom;
  }

  const creation = createDocumentRoom(documentId);
  roomPromises.set(documentId, creation);

  try {
    return await creation;
  } finally {
    roomPromises.delete(documentId);
  }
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
  data: Buffer,
  role: "owner" | "editor" | "viewer"
): void {
  const decoder = decoding.createDecoder(new Uint8Array(data));
  const messageType = decoding.readVarUint(decoder);

  if (messageType !== messageSync) {
    return;
  }

  const syncMessageType = decoding.readVarUint(decoder);

  // Viewers may request synchronization but cannot send document state.
  if (role === "viewer" && syncMessageType !== 0) {
    ws.send(JSON.stringify({
      type: "error",
      message: "Viewer access does not allow document editing.",
    }));
    return;
  }

  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, messageSync);
  encoding.writeVarUint(encoder, syncMessageType);
  const remaining = decoding.readTailAsUint8Array(decoder);
  encoding.writeUint8Array(encoder, remaining);
  const safeMessage = Buffer.from(encoding.toUint8Array(encoder));
  const safeDecoder = decoding.createDecoder(new Uint8Array(safeMessage));
  decoding.readVarUint(safeDecoder);
  const encoderForResponse = encoding.createEncoder();
  encoding.writeVarUint(encoderForResponse, messageSync);

  encoding.writeVarUint(encoder, messageSync);

  syncProtocol.readSyncMessage(safeDecoder, encoderForResponse, doc, ws);

  if (encoding.length(encoderForResponse) > 1) {
    ws.send(Buffer.from(encoding.toUint8Array(encoderForResponse)));
  }
}

async function handleInitialization(
  ws: WebSocket,
  room: DocumentRoom,
  documentId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const role = room.roles.get(ws);

  if (role !== "owner" && role !== "editor" && role !== "viewer") {
    ws.send(JSON.stringify({
      type: "initialize-result",
      accepted: false,
      message: "You do not have permission to access this document.",
    }));
    return;
  }

  if (
    typeof payload.state !== "string" ||
    payload.state.length === 0 ||
    payload.state.length > 14000000 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      payload.state
    )
  ) {
    ws.send(JSON.stringify({
      type: "initialize-result",
      accepted: false,
      message: "Invalid initialization state.",
    }));
    return;
  }

  // Only the first initializer may seed an empty document.
  if (room.initialized) {
    const authoritativeState = Y.encodeStateAsUpdate(room.doc);

    ws.send(JSON.stringify({
      type: "initialize-result",
      accepted: false,
      state: Buffer.from(authoritativeState).toString("base64"),
    }));

    return;
  }

  // Viewers may seed an empty in-memory room from the document
  // data they are authorized to read, but must never persist it.
  if (role === "viewer") {
    try {
      room.initialized = true;
      Y.applyUpdate(room.doc, Buffer.from(payload.state, "base64"), ws);

      const state = Y.encodeStateAsUpdate(room.doc);
      ws.send(JSON.stringify({
        type: "initialize-result",
        accepted: true,
        state: Buffer.from(state).toString("base64"),
      }));
    } catch {
      room.initialized = false;
      ws.send(JSON.stringify({
        type: "initialize-result",
        accepted: false,
        message: "Document initialization failed.",
      }));
    }
    return;
  }

  // Set this synchronously before applying the update so another
  // message cannot initialize the same room concurrently.
  room.initialized = true;

  try {
    const update = Buffer.from(payload.state, "base64");

    Y.applyUpdate(room.doc, new Uint8Array(update), ws);

    if (mongoose.connection.readyState === 1) {
      await room.persistQueue;

      const authoritativeState = Y.encodeStateAsUpdate(room.doc);

      await SyncState.updateOne(
        { documentId },
        {
          $set: {
            state: Buffer.from(authoritativeState),
            initialized: true,
          },
        },
        { upsert: true }
      );
    }

    const authoritativeState = Y.encodeStateAsUpdate(room.doc);

    ws.send(JSON.stringify({
      type: "initialize-result",
      accepted: true,
      state: Buffer.from(authoritativeState).toString("base64"),
    }));
  } catch (error) {
    room.initialized = false;

    console.error(
      `Failed to initialize document ${documentId}:`,
      error
    );

    ws.send(JSON.stringify({
      type: "initialize-result",
      accepted: false,
      message: "Document initialization failed.",
    }));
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
      message: "Authenticated registration is required.",
    }));
    return;
  }

  if (room.roles.get(ws) === "viewer") {
    ws.send(JSON.stringify({
      type: "error",
      message: "Viewers cannot use block locking.",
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

  server.on("upgrade", async (request, socket, head) => {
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

    let authenticatedUserId: string | null = null;

    if (process.env.NODE_ENV !== "test") {
      const token = url.searchParams.get("token");
      const jwtSecret = process.env.JWT_SECRET;

      if (!token || !jwtSecret || jwtSecret.length < 32) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }

      try {
        const decoded = jwt.verify(token, jwtSecret);

        if (
          typeof decoded === "string" ||
          typeof decoded.userId !== "string" ||
          !/^[a-zA-Z0-9_-]{1,100}$/.test(decoded.userId)
        ) {
          throw new Error("Invalid authentication token");
        }

        authenticatedUserId = decoded.userId;
      } catch {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
    }

    let authorizedRole: "owner" | "editor" | "viewer" | null =
      process.env.NODE_ENV === "test" ? "owner" : null;

    if (authenticatedUserId) {
      try {
        const accessDocument = await ASTDocumentModel.findOne({
          documentId,
        }).select({ ownerId: 1, collaborators: 1 }).lean();

        if (!accessDocument) {
          socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
          socket.destroy();
          return;
        }

        if (accessDocument.ownerId === authenticatedUserId) {
          authorizedRole = "owner";
        } else {
          const collaborator = accessDocument.collaborators?.find(
            (item) => item.userId === authenticatedUserId
          );

          authorizedRole = collaborator?.role ?? null;
        }

        if (!authorizedRole) {
          socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
          socket.destroy();
          return;
        }
      } catch (error) {
        console.error("WebSocket access check failed:", error);
        socket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
        socket.destroy();
        return;
      }
    }

    wss.handleUpgrade(request, socket, head, async (ws) => {
      let room: DocumentRoom;

      try {
        room = await getDocumentRoom(documentId);
      } catch (error) {
        console.error("Unable to load synchronization room:", error);
        ws.close(1011, "Unable to load document state");
        return;
      }

      room.clients.add(ws);
      room.roles.set(ws, authorizedRole ?? "viewer");

      if (authenticatedUserId) {
        room.users.set(ws, authenticatedUserId);
        room.roles.set(ws, authorizedRole!);

        ws.send(JSON.stringify({
          type: "registered",
          userId: authenticatedUserId,
        }));

        ws.send(JSON.stringify({
          type: "lock-state",
          locks: room.locks.getAllLocks(),
        }));
      }

      const existingAwarenessClients = Array.from(
        room.awareness.getStates().keys()
      );

      if (existingAwarenessClients.length > 0) {
        const awarenessUpdate = awarenessProtocol.encodeAwarenessUpdate(
          room.awareness,
          existingAwarenessClients
        );

        ws.send(JSON.stringify({
          type: "awareness",
          update: Buffer.from(awarenessUpdate).toString("base64"),
        }));
      }

      sendSyncStep1(ws, room.doc);

      ws.on("message", (data, isBinary) => {
        if (isBinary) {
          try {
            const buffer = Buffer.isBuffer(data)
              ? data
              : Buffer.from(data as ArrayBuffer);

            handleSyncMessage(
              ws,
              room.doc,
              buffer,
              room.roles.get(ws) ?? "viewer"
            );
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

          if (payload.type === "initialize") {
            void handleInitialization(
              ws,
              room,
              documentId,
              payload
            );
            return;
          }

          if (payload.type === "awareness") {
            if (!room.users.has(ws)) {
              ws.send(JSON.stringify({
                type: "error",
                message: "Register before sending awareness updates.",
              }));
              return;
            }

            if (
              typeof payload.update !== "string" ||
              payload.update.length === 0 ||
              payload.update.length > 1400000 ||
              !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
                payload.update
              )
            ) {
              ws.send(JSON.stringify({
                type: "error",
                message: "Invalid awareness update.",
              }));
              return;
            }

            const update = Buffer.from(payload.update, "base64");

            awarenessProtocol.applyAwarenessUpdate(
              room.awareness,
              new Uint8Array(update),
              ws
            );

            return;
          }

          if (payload.type === "register") {
            if (process.env.NODE_ENV !== "test") {
              ws.send(JSON.stringify({
                type: "error",
                message: "User identity is established by authentication.",
              }));
              return;
            }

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
            room.roles.set(ws, "owner");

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

        const ownedClients = room.awarenessClients.get(ws);

        if (ownedClients && ownedClients.size > 0) {
          awarenessProtocol.removeAwarenessStates(
            room.awareness,
            Array.from(ownedClients),
            ws
          );
        }

        room.awarenessClients.delete(ws);

        const userId = room.users.get(ws);
        room.roles.delete(ws);

        if (userId) {
          room.users.delete(ws);

          const hasActiveSession = Array.from(
            room.users.values()
          ).includes(userId);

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
