import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import WebSocket from "ws";
import { attachSynchronization } from "../src/modules/synchronization/synchronization.server.js";

let server: Server;
let serverUrl: string;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForCondition(
  condition: () => boolean,
  description: string,
  timeout = 5000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    const check = () => {
      if (condition()) {
        resolve();
        return;
      }

      if (Date.now() - start >= timeout) {
        reject(new Error(`Timeout: ${description}`));
        return;
      }

      setTimeout(check, 25);
    };

    check();
  });
}

function createClient(documentId = "room-lifecycle-test") {
  const doc = new Y.Doc();
  const socket = new WebSocket(`${serverUrl}/${documentId}`);

  doc.on("update", (update, origin) => {
    if (origin === socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeUpdate(encoder, update);

    socket.send(Buffer.from(encoding.toUint8Array(encoder)));
  });

  socket.on("open", () => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeSyncStep1(encoder, doc);

    socket.send(Buffer.from(encoding.toUint8Array(encoder)));
  });

  socket.on("message", (data) => {
    const decoder = decoding.createDecoder(
      new Uint8Array(data as Buffer)
    );

    const messageType = decoding.readVarUint(decoder);

    if (messageType !== 0) return;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);

    syncProtocol.readSyncMessage(decoder, encoder, doc, socket);

    if (
      encoding.length(encoder) > 1 &&
      socket.readyState === WebSocket.OPEN
    ) {
      socket.send(Buffer.from(encoding.toUint8Array(encoder)));
    }
  });

  return { doc, socket };
}

async function closeClient(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) return;

  await new Promise<void>((resolve) => {
    socket.once("close", () => resolve());

    if (socket.readyState === WebSocket.CONNECTING) {
      socket.once("open", () => socket.close());
    } else {
      socket.close();
    }
  });
}

beforeAll(async () => {
  server = createServer();
  attachSynchronization(server);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Could not determine test server port.");
  }

  serverUrl = `ws://127.0.0.1:${address.port}/sync`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
});

describe("WebSocket document room lifecycle", () => {
  it("should preserve document data after the last client disconnects", async () => {
    const firstClient = createClient();

    try {
      await new Promise<void>((resolve, reject) => {
        firstClient.socket.once("open", () => resolve());
        firstClient.socket.once("error", reject);
      });

      firstClient.doc.getText("content").insert(
        0,
        "Persistent SyncDoc Content"
      );

      await wait(150);

      await closeClient(firstClient.socket);
      firstClient.doc.destroy();

      const secondClient = createClient();

      try {
        await new Promise<void>((resolve, reject) => {
          secondClient.socket.once("open", () => resolve());
          secondClient.socket.once("error", reject);
        });

        await waitForCondition(
          () =>
            secondClient.doc.getText("content").toString() ===
            "Persistent SyncDoc Content",
          "Document data after room reconnection"
        );

        expect(
          secondClient.doc.getText("content").toString()
        ).toBe("Persistent SyncDoc Content");
      } finally {
        await closeClient(secondClient.socket);
        secondClient.doc.destroy();
      }
    } catch (error) {
      if (firstClient.socket.readyState !== WebSocket.CLOSED) {
        await closeClient(firstClient.socket);
      }

      throw error;
    }
  });

  it("should isolate data between different document rooms", async () => {
    const clientA = createClient("document-isolation-A");
    const clientB = createClient("document-isolation-B");

    try {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          clientA.socket.once("open", resolve);
          clientA.socket.once("error", reject);
        }),
        new Promise<void>((resolve, reject) => {
          clientB.socket.once("open", resolve);
          clientB.socket.once("error", reject);
        })
      ]);

      clientA.doc.getText("content").insert(0, "Document A Content");

      await wait(200);

      expect(clientA.doc.getText("content").toString())
        .toBe("Document A Content");

      expect(clientB.doc.getText("content").toString())
        .toBe("");

      clientB.doc.getText("content").insert(0, "Document B Content");

      await wait(200);

      expect(clientB.doc.getText("content").toString())
        .toBe("Document B Content");

      expect(clientA.doc.getText("content").toString())
        .toBe("Document A Content");
    } finally {
      await Promise.all([
        closeClient(clientA.socket),
        closeClient(clientB.socket)
      ]);

      clientA.doc.destroy();
      clientB.doc.destroy();
    }
  });
});
