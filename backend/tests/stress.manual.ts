
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import WebSocket from "ws";

const TOTAL_CLIENTS = 10;
const documentId = "stress-test-001";
const serverUrl = `ws://localhost:5000/sync/${documentId}`;

function createClient(id: number) {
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
    console.log(`Client ${id} connected`);

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeSyncStep1(encoder, doc);

    socket.send(Buffer.from(encoding.toUint8Array(encoder)));
  });

  socket.on("message", (data) => {
    const decoder = decoding.createDecoder(new Uint8Array(data as Buffer));
    const messageType = decoding.readVarUint(decoder);

    if (messageType !== 0) return;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);

    syncProtocol.readSyncMessage(decoder, encoder, doc, socket);

    if (encoding.length(encoder) > 1) {
      socket.send(Buffer.from(encoding.toUint8Array(encoder)));
    }
  });

  return { id, doc, socket };
}

async function waitForConnections(clients: ReturnType<typeof createClient>[]) {
  await Promise.all(
    clients.map(
      ({ socket }) =>
        new Promise<void>((resolve, reject) => {
          if (socket.readyState === WebSocket.OPEN) {
            resolve();
            return;
          }

          socket.once("open", resolve);
          socket.once("error", reject);
        })
    )
  );
}

async function runStressTest() {
  const clients = Array.from(
    { length: TOTAL_CLIENTS },
    (_, index) => createClient(index + 1)
  );

  try {
    await waitForConnections(clients);

    console.log(`All ${TOTAL_CLIENTS} clients connected.`);

    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Every client inserts a unique message.
    clients.forEach(({ id, doc }) => {
      const text = `User${id} `;
      doc.getText("content").insert(0, text);
    });

    console.log("All clients submitted their updates.");

    // Allow updates to reach all clients.
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const finalDocuments = clients.map(({ doc }) =>
      doc.getText("content").toString()
    );

    const firstDocument = finalDocuments[0];

    const allClientsHaveSameDocument =
      finalDocuments.every((text) => text === firstDocument);

    const allUpdatesPresent = Array.from(
      { length: TOTAL_CLIENTS },
      (_, index) => `User${index + 1} `
    ).every((message) => firstDocument.includes(message));

    console.log("Final document:", firstDocument);
    console.log("Connected clients:", clients.length);
    console.log("All clients have same document:", allClientsHaveSameDocument);
    console.log("All 10 updates present:", allUpdatesPresent);

    if (allClientsHaveSameDocument && allUpdatesPresent) {
      console.log("PASS: 10-client stress test successful.");
    } else {
      console.error("FAIL: 10-client synchronization failed.");
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("Stress test failed:", error);
    process.exitCode = 1;
  } finally {
    clients.forEach(({ doc, socket }) => {
      socket.close();
      doc.destroy();
    });
  }
}

runStressTest();
