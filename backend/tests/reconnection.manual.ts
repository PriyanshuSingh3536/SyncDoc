
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import WebSocket from "ws";
import assert from "node:assert/strict";

const documentId = `reconnect-${Date.now()}`;
const serverUrl = `ws://localhost:5000/sync/${documentId}`;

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

function createClient(name: string) {
  const doc = new Y.Doc();
  let socket: WebSocket;

  function connect(): Promise<WebSocket> {
    socket = new WebSocket(serverUrl);

    doc.on("update", handleDocumentUpdate);

    function handleDocumentUpdate(
      update: Uint8Array,
      origin: unknown
    ) {
      if (
        origin === socket ||
        socket.readyState !== WebSocket.OPEN
      ) {
        return;
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 0);
      syncProtocol.writeUpdate(encoder, update);

      socket.send(Buffer.from(encoding.toUint8Array(encoder)));
    }

    socket.on("open", () => {
      console.log(`${name} connected`);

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

      syncProtocol.readSyncMessage(
        decoder,
        encoder,
        doc,
        socket
      );

      if (encoding.length(encoder) > 1) {
        socket.send(Buffer.from(encoding.toUint8Array(encoder)));
      }
    });

    return new Promise((resolve, reject) => {
      socket.once("open", () => resolve(socket));
      socket.once("error", reject);
    });
  }

  return {
    doc,
    connect,
    close: async () => {
      doc.off("update", handleDocumentUpdatePlaceholder);
      if (socket && socket.readyState !== WebSocket.CLOSED) {
        await new Promise<void>((resolve) => {
          socket.once("close", () => resolve());
          socket.close();
        });
      }
    },
    destroy: () => doc.destroy(),
  };
}

// Placeholder for cleanup; document is destroyed at test end.
function handleDocumentUpdatePlaceholder() {}

async function runTest() {
  const client1 = createClient("Client 1");
  const client2 = createClient("Client 2");

  try {
    await client1.connect();
    await client2.connect();

    const text1 = client1.doc.getText("content");
    const text2 = client2.doc.getText("content");

    text1.insert(0, "Initial SyncDoc Content");

    await waitForCondition(
      () => text2.toString() === "Initial SyncDoc Content",
      "Initial synchronization"
    );

    console.log("PASS: Initial document synchronized.");

    await client2.close();

    console.log("Client 2 disconnected.");

    text1.insert(text1.length, " - Updated While Offline");

    await wait(300);

    await client2.connect();

    await waitForCondition(
      () =>
        text2.toString() ===
        "Initial SyncDoc Content - Updated While Offline",
      "Reconnection synchronization"
    );

    console.log("PASS: Reconnected client received latest updates.");

    assert.equal(text1.toString(), text2.toString());

    console.log("PASS: Both clients have identical documents.");
    console.log("ALL RECONNECTION TESTS PASSED.");
  } finally {
    client1.doc.destroy();
    client2.doc.destroy();
  }
}

runTest().catch((error) => {
  console.error("RECONNECTION TEST FAILED:", error);
  process.exitCode = 1;
});
