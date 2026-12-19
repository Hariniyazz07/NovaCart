import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/prisma';
import {
  EXPIRED_PAYMENT_BATCH_SIZE,
  processExpiredPayments,
} from '../../src/routes/paymentRoutes';

describe('expired payment batch-limit logic', () => {
  it('exposes a bounded default batch size of 50', () => {
    assert.equal(EXPIRED_PAYMENT_BATCH_SIZE, 50);
  });

  it('clamps oversized batch requests to 50 and skips overlapping concurrent runs', async () => {
    const originalFindMany = prisma.payment.findMany.bind(prisma.payment);
    const originalFindUnique = prisma.payment.findUnique.bind(prisma.payment);
    let capturedTake: number | undefined;
    let capturedOrderBy: unknown;
    let releaseQuery: (() => void) | null = null;
    const queryStarted = new Promise<void>((resolve) => {
      releaseQuery = resolve;
    });

    prisma.payment.findMany = (async (args: {
      take?: number;
      orderBy?: unknown;
    }) => {
      capturedTake = args.take;
      capturedOrderBy = args.orderBy;
      await new Promise((resolve) => setTimeout(resolve, 40));
      releaseQuery?.();
      return [];
    }) as unknown as typeof prisma.payment.findMany;

    prisma.payment.findUnique = (async () => null) as unknown as typeof prisma.payment.findUnique;

    try {
      const firstPromise = processExpiredPayments(500);
      const concurrentResult = await processExpiredPayments(10);
      await queryStarted;
      const firstResult = await firstPromise;

      assert.equal(concurrentResult.skipped, true);
      assert.equal(concurrentResult.selected, 0);
      assert.equal(firstResult.skipped, false);
      assert.equal(firstResult.selected, 0);
      assert.equal(capturedTake, 50);
      assert.deepEqual(capturedOrderBy, [{ expiresAt: 'asc' }, { id: 'asc' }]);
    } finally {
      prisma.payment.findMany = originalFindMany;
      prisma.payment.findUnique = originalFindUnique;
    }
  });

  it('falls back to 50 when an invalid non-positive batch size is passed', async () => {
    const originalFindMany = prisma.payment.findMany.bind(prisma.payment);
    let capturedTake: number | undefined;

    prisma.payment.findMany = (async (args: { take?: number }) => {
      capturedTake = args.take;
      return [];
    }) as unknown as typeof prisma.payment.findMany;

    try {
      const result = await processExpiredPayments(0);
      assert.equal(result.skipped, false);
      assert.equal(capturedTake, 50);
    } finally {
      prisma.payment.findMany = originalFindMany;
    }
  });

  it('counts failed records without aborting subsequent records in the batch', async () => {
    const originalFindMany = prisma.payment.findMany.bind(prisma.payment);
    const originalFindUnique = prisma.payment.findUnique.bind(prisma.payment);
    const originalConsoleError = console.error;
    const seenIds: number[] = [];

    console.error = () => {};
    prisma.payment.findMany = (async () => [
      { id: 101 },
      { id: 102 },
    ]) as unknown as typeof prisma.payment.findMany;

    prisma.payment.findUnique = (async (args: { where: { id: number } }) => {
      seenIds.push(args.where.id);
      if (args.where.id === 101) {
        throw new Error('simulated failure');
      }
      return null;
    }) as unknown as typeof prisma.payment.findUnique;

    try {
      const result = await processExpiredPayments(10);
      assert.equal(result.skipped, false);
      assert.equal(result.selected, 2);
      assert.equal(result.processed, 1);
      assert.equal(result.failed, 1);
      assert.deepEqual(seenIds, [101, 102]);
    } finally {
      console.error = originalConsoleError;
      prisma.payment.findMany = originalFindMany;
      prisma.payment.findUnique = originalFindUnique;
    }
  });
});
