
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import WebSocket from "ws";
import assert from "node:assert/strict";

const documentId = `crdt-conflict-${Date.now()}`;
const serverUrl = `ws://localhost:5000/sync/${documentId}`;

function createClient(name: string) {
  const doc = new Y.Doc();
  const socket = new WebSocket(serverUrl);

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
    console.log(`${name} connected`);

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeSyncStep1(encoder, doc);

    socket.send(Buffer.from(encoding.toUint8Array(encoder)));
  });

  socket.on("message", (data) => {
    try {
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
    } catch (error) {
      console.error(`${name} message error:`, error);
    }
  });

  return { name, doc, socket };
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

async function runTest() {
  const client1 = createClient("Client 1");
  const client2 = createClient("Client 2");

  try {
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        client1.socket.once("open", resolve);
        client1.socket.once("error", reject);
      }),
      new Promise<void>((resolve, reject) => {
        client2.socket.once("open", resolve);
        client2.socket.once("error", reject);
      }),
    ]);

    console.log("Both clients connected.");

    const text1 = client1.doc.getText("content");
    const text2 = client2.doc.getText("content");

    // Initialize a shared document.
    text1.insert(0, "ABCDE");

    await waitForCondition(
      () => text2.toString() === "ABCDE",
      "Initial document synchronization"
    );

    console.log("PASS: Initial document synchronized.");

    // Scenario 1: Concurrent deletion and insertion.
    text1.delete(1, 1);
    text2.insert(2, "X");

    await waitForCondition(
      () =>
        text1.toString() === text2.toString() &&
        text1.toString().includes("X") &&
        !text1.toString().includes("B"),
      "Concurrent insertion and deletion"
    );

    console.log("PASS: Concurrent insert and delete merged.");
    console.log("Document after scenario 1:", text1.toString());

    // Scenario 2: Both users insert at the same position.
    text1.insert(0, "USER1-");
    text2.insert(0, "USER2-");

    await waitForCondition(
      () =>
        text1.toString() === text2.toString() &&
        text1.toString().includes("USER1-") &&
        text1.toString().includes("USER2-"),
      "Same-position concurrent insertions"
    );

    console.log("PASS: Same-position insertions converged.");
    console.log("Document after scenario 2:", text1.toString());

    // Scenario 3: Concurrent updates to the same Y.Map property.
    const map1 = client1.doc.getMap("metadata");
    const map2 = client2.doc.getMap("metadata");

    map1.set("title", "Initial Title");

    await waitForCondition(
      () => map2.get("title") === "Initial Title",
      "Initial map synchronization"
    );

    map1.set("title", "Title from User 1");
    map2.set("title", "Title from User 2");

    await waitForCondition(
      () =>
        map1.get("title") === map2.get("title") &&
        (
          map1.get("title") === "Title from User 1" ||
          map1.get("title") === "Title from User 2"
        ),
      "Concurrent map updates"
    );

    console.log("PASS: Concurrent map updates converged.");
    console.log("Final title:", map1.get("title"));

    // Final consistency verification.
    assert.equal(text1.toString(), text2.toString());
    assert.equal(map1.get("title"), map2.get("title"));

    console.log("PASS: Both clients have identical final documents.");
    console.log("ALL CRDT CONFLICT TESTS PASSED.");
  } finally {
    client1.socket.close();
    client2.socket.close();

    client1.doc.destroy();
    client2.doc.destroy();
  }
}

runTest().catch((error) => {
  console.error("CRDT CONFLICT TEST FAILED:", error);
  process.exitCode = 1;
});
