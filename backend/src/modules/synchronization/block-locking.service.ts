
export interface BlockLock {
  blockId: string;
  userId: string;
  lockedAt: number;
}

export type LockResult =
  | { success: true; lock: BlockLock }
  | {
      success: false;
      message: string;
      currentLock?: BlockLock;
    };

export class BlockLockingService {
  private readonly locks = new Map<string, BlockLock>();

  lockBlock(blockId: string, userId: string): LockResult {
    const existingLock = this.locks.get(blockId);

    if (existingLock) {
      if (existingLock.userId === userId) {
        return {
          success: true,
          lock: existingLock,
        };
      }

      return {
        success: false,
        message: "Block is already locked by another user.",
        currentLock: existingLock,
      };
    }

    const lock: BlockLock = {
      blockId,
      userId,
      lockedAt: Date.now(),
    };

    this.locks.set(blockId, lock);

    return {
      success: true,
      lock,
    };
  }

  unlockBlock(blockId: string, userId: string): boolean {
    const existingLock = this.locks.get(blockId);

    if (!existingLock || existingLock.userId !== userId) {
      return false;
    }

    this.locks.delete(blockId);

    return true;
  }

  releaseUserLocks(userId: string): string[] {
    const releasedBlocks: string[] = [];

    for (const [blockId, lock] of this.locks.entries()) {
      if (lock.userId === userId) {
        this.locks.delete(blockId);
        releasedBlocks.push(blockId);
      }
    }

    return releasedBlocks;
  }

  getBlockLock(blockId: string): BlockLock | undefined {
    return this.locks.get(blockId);
  }

  getAllLocks(): BlockLock[] {
    return Array.from(this.locks.values());
  }
}
