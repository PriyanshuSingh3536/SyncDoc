
import * as Y from "yjs";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as syncProtocol from "y-protocols/sync";
import WebSocket from "ws";

const documentId = "concurrency-test-001";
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

  return { doc, socket };
}

async function runTest() {
  const client1 = createClient("Client 1");
  const client2 = createClient("Client 2");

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

  await new Promise((resolve) => setTimeout(resolve, 500));

  console.log("Both clients are ready for concurrent editing.");

  client1.doc.getText("content").insert(0, "Hello from User 1");
  client2.doc.getText("content").insert(0, "Hello from User 2");

  await new Promise((resolve) => setTimeout(resolve, 1000));

  const text1 = client1.doc.getText("content").toString();
  const text2 = client2.doc.getText("content").toString();

  console.log("Client 1 final document:", text1);
  console.log("Client 2 final document:", text2);

  const passed =
    text1 === text2 &&
    text1.includes("Hello from User 1") &&
    text1.includes("Hello from User 2");

  if (passed) {
    console.log("PASS: Concurrent updates merged successfully.");
  } else {
    console.error("FAIL: Concurrent updates did not converge.");
    process.exitCode = 1;
  }

  client1.socket.close();
  client2.socket.close();

  client1.doc.destroy();
  client2.doc.destroy();
}

runTest().catch((error) => {
  console.error("Concurrent test failed:", error);
  process.exitCode = 1;
});
