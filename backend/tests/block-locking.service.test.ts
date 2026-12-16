
import { describe, it, expect, beforeEach } from "vitest";
import { BlockLockingService } from "../src/modules/synchronization/block-locking.service.js";

describe("BlockLockingService", () => {
  let service: BlockLockingService;

  beforeEach(() => {
    service = new BlockLockingService();
  });

  it("should allow a user to lock an available block", () => {
    const result = service.lockBlock("block-1", "user-1");

    expect(result.success).toBe(true);
    expect(service.getBlockLock("block-1")?.userId).toBe("user-1");
  });

  it("should allow the same user to request the same lock again", () => {
    const first = service.lockBlock("block-1", "user-1");
    const second = service.lockBlock("block-1", "user-1");

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(service.getAllLocks()).toHaveLength(1);
  });

  it("should reject another user trying to lock an occupied block", () => {
    service.lockBlock("block-1", "user-1");

    const result = service.lockBlock("block-1", "user-2");

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.currentLock?.userId).toBe("user-1");
    }
  });

  it("should allow only the lock owner to unlock a block", () => {
    service.lockBlock("block-1", "user-1");

    expect(service.unlockBlock("block-1", "user-2")).toBe(false);
    expect(service.unlockBlock("block-1", "user-1")).toBe(true);
    expect(service.getBlockLock("block-1")).toBeUndefined();
  });

  it("should release all locks belonging to a disconnected user", () => {
    service.lockBlock("block-1", "user-1");
    service.lockBlock("block-2", "user-1");
    service.lockBlock("block-3", "user-2");

    const released = service.releaseUserLocks("user-1");

    expect(released).toHaveLength(2);
    expect(service.getBlockLock("block-1")).toBeUndefined();
    expect(service.getBlockLock("block-2")).toBeUndefined();
    expect(service.getBlockLock("block-3")?.userId).toBe("user-2");
  });
});
