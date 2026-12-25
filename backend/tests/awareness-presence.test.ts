import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import * as Y from "yjs";
import * as awarenessProtocol from "y-protocols/awareness";
import WebSocket from "ws";
let server: Server;
let serverUrl: string;
import { attachSynchronization } from "../src/modules/synchronization/synchronization.server.js";
function wait(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
function createClient(documentId: string) { const socket = new WebSocket(`${serverUrl}/${documentId}`); return socket; }
async function registerClient(socket: WebSocket, userId: string): Promise<void> { await new Promise<void>((resolve, reject) => { socket.once("open", () => { socket.send(JSON.stringify({ type: "register", userId })); }); socket.on("message", (data) => { try { const message = JSON.parse(data.toString()); if (message.type === "registered") resolve(); if (message.type === "error") reject(new Error(message.message)); } catch {} }); socket.once("error", reject); }); }
beforeAll(async () => { server = createServer(); attachSynchronization(server); await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Server address unavailable"); serverUrl = `ws://127.0.0.1:${address.port}/sync`; });
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });
async function closeClient(socket: WebSocket): Promise<void> { if (socket.readyState === WebSocket.CLOSED) return; await new Promise<void>((resolve) => { socket.once("close", () => resolve()); if (socket.readyState === WebSocket.CONNECTING) socket.once("open", () => socket.close()); else socket.close(); }); }
function waitForAwareness(socket: WebSocket): Promise<{ update: string }> { return new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error("Awareness message timeout")), 5000); const listener = (data: WebSocket.RawData) => { try { const message = JSON.parse(data.toString()); if (message.type === "awareness" && typeof message.update === "string") { clearTimeout(timer); socket.off("message", listener); resolve({ update: message.update }); } } catch {} }; socket.on("message", listener); }); }
describe("WebSocket Awareness presence", () => { it("should broadcast one registered user presence to another user", async () => { const clientA = createClient("awareness-broadcast-test"); const clientB = createClient("awareness-broadcast-test"); const docA = new Y.Doc(); const docB = new Y.Doc(); const awarenessA = new awarenessProtocol.Awareness(docA); const awarenessB = new awarenessProtocol.Awareness(docB); try { await Promise.all([registerClient(clientA, "user-a"), registerClient(clientB, "user-b")]); const incoming = waitForAwareness(clientB); awarenessA.setLocalStateField("user", { name: "User A" }); const update = awarenessProtocol.encodeAwarenessUpdate(awarenessA, [awarenessA.clientID]); clientA.send(JSON.stringify({ type: "awareness", update: Buffer.from(update).toString("base64") })); const message = await incoming; awarenessProtocol.applyAwarenessUpdate(awarenessB, new Uint8Array(Buffer.from(message.update, "base64")), "server"); expect(awarenessB.getStates().get(awarenessA.clientID)).toEqual({ user: { name: "User A" } }); } finally { awarenessA.destroy(); awarenessB.destroy(); await Promise.all([closeClient(clientA), closeClient(clientB)]); } });   it("should send existing presence to a newly joined user", async () => {
    const clientA = createClient("awareness-late-join-test");
    const clientB = createClient("awareness-late-join-test");

    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const awarenessA = new awarenessProtocol.Awareness(docA);
    const awarenessB = new awarenessProtocol.Awareness(docB);

    let clientC: WebSocket | undefined;
    let docC: Y.Doc | undefined;
    let awarenessC: awarenessProtocol.Awareness | undefined;

    try {
      await Promise.all([
        registerClient(clientA, "user-a"),
        registerClient(clientB, "user-b"),
      ]);

      const existingUserUpdate = waitForAwareness(clientB);

      awarenessA.setLocalStateField("user", { name: "User A" });

      const update = awarenessProtocol.encodeAwarenessUpdate(
        awarenessA,
        [awarenessA.clientID],
      );

      clientA.send(JSON.stringify({
        type: "awareness",
        update: Buffer.from(update).toString("base64"),
      }));

      const broadcast = await existingUserUpdate;

      awarenessProtocol.applyAwarenessUpdate(
        awarenessB,
        new Uint8Array(Buffer.from(broadcast.update, "base64")),
        "server",
      );

      clientC = createClient("awareness-late-join-test");

      const lateJoinerUpdate = waitForAwareness(clientC);

      await new Promise<void>((resolve, reject) => {
        clientC!.once("open", resolve);
        clientC!.once("error", reject);
      });

      const initialMessage = await lateJoinerUpdate;

      docC = new Y.Doc();
      awarenessC = new awarenessProtocol.Awareness(docC);

      awarenessProtocol.applyAwarenessUpdate(
        awarenessC,
        new Uint8Array(Buffer.from(initialMessage.update, "base64")),
        "server",
      );

      expect(
        awarenessC.getStates().get(awarenessA.clientID),
      ).toEqual({ user: { name: "User A" } });
    } finally {
      awarenessA.destroy();
      awarenessB.destroy();
      awarenessC?.destroy();

      await Promise.all([
        closeClient(clientA),
        closeClient(clientB),
        ...(clientC ? [closeClient(clientC)] : []),
      ]);
    }
  });   it("should remove user presence when the user disconnects", async () => {
    const clientA = createClient("awareness-disconnect-test");
    const clientB = createClient("awareness-disconnect-test");

    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const awarenessA = new awarenessProtocol.Awareness(docA);
    const awarenessB = new awarenessProtocol.Awareness(docB);

    try {
      await Promise.all([
        registerClient(clientA, "user-a"),
        registerClient(clientB, "user-b"),
      ]);

      const incoming = waitForAwareness(clientB);

      awarenessA.setLocalStateField("user", { name: "User A" });

      const update = awarenessProtocol.encodeAwarenessUpdate(
        awarenessA,
        [awarenessA.clientID],
      );

      clientA.send(JSON.stringify({
        type: "awareness",
        update: Buffer.from(update).toString("base64"),
      }));

      const message = await incoming;

      awarenessProtocol.applyAwarenessUpdate(
        awarenessB,
        new Uint8Array(Buffer.from(message.update, "base64")),
        "server",
      );

      expect(awarenessB.getStates().has(awarenessA.clientID)).toBe(true);

      const removal = waitForAwareness(clientB);

      await closeClient(clientA);

      const removalMessage = await removal;

      awarenessProtocol.applyAwarenessUpdate(
        awarenessB,
        new Uint8Array(Buffer.from(removalMessage.update, "base64")),
        "server",
      );

      expect(awarenessB.getStates().has(awarenessA.clientID)).toBe(false);
    } finally {
      awarenessA.destroy();
      awarenessB.destroy();

      await Promise.all([
        closeClient(clientA),
        closeClient(clientB),
      ]);
    }
  }); });
