import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import {
  isTransactionConflict,
  restoreOrderInventory,
  runWithConflictRetry,
} from '../../src/inventory';

describe('inventory helpers', () => {
  it('detects only Prisma P2034 transaction conflicts', () => {
    const conflict = new Prisma.PrismaClientKnownRequestError('Write conflict', {
      code: 'P2034',
      clientVersion: '6.19.3',
    });
    const other = new Prisma.PrismaClientKnownRequestError('Other error', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });

    assert.equal(isTransactionConflict(conflict), true);
    assert.equal(isTransactionConflict(other), false);
    assert.equal(isTransactionConflict(new Error('nope')), false);
  });

  it('retries P2034 conflicts up to maxAttempts and succeeds on recovery', async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError('Write conflict', {
      code: 'P2034',
      clientVersion: '6.19.3',
    });

    let attempts = 0;
    const result = await runWithConflictRetry(async () => {
      attempts += 1;
      if (attempts < 3) throw conflict;
      return 'ok';
    }, 3);

    assert.equal(result, 'ok');
    assert.equal(attempts, 3);
  });

  it('stops retrying when maxAttempts is exhausted or error is not P2034', async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError('Write conflict', {
      code: 'P2034',
      clientVersion: '6.19.3',
    });

    let conflictAttempts = 0;
    await assert.rejects(
      () =>
        runWithConflictRetry(async () => {
          conflictAttempts += 1;
          throw conflict;
        }, 2),
      /Write conflict/
    );
    assert.equal(conflictAttempts, 2);

    let otherAttempts = 0;
    await assert.rejects(
      () =>
        runWithConflictRetry(async () => {
          otherAttempts += 1;
          throw new Error('non-retryable');
        }, 3),
      /non-retryable/
    );
    assert.equal(otherAttempts, 1);
  });

  it('restores stock deterministically and only once when stockDeducted flips', async () => {
    let stockDeducted = true;
    const updatedProducts: Array<{ id: number; increment: number }> = [];
    let orderByUsed: unknown = null;

    const fakeTx = {
      order: {
        updateMany: async ({ where }: { where: { stockDeducted: boolean } }) => {
          if (stockDeducted && where.stockDeducted) {
            stockDeducted = false;
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
      orderItem: {
        findMany: async ({ orderBy }: { orderBy: unknown }) => {
          orderByUsed = orderBy;
          return [
            { productId: 10, quantity: 2 },
            { productId: 25, quantity: 1 },
          ];
        },
      },
      product: {
        update: async ({
          where,
          data,
        }: {
          where: { id: number };
          data: { stock: { increment: number } };
        }) => {
          updatedProducts.push({ id: where.id, increment: data.stock.increment });
          return {};
        },
      },
    } as unknown as Prisma.TransactionClient;

    assert.equal(await restoreOrderInventory(fakeTx, 42), true);
    assert.deepEqual(orderByUsed, { productId: 'asc' });
    assert.deepEqual(updatedProducts, [
      { id: 10, increment: 2 },
      { id: 25, increment: 1 },
    ]);

    // Second invocation must be a no-op.
    assert.equal(await restoreOrderInventory(fakeTx, 42), false);
    assert.equal(updatedProducts.length, 2);
  });
});
