import { Prisma } from '@prisma/client';

export function isTransactionConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034'
  );
}

export async function runWithConflictRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let attempt = 0;

  while (true) {
    attempt += 1;
    try {
      return await operation();
    } catch (error) {
      if (!isTransactionConflict(error) || attempt >= maxAttempts) {
        throw error;
      }
      const backoffMs = 40 * 2 ** (attempt - 1) + Math.floor(Math.random() * 25);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
}

export async function restoreOrderInventory(
  tx: Prisma.TransactionClient,
  orderId: number
): Promise<boolean> {
  const changed = await tx.order.updateMany({
    where: { id: orderId, stockDeducted: true },
    data: { stockDeducted: false },
  });
  if (changed.count !== 1) return false;

  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: { productId: true, quantity: true },
    orderBy: { productId: 'asc' },
  });

  for (const item of items) {
    await tx.product.update({
      where: { id: item.productId },
      data: { stock: { increment: item.quantity } },
    });
  }

  return true;
}
