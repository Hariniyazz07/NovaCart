import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import {
  generateOrderNumber,
  isOrderNumberUniqueViolation,
  runWithOrderNumberRetry,
} from '../../src/orderNumber';

describe('orderNumber', () => {
  it('generates cryptographically random order numbers in NC-<ts>-<6 alnum> format', () => {
    const pattern = /^NC-\d{13}-[0-9A-Z]{6}$/;
    const generated = new Set<string>();

    for (let i = 0; i < 1000; i += 1) {
      const value = generateOrderNumber();
      assert.match(value, pattern);
      generated.add(value);
    }

    assert.equal(generated.size, 1000);
  });

  it('uses provided timestamp deterministically for prefix', () => {
    const value = generateOrderNumber(1700000000000);
    assert.match(value, /^NC-1700000000000-[0-9A-Z]{6}$/);
  });

  it('identifies only orderNumber P2002 unique violations', () => {
    const orderNumberStrTarget = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3', meta: { target: 'Order_orderNumber_key' } }
    );
    const orderNumberArrayTarget = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3', meta: { target: ['orderNumber'] } }
    );
    const emailConflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3', meta: { target: 'User_email_key' } }
    );
    const nonUniqueError = new Prisma.PrismaClientKnownRequestError(
      'Conflict',
      { code: 'P2034', clientVersion: '6.19.3' }
    );

    assert.equal(isOrderNumberUniqueViolation(orderNumberStrTarget), true);
    assert.equal(isOrderNumberUniqueViolation(orderNumberArrayTarget), true);
    assert.equal(isOrderNumberUniqueViolation(emailConflict), false);
    assert.equal(isOrderNumberUniqueViolation(nonUniqueError), false);
    assert.equal(isOrderNumberUniqueViolation(new Error('generic')), false);
  });

  it('retries boundedly on orderNumber collisions and stops after maxAttempts', async () => {
    const collision = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3', meta: { target: 'Order_orderNumber_key' } }
    );

    const sequence = ['NC-1-AAA111', 'NC-1-AAA111', 'NC-1-BBB222'];
    let idx = 0;
    const seen: string[] = [];

    const allocated = await runWithOrderNumberRetry(
      async (orderNumber) => {
        seen.push(orderNumber);
        if (seen.length < 3) throw collision;
        return orderNumber;
      },
      { maxAttempts: 4, generator: () => sequence[idx++] }
    );

    assert.equal(allocated, 'NC-1-BBB222');
    assert.deepEqual(seen, sequence);

    let exhaustedAttempts = 0;
    await assert.rejects(
      () =>
        runWithOrderNumberRetry(
          async () => {
            exhaustedAttempts += 1;
            throw collision;
          },
          { maxAttempts: 3, generator: () => 'NC-1-DUP000' }
        ),
      /Unique constraint failed/
    );
    assert.equal(exhaustedAttempts, 3);
  });

  it('does not retry unrelated errors', async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        runWithOrderNumberRetry(
          async () => {
            attempts += 1;
            throw new Error('database unavailable');
          },
          { maxAttempts: 5 }
        ),
      /database unavailable/
    );
    assert.equal(attempts, 1);
  });
});
