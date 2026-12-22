import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import WebSocket from "ws";
import { attachSynchronization } from "../src/modules/synchronization/synchronization.server.js";

let server: Server;
let serverUrl: string;

function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
}

function waitForMessage(
  ws: WebSocket,
  predicate: (message: Record<string, any>) => boolean
): Promise<Record<string, any>> {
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

  const lockState = waitForMessage(
    ws,
    (message) => message.type === "lock-state"
  );

  ws.send(JSON.stringify({
    type: "register",
    userId,
  }));

  await Promise.all([registered, lockState]);
}

async function closeClient(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.CLOSED) return;

  await new Promise<void>((resolve) => {
    ws.once("close", () => resolve());

    if (ws.readyState === WebSocket.CONNECTING) {
      ws.once("open", () => ws.close());
    } else {
      ws.close();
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

  serverUrl = `ws://127.0.0.1:${address.port}/sync/session-lock-test`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
});

describe("WebSocket multi-session block locking", () => {
  it("should retain user locks while another session remains connected", async () => {
    const firstSession = new WebSocket(serverUrl);
    const secondSession = new WebSocket(serverUrl);
    let anotherUser: WebSocket | undefined;

    try {
      await Promise.all([
        waitForOpen(firstSession),
        waitForOpen(secondSession),
      ]);

      await Promise.all([
        register(firstSession, "shared-user"),
        register(secondSession, "shared-user"),
      ]);

      const lockNotification = waitForMessage(
        secondSession,
        (message) =>
          message.type === "block-locked" &&
          message.lock?.blockId === "shared-block"
      );

      firstSession.send(JSON.stringify({
        type: "lock",
        blockId: "shared-block",
      }));

      const initialLock = await lockNotification;

      expect(initialLock.lock.userId).toBe("shared-user");

      await closeClient(firstSession);

      anotherUser = new WebSocket(serverUrl);
      await waitForOpen(anotherUser);
      await register(anotherUser, "different-user");

      const lockResult = waitForMessage(
        anotherUser,
        (message) =>
          (message.type === "lock-rejected" ||
            message.type === "block-locked") &&
          message.blockId === "shared-block" ||
          (message.type === "block-locked" &&
            message.lock?.blockId === "shared-block")
      );

      anotherUser.send(JSON.stringify({
        type: "lock",
        blockId: "shared-block",
      }));

      const result = await lockResult;

      expect(result.type).toBe("lock-rejected");
      expect(result.currentLock?.userId).toBe("shared-user");
    } finally {
      await Promise.all([
        closeClient(firstSession),
        closeClient(secondSession),
        ...(anotherUser ? [closeClient(anotherUser)] : []),
      ]);
    }
  });

  it("should release user locks when the final session disconnects", async () => {
    const owner = new WebSocket(serverUrl);
    const observer = new WebSocket(serverUrl);

    try {
      await Promise.all([
        waitForOpen(owner),
        waitForOpen(observer),
      ]);

      await Promise.all([
        register(owner, "final-session-owner"),
        register(observer, "observer-user"),
      ]);

      const lockNotification = waitForMessage(
        observer,
        (message) =>
          message.type === "block-locked" &&
          message.lock?.blockId === "final-session-block"
      );

      owner.send(JSON.stringify({
        type: "lock",
        blockId: "final-session-block",
      }));

      const initialLock = await lockNotification;

      expect(initialLock.lock.userId).toBe("final-session-owner");

      const unlockNotification = waitForMessage(
        observer,
        (message) =>
          message.type === "block-unlocked" &&
          message.blockId === "final-session-block"
      );

      await closeClient(owner);

      const unlockEvent = await unlockNotification;

      expect(unlockEvent.userId).toBe("final-session-owner");
      expect(unlockEvent.reason).toBe("user-disconnected");
    } finally {
      await Promise.all([
        closeClient(owner),
        closeClient(observer),
      ]);
    }
  });
});