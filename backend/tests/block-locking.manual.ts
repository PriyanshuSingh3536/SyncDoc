
import WebSocket from "ws";
import assert from "node:assert/strict";

const URL = "ws://localhost:5000/sync/block-lock-test";

function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
}

function waitForMessage(
  ws: WebSocket,
  predicate: (message: any) => boolean
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.off("message", listener);
      reject(new Error("Timed out waiting for WebSocket message"));
    }, 5000);

    const listener = (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) return;

      try {
        const message = JSON.parse(data.toString());

        if (predicate(message)) {
          clearTimeout(timeout);
          ws.off("message", listener);
          resolve(message);
        }
      } catch {
        // Ignore unrelated messages.
      }
    };

    ws.on("message", listener);
  });
}

async function register(
  ws: WebSocket,
  userId: string
): Promise<void> {
  const registered = waitForMessage(
    ws,
    (message) => message.type === "registered"
  );

  ws.send(JSON.stringify({
    type: "register",
    userId,
  }));

  await registered;

  await waitForMessage(
    ws,
    (message) => message.type === "lock-state"
  );
}

async function runTest(): Promise<void> {
  const client1 = new WebSocket(URL);
  const client2 = new WebSocket(URL);

  try {
    await Promise.all([
      waitForOpen(client1),
      waitForOpen(client2),
    ]);

    console.log("Both WebSocket clients connected.");

    await Promise.all([
      register(client1, "user-1"),
      register(client2, "user-2"),
    ]);

    console.log("Both users registered.");

    // Test 1: User 1 locks a block.
    const lockForClient1 = waitForMessage(
      client1,
      (message) => message.type === "block-locked"
    );

    const lockForClient2 = waitForMessage(
      client2,
      (message) => message.type === "block-locked"
    );

    client1.send(JSON.stringify({
      type: "lock",
      blockId: "block-1",
    }));

    const [firstLock] = await Promise.all([
      lockForClient1,
      lockForClient2,
    ]);

    assert.equal(firstLock.lock.userId, "user-1");

    console.log("PASS: User 1 successfully locked block-1.");

    // Test 2: User 2 tries to lock the same block.
    const rejection = waitForMessage(
      client2,
      (message) => message.type === "lock-rejected"
    );

    client2.send(JSON.stringify({
      type: "lock",
      blockId: "block-1",
    }));

    await rejection;

    console.log("PASS: User 2 was rejected.");

    // Test 3: User 1 unlocks the block.
    const unlockForClient1 = waitForMessage(
      client1,
      (message) => message.type === "block-unlocked"
    );

    const unlockForClient2 = waitForMessage(
      client2,
      (message) => message.type === "block-unlocked"
    );

    client1.send(JSON.stringify({
      type: "unlock",
      blockId: "block-1",
    }));

    await Promise.all([
      unlockForClient1,
      unlockForClient2,
    ]);

    console.log("PASS: User 1 unlocked block-1.");

    // Test 4: Disconnect automatically releases locks.
    const disconnectLock1 = waitForMessage(
      client1,
      (message) => message.type === "block-locked"
        && message.lock.blockId === "block-2"
    );

    const disconnectLock2 = waitForMessage(
      client2,
      (message) => message.type === "block-locked"
        && message.lock.blockId === "block-2"
    );

    client1.send(JSON.stringify({
      type: "lock",
      blockId: "block-2",
    }));

    await Promise.all([
      disconnectLock1,
      disconnectLock2,
    ]);

    const disconnectedUnlock = waitForMessage(
      client2,
      (message) => message.type === "block-unlocked"
        && message.blockId === "block-2"
        && message.reason === "user-disconnected"
    );

    client1.close();

    await disconnectedUnlock;

    console.log("PASS: Disconnect automatically released the lock.");

    // Test 5: User 2 can now acquire the released block.
    const secondUserLock = waitForMessage(
      client2,
      (message) => message.type === "block-locked"
        && message.lock.blockId === "block-2"
    );

    client2.send(JSON.stringify({
      type: "lock",
      blockId: "block-2",
    }));

    const finalLock = await secondUserLock;

    assert.equal(finalLock.lock.userId, "user-2");

    console.log("PASS: User 2 acquired block-2 after disconnect.");
    console.log("ALL WEBSOCKET BLOCK-LOCKING TESTS PASSED.");
  } finally {
    if (client1.readyState !== WebSocket.CLOSED) {
      client1.close();
    }

    if (client2.readyState !== WebSocket.CLOSED) {
      client2.close();
    }
  }
}

runTest().catch((error) => {
  console.error("BLOCK-LOCKING TEST FAILED:", error);
  process.exitCode = 1;
});
