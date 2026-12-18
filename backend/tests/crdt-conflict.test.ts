
import { describe, it, expect } from "vitest";
import * as Y from "yjs";

describe("Yjs CRDT Conflict Resolution", () => {
  it("should merge concurrent text insertion and deletion", () => {
    const client1 = new Y.Doc();
    const client2 = new Y.Doc();

    try {
      const initialDoc = new Y.Doc();
      initialDoc.getText("content").insert(0, "ABCDE");

      const initialUpdate = Y.encodeStateAsUpdate(initialDoc);

      Y.applyUpdate(client1, initialUpdate);
      Y.applyUpdate(client2, initialUpdate);

      const text1 = client1.getText("content");
      const text2 = client2.getText("content");

      // Both clients edit independently.
      text1.delete(1, 1);
      text2.insert(2, "X");

      // Exchange concurrent updates.
      const update1 = Y.encodeStateAsUpdate(client1);
      const update2 = Y.encodeStateAsUpdate(client2);

      Y.applyUpdate(client1, update2);
      Y.applyUpdate(client2, update1);

      expect(text1.toString()).toBe(text2.toString());
      expect(text1.toString()).toContain("X");
      expect(text1.toString()).not.toContain("B");
    } finally {
      client1.destroy();
      client2.destroy();
    }
  });

  it("should converge when clients insert at the same position", () => {
    const client1 = new Y.Doc();
    const client2 = new Y.Doc();

    try {
      const text1 = client1.getText("content");
      const text2 = client2.getText("content");

      // Concurrent insertions at the same position.
      text1.insert(0, "USER1-");
      text2.insert(0, "USER2-");

      const update1 = Y.encodeStateAsUpdate(client1);
      const update2 = Y.encodeStateAsUpdate(client2);

      Y.applyUpdate(client1, update2);
      Y.applyUpdate(client2, update1);

      expect(text1.toString()).toBe(text2.toString());
      expect(text1.toString()).toContain("USER1-");
      expect(text1.toString()).toContain("USER2-");
    } finally {
      client1.destroy();
      client2.destroy();
    }
  });

  it("should resolve concurrent updates to the same map property consistently", () => {
    const client1 = new Y.Doc();
    const client2 = new Y.Doc();

    try {
      const map1 = client1.getMap("metadata");
      const map2 = client2.getMap("metadata");

      map1.set("title", "Title from User 1");
      map2.set("title", "Title from User 2");

      const update1 = Y.encodeStateAsUpdate(client1);
      const update2 = Y.encodeStateAsUpdate(client2);

      Y.applyUpdate(client1, update2);
      Y.applyUpdate(client2, update1);

      expect(map1.get("title")).toBe(map2.get("title"));

      expect([
        "Title from User 1",
        "Title from User 2",
      ]).toContain(map1.get("title"));
    } finally {
      client1.destroy();
      client2.destroy();
    }
  });
      it("should resolve concurrent edits across 10 clients", () => {
    const TOTAL_CLIENTS = 10;
    const initialDoc = new Y.Doc();

    initialDoc.getText("content").insert(0, "BASE");

    const initialUpdate = Y.encodeStateAsUpdate(initialDoc);
    const initialStateVector = Y.encodeStateVector(initialDoc);

    const clients = Array.from(
      { length: TOTAL_CLIENTS },
      () => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, initialUpdate);
        return doc;
      }
    );

    try {
      // All ten clients independently insert at the same position.
      clients.forEach((doc, index) => {
        doc.getText("content").insert(2, `[User${index + 1}]`);
      });

      // Collect only the updates created by individual clients.
      const updates = clients.map((doc) =>
        Y.encodeStateAsUpdate(doc, initialStateVector)
      );

      // Deliver updates in different orders to each client.
      clients.forEach((doc, clientIndex) => {
        const orderedUpdates = [
          ...updates.slice(clientIndex),
          ...updates.slice(0, clientIndex),
        ];

        orderedUpdates.forEach((update) => {
          Y.applyUpdate(doc, update);
        });
      });

      const finalDocuments = clients.map((doc) =>
        doc.getText("content").toString()
      );

      const firstDocument = finalDocuments[0];

      // Every client must reach the same final document.
      expect(
        finalDocuments.every((content) => content === firstDocument)
      ).toBe(true);

      // All ten concurrent insertions must be preserved.
      for (let index = 1; index <= TOTAL_CLIENTS; index++) {
        expect(firstDocument).toContain(`[User${index}]`);
      }

      // Original document content must also remain.
      expect(firstDocument.startsWith("BA")).toBe(true);
      expect(firstDocument.endsWith("SE")).toBe(true);

      // Reapplying updates must not duplicate content.
      updates.forEach((update) => {
        Y.applyUpdate(clients[0], update);
      });

      expect(clients[0].getText("content").toString()).toBe(
        firstDocument
      );
    } finally {
      clients.forEach((doc) => doc.destroy());
      initialDoc.destroy();
    }
  });
});
