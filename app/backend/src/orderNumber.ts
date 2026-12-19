import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';

const ORDER_NUMBER_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ORDER_NUMBER_RANDOM_LENGTH = 6;
const DEFAULT_MAX_ATTEMPTS = 5;

export function generateOrderNumber(timestampMs = Date.now()): string {
  let randomPart = '';
  for (let i = 0; i < ORDER_NUMBER_RANDOM_LENGTH; i += 1) {
    randomPart += ORDER_NUMBER_ALPHABET[randomInt(0, ORDER_NUMBER_ALPHABET.length)];
  }
  return `NC-${timestampMs}-${randomPart}`;
}

export function isOrderNumberUniqueViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.some((field) => String(field).toLowerCase().includes('ordernumber'));
  }
  if (typeof target === 'string') {
    return target.toLowerCase().includes('ordernumber');
  }
  return false;
}

export async function runWithOrderNumberRetry<T>(
  operation: (orderNumber: string) => Promise<T>,
  options?: {
    maxAttempts?: number;
    generator?: () => string;
  }
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const generator = options?.generator ?? generateOrderNumber;

  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error('maxAttempts must be a positive integer.');
  }

  let attempt = 0;
  while (true) {
    attempt += 1;
    const orderNumber = generator();
    try {
      return await operation(orderNumber);
    } catch (error) {
      if (!isOrderNumberUniqueViolation(error) || attempt >= maxAttempts) {
        throw error;
      }
    }
  }
}
