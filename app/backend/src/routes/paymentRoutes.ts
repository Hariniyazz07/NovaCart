import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { Prisma, type PaymentStatus } from '@prisma/client';
import Razorpay from 'razorpay';
import { prisma } from '../prisma';
import { protect, type AuthRequest } from '../middleware/authMiddleware';
import {
  paymentOrderLimiter,
  paymentStatusLimiter,
  paymentVerifyLimiter,
  paymentWebhookLimiter,
} from '../middleware/rateLimiters';
import { getPaymentCreationDiagnostics } from '../paymentErrorDiagnostics';
import { getSafeErrorDiagnostics } from '../safeErrorDiagnostics';
import { validateRazorpayConfig } from '../envValidation';
import {
  isTransactionConflict,
  restoreOrderInventory,
  runWithConflictRetry,
} from '../inventory';
import {
  isOrderNumberUniqueViolation,
  runWithOrderNumberRetry,
} from '../orderNumber';

const router = Router();
const PAYMENT_EXPIRY_MINUTES = 30;
export const EXPIRED_PAYMENT_BATCH_SIZE = 50;
let expiryCheckRunning = false;

export interface ExpiredPaymentBatchResult {
  skipped: boolean;
  selected: number;
  processed: number;
  failed: number;
}

function isValidCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string,
  keySecret: string
): boolean {
  const expectedSignature = createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  const signatureBuffer = Buffer.from(signature, 'utf8');

  if (expectedBuffer.length !== signatureBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, signatureBuffer);
}

const orderInclude = {
  items: {
    include: {
      product: true,
    },
  },
};

function getValidatedRazorpayConfig() {
  const config = validateRazorpayConfig();
  if (!config.valid) {
    throw new Error('RAZORPAY_TEST_MODE_REQUIRED');
  }
  if (!config.configured || !config.keyId || !config.keySecret) {
    throw new Error('RAZORPAY_CONFIGURATION_MISSING');
  }
  return {
    keyId: config.keyId,
    keySecret: config.keySecret,
    webhookSecret: config.webhookSecret,
  };
}

function getRazorpay(): Razorpay {
  const { keyId, keySecret } = getValidatedRazorpayConfig();
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

function readDeliveryDetails(body: unknown) {
  if (!body || typeof body !== 'object') return null;
  const input = body as Record<string, unknown>;
  const details = {
    name: typeof input.name === 'string' ? input.name.trim() : '',
    email: typeof input.email === 'string' ? input.email.trim().toLowerCase() : '',
    phone: typeof input.phone === 'string' ? input.phone.trim() : '',
    address: typeof input.address === 'string' ? input.address.trim() : '',
    city: typeof input.city === 'string' ? input.city.trim() : '',
    state: typeof input.state === 'string' ? input.state.trim() : '',
    pincode: typeof input.pincode === 'string' ? input.pincode.trim() : '',
  };

  if (Object.values(details).some((value) => !value)) return null;
  if (
    details.name.length > 100 ||
    details.email.length > 191 ||
    details.address.length > 500 ||
    details.city.length > 100 ||
    details.state.length > 100
  ) {
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) return null;
  if (!/^(?:\+91)?[6-9]\d{9}$/.test(details.phone.replace(/[\s-]/g, ''))) {
    return null;
  }
  if (!/^\d{6}$/.test(details.pincode)) return null;
  return details;
}

async function recordCapturedPayment(
  razorpayOrderId: string,
  paymentId: string
) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { razorpayOrderId },
      include: { order: true },
    });
    if (!payment) throw new Error('LOCAL_PAYMENT_NOT_FOUND');
    if (payment.status === 'CAPTURED') {
      if (payment.razorpayPaymentId !== paymentId) {
        throw new Error('PAYMENT_ALREADY_CAPTURED');
      }
      return tx.order.findUnique({
        where: { id: payment.orderId },
        include: { ...orderInclude, payment: true },
      });
    }

    if (payment.order.status === 'CANCELLED') {
      await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: { in: ['PENDING', 'AUTHORIZED', 'FAILED', 'EXPIRED'] },
        },
        data: {
          status: 'CAPTURED',
          razorpayPaymentId: paymentId,
          failureCode: null,
          failureDescription: null,
          paidAt: new Date(),
        },
      });
      console.warn(
        'LATE_CAPTURE_ON_CANCELLED_ORDER:',
        JSON.stringify({
          orderNumber: payment.order.orderNumber,
          razorpayOrderId,
          razorpayPaymentId: paymentId,
          orderStatus: payment.order.status,
          stockDeducted: payment.order.stockDeducted,
          actionRequired: 'MANUAL_REFUND_REVIEW_IN_RAZORPAY_DASHBOARD',
        })
      );
      return tx.order.findUnique({
        where: { id: payment.orderId },
        include: { ...orderInclude, payment: true },
      });
    }

    const paymentUpdated = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: { in: ['PENDING', 'AUTHORIZED', 'FAILED'] },
      },
      data: {
        status: 'CAPTURED',
        razorpayPaymentId: paymentId,
        failureCode: null,
        failureDescription: null,
        paidAt: new Date(),
      },
    });
    if (paymentUpdated.count !== 1) throw new Error('PAYMENT_STATE_CHANGED');

    if (payment.order.status === 'PENDING') {
      const orderUpdated = await tx.order.updateMany({
        where: { id: payment.orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });
      if (orderUpdated.count !== 1) throw new Error('ORDER_STATE_CHANGED');

      const cart = await tx.cart.findUnique({
        where: { userId: payment.order.userId },
        select: { id: true },
      });
      if (cart) {
        const items = await tx.orderItem.findMany({
          where: { orderId: payment.orderId },
          select: { productId: true, quantity: true },
        });
        for (const item of items) {
          const cartItem = await tx.cartItem.findUnique({
            where: {
              cartId_productId: {
                cartId: cart.id,
                productId: item.productId,
              },
            },
            select: { id: true, quantity: true },
          });
          if (!cartItem) continue;
          if (cartItem.quantity <= item.quantity) {
            await tx.cartItem.delete({ where: { id: cartItem.id } });
          } else {
            await tx.cartItem.updateMany({
              where: { id: cartItem.id, quantity: cartItem.quantity },
              data: { quantity: { decrement: item.quantity } },
            });
          }
        }
      }
    } else if (payment.order.status !== 'CONFIRMED') {
      throw new Error('ORDER_STATE_CHANGED');
    }

    return tx.order.findUnique({
      where: { id: payment.orderId },
      include: { ...orderInclude, payment: true },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

async function markPaymentState(
  razorpayOrderId: string,
  status: Extract<PaymentStatus, 'AUTHORIZED' | 'FAILED'>,
  failureCode?: string | null,
  failureDescription?: string | null
): Promise<number> {
  const result = await prisma.payment.updateMany({
    where: {
      razorpayOrderId,
      status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
    },
    data: {
      status,
      failureCode: failureCode?.slice(0, 191) ?? null,
      failureDescription: failureDescription?.slice(0, 2000) ?? null,
    },
  });
  return result.count;
}

async function syncCapturedPayment(
  razorpayOrderId: string,
  expectedAmount: Prisma.Decimal,
  currency: string
) {
  const remotePayments = await getRazorpay().orders.fetchPayments(razorpayOrderId);
  const captured = remotePayments.items.find((item) => item.status === 'captured');
  if (captured) {
    if (
      captured.amount !== Math.round(Number(expectedAmount) * 100) ||
      captured.currency !== currency
    ) {
      throw new Error('REMOTE_PAYMENT_AMOUNT_MISMATCH');
    }
    await recordCapturedPayment(razorpayOrderId, captured.id);
    return true;
  }
  if (remotePayments.items.some((item) => item.status === 'authorized')) {
    await markPaymentState(razorpayOrderId, 'AUTHORIZED');
  }
  return false;
}

async function expirePaymentIfUnpaid(paymentId: number) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { order: { include: { items: true } } },
  });
  if (!payment) return;
  if (!payment.razorpayOrderId) {
    await prisma.$transaction(async (tx) => {
      const changed = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: { in: ['PENDING', 'FAILED'] },
          expiresAt: { lte: new Date() },
        },
        data: { status: 'EXPIRED' },
      });
      if (changed.count !== 1) return;
      await tx.order.updateMany({
        where: { id: payment.orderId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      await restoreOrderInventory(tx, payment.orderId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    return;
  }

  const client = getRazorpay();
  const remoteOrder = await client.orders.fetch(payment.razorpayOrderId);
  const remotePayments = await client.orders.fetchPayments(payment.razorpayOrderId);
  const captured = remotePayments.items.find((item) => item.status === 'captured');
  if (captured) {
    if (
      captured.amount !== Math.round(Number(payment.amount) * 100) ||
      captured.currency !== payment.currency
    ) {
      throw new Error('REMOTE_PAYMENT_AMOUNT_MISMATCH');
    }
    await recordCapturedPayment(payment.razorpayOrderId, captured.id);
    return;
  }
  if (remoteOrder.status === 'paid') {
    await markPaymentState(payment.razorpayOrderId, 'AUTHORIZED');
    return;
  }
  if (remotePayments.items.some((item) => item.status === 'authorized')) {
    await markPaymentState(payment.razorpayOrderId, 'AUTHORIZED');
  }

  await prisma.$transaction(async (tx) => {
    const changed = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
        expiresAt: { lte: new Date() },
      },
      data: { status: 'EXPIRED' },
    });
    if (changed.count !== 1) return;

    await tx.order.updateMany({
      where: { id: payment.orderId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    await restoreOrderInventory(tx, payment.orderId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

async function expireUserPayments(userId: number) {
  const expired = await prisma.payment.findMany({
    where: {
      status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
      expiresAt: { lte: new Date() },
      order: { userId, status: 'PENDING' },
    },
    orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
    take: EXPIRED_PAYMENT_BATCH_SIZE,
    select: { id: true },
  });
  for (const payment of expired) {
    await expirePaymentIfUnpaid(payment.id);
  }
}

export async function processExpiredPayments(
  batchSize = EXPIRED_PAYMENT_BATCH_SIZE
): Promise<ExpiredPaymentBatchResult> {
  if (expiryCheckRunning) {
    return { skipped: true, selected: 0, processed: 0, failed: 0 };
  }
  const safeBatchSize = Number.isInteger(batchSize) && batchSize > 0
    ? Math.min(batchSize, EXPIRED_PAYMENT_BATCH_SIZE)
    : EXPIRED_PAYMENT_BATCH_SIZE;
  expiryCheckRunning = true;
  let selected = 0;
  let processed = 0;
  let failed = 0;
  try {
    const expired = await prisma.payment.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
        expiresAt: { lte: new Date() },
        order: { status: 'PENDING' },
      },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      take: safeBatchSize,
      select: { id: true },
    });
    selected = expired.length;
    for (const payment of expired) {
      try {
        await expirePaymentIfUnpaid(payment.id);
        processed += 1;
      } catch (error) {
        failed += 1;
        console.error(
          `Expire Razorpay payment ${payment.id} failed:`,
          JSON.stringify(getSafeErrorDiagnostics(error))
        );
      }
    }
    return { skipped: false, selected, processed, failed };
  } finally {
    expiryCheckRunning = false;
  }
}

async function releaseUncreatedPaymentOrder(orderId: number) {
  await prisma.$transaction(async (tx) => {
    await tx.payment.updateMany({
      where: { orderId, status: 'PENDING', razorpayOrderId: null },
      data: { status: 'EXPIRED' },
    });
    await tx.order.updateMany({
      where: { id: orderId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    await restoreOrderInventory(tx, orderId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

router.post('/webhook', paymentWebhookLimiter, async (req: Request, res: Response) => {
  const signature = req.header('x-razorpay-signature');
  const eventId = req.header('x-razorpay-event-id');
  const razorpayConfig = validateRazorpayConfig();
  const webhookSecret = razorpayConfig.webhookSecret;
  if (!razorpayConfig.valid) {
    res.status(503).json({
      status: 'error',
      message: 'Only Razorpay Test Mode credentials are permitted.',
    });
    return;
  }
  if (
    !Buffer.isBuffer(req.body) ||
    !signature ||
    !eventId ||
    eventId.length > 191 ||
    !webhookSecret
  ) {
    res.status(400).json({ status: 'error', message: 'Invalid webhook request.' });
    return;
  }

  const rawBody = req.body.toString('utf8');
  if (!Razorpay.validateWebhookSignature(rawBody, signature, webhookSecret)) {
    res.status(401).json({ status: 'error', message: 'Invalid webhook signature.' });
    return;
  }

  let event: {
    event?: unknown;
    payload?: {
      payment?: { entity?: Record<string, unknown> };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    res.status(400).json({ status: 'error', message: 'Invalid webhook payload.' });
    return;
  }

  const eventType = typeof event.event === 'string' ? event.event : 'unknown';
  const paymentEntity = event.payload?.payment?.entity;
  const razorpayOrderId =
    paymentEntity && typeof paymentEntity.order_id === 'string'
      ? paymentEntity.order_id
      : null;
  try {
    const existingEvent = await prisma.razorpayWebhookEvent.findUnique({
      where: { eventId },
      select: { eventId: true },
    });
    if (existingEvent) {
      res.json({ status: 'success', message: 'Duplicate event ignored.' });
      return;
    }
  } catch (error) {
    console.error(
      'Check Razorpay webhook event error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({ status: 'error', message: 'Unable to process webhook.' });
    return;
  }

  try {
    if (eventType === 'payment.captured') {
      if (
        !razorpayOrderId ||
        !paymentEntity ||
        typeof paymentEntity.id !== 'string' ||
        typeof paymentEntity.amount !== 'number' ||
        typeof paymentEntity.currency !== 'string'
      ) {
        throw new Error('INVALID_PAYMENT_CAPTURE_WEBHOOK');
      }
      const localPayment = await prisma.payment.findUnique({
        where: { razorpayOrderId },
      });
      if (!localPayment) {
        console.warn(
          'Razorpay payment.captured arrived before local payment record was found:',
          JSON.stringify({ eventType, hasLocalPayment: false })
        );
        res.status(503).json({
          status: 'error',
          message: 'Payment record is not yet available for reconciliation. Please retry.',
        });
        return;
      }
      if (
        paymentEntity.amount !== Math.round(Number(localPayment.amount) * 100) ||
        paymentEntity.currency !== localPayment.currency
      ) {
        throw new Error('WEBHOOK_PAYMENT_AMOUNT_MISMATCH');
      }
      await recordCapturedPayment(razorpayOrderId, paymentEntity.id);
    } else if (eventType === 'payment.failed') {
      if (!razorpayOrderId || !paymentEntity) {
        throw new Error('INVALID_PAYMENT_FAILED_WEBHOOK');
      }
      const localPayment = await prisma.payment.findUnique({
        where: { razorpayOrderId },
        select: { id: true, status: true },
      });
      if (!localPayment) {
        console.warn(
          'Razorpay payment.failed arrived before local payment record was found:',
          JSON.stringify({ eventType, hasLocalPayment: false })
        );
        res.status(503).json({
          status: 'error',
          message: 'Payment record is not yet available for reconciliation. Please retry.',
        });
        return;
      }
      const updatedCount = await markPaymentState(
        razorpayOrderId,
        'FAILED',
        typeof paymentEntity.error_code === 'string' ? paymentEntity.error_code : null,
        typeof paymentEntity.error_description === 'string'
          ? paymentEntity.error_description
          : null
      );
      if (updatedCount === 0) {
        console.info(
          'Ignored Razorpay payment.failed webhook for non-transitionable payment state:',
          JSON.stringify({ eventType, currentStatus: localPayment.status })
        );
      }
    } else if (eventType === 'payment.authorized') {
      if (!razorpayOrderId) {
        throw new Error('INVALID_PAYMENT_AUTHORIZED_WEBHOOK');
      }
      const localPayment = await prisma.payment.findUnique({
        where: { razorpayOrderId },
        select: { id: true, status: true },
      });
      if (!localPayment) {
        console.warn(
          'Razorpay payment.authorized arrived before local payment record was found:',
          JSON.stringify({ eventType, hasLocalPayment: false })
        );
        res.status(503).json({
          status: 'error',
          message: 'Payment record is not yet available for reconciliation. Please retry.',
        });
        return;
      }
      const updatedCount = await markPaymentState(razorpayOrderId, 'AUTHORIZED');
      if (updatedCount === 0) {
        console.info(
          'Ignored Razorpay payment.authorized webhook for non-transitionable payment state:',
          JSON.stringify({ eventType, currentStatus: localPayment.status })
        );
      }
    }
  } catch (error) {
    console.error(
      'Process Razorpay webhook error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({ status: 'error', message: 'Unable to process webhook.' });
    return;
  }

  try {
    await prisma.razorpayWebhookEvent.create({
      data: { eventId, eventType },
    });
    res.json({ status: 'success', message: 'Webhook processed.' });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      try {
        const eventWasRecorded = await prisma.razorpayWebhookEvent.findUnique({
          where: { eventId },
          select: { eventId: true },
        });
        if (eventWasRecorded) {
          res.json({ status: 'success', message: 'Duplicate event ignored.' });
          return;
        }
      } catch (lookupError) {
        console.error(
          'Confirm Razorpay webhook event error:',
          JSON.stringify(getSafeErrorDiagnostics(lookupError))
        );
      }
    }
    console.error(
      'Record Razorpay webhook event error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({ status: 'error', message: 'Unable to record webhook event.' });
  }
});

router.use(protect);

router.post('/order', paymentOrderLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const details = readDeliveryDetails(req.body);
    if (!details) {
      res.status(400).json({
        status: 'error',
        message: 'Provide valid delivery details, phone number and PIN code.',
      });
      return;
    }

    const razorpayConfig = getValidatedRazorpayConfig();
    const client = new Razorpay({
      key_id: razorpayConfig.keyId,
      key_secret: razorpayConfig.keySecret,
    });
    await expireUserPayments(userId);

    const activePayment = await prisma.payment.findFirst({
      where: {
        status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
        expiresAt: { gt: new Date() },
        order: { userId, status: 'PENDING' },
      },
      include: { order: { include: { items: true } } },
      orderBy: { createdAt: 'desc' },
    });
    if (activePayment && !activePayment.razorpayOrderId) {
      res.status(409).json({
        status: 'error',
        message: 'A checkout is already being prepared. Please retry in a moment.',
      });
      return;
    }
    if (activePayment?.razorpayOrderId) {
      if (activePayment.status === 'AUTHORIZED') {
        res.status(409).json({
          status: 'error',
          message: 'Your payment is awaiting capture confirmation. Check your order status before retrying.',
        });
        return;
      }
      const deliveryUpdated = await prisma.order.updateMany({
        where: { id: activePayment.orderId, status: 'PENDING' },
        data: {
          customerName: details.name,
          email: details.email,
          phone: details.phone,
          address: details.address,
          city: details.city,
          state: details.state,
          pincode: details.pincode,
        },
      });
      if (deliveryUpdated.count !== 1) {
        res.status(409).json({
          status: 'error',
          message: 'This order is no longer available for payment. Refresh your orders.',
        });
        return;
      }
      if (activePayment.status === 'FAILED') {
        const reset = await prisma.payment.updateMany({
          where: { id: activePayment.id, status: 'FAILED' },
          data: { status: 'PENDING', failureCode: null, failureDescription: null },
        });
        if (reset.count !== 1) {
          res.status(409).json({
            status: 'error',
            message: 'Payment status changed while preparing checkout. Refresh your order status.',
          });
          return;
        }
      }
      res.json({
        status: 'success',
        data: {
          keyId: razorpayConfig.keyId,
          razorpayOrderId: activePayment.razorpayOrderId,
          orderNumber: activePayment.order.orderNumber,
          amount: Math.round(Number(activePayment.amount) * 100),
          currency: activePayment.currency,
          expiresAt: activePayment.expiresAt,
          subtotal: Number(activePayment.order.subtotal),
          deliveryFee: Number(activePayment.order.deliveryFee),
          total: Number(activePayment.order.total),
          items: activePayment.order.items.map((item) => ({
            name: item.productName,
            quantity: item.quantity,
            price: Number(item.price),
          })),
        },
      });
      return;
    }

    const created = await runWithOrderNumberRetry((orderNumber) =>
      runWithConflictRetry(() => prisma.$transaction(async (tx) => {
        const lockedCart = await tx.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM Cart WHERE userId = ${userId} FOR UPDATE
        `;
        if (lockedCart.length === 0) throw new Error('CART_EMPTY');

        const concurrentPayment = await tx.payment.findFirst({
          where: {
            status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
            expiresAt: { gt: new Date() },
            order: { userId, status: 'PENDING' },
          },
          select: { id: true },
        });
        if (concurrentPayment) throw new Error('ACTIVE_PAYMENT_EXISTS');

        const cart = await tx.cart.findUnique({
          where: { userId },
          include: { items: { include: { product: true } } },
        });
        if (!cart?.items.length) throw new Error('CART_EMPTY');

        // Sort deterministically by productId so concurrent multi-item checkouts acquire locks in the same order.
        const orderedItems = [...cart.items].sort((a, b) => a.productId - b.productId);

        let subtotal = 0;
        for (const item of orderedItems) {
          if (item.quantity > item.product.stock) {
            throw new Error(`INSUFFICIENT_STOCK:${item.product.name}`);
          }
          subtotal += Number(item.product.price) * item.quantity;
        }
        subtotal = Number(subtotal.toFixed(2));
        const deliveryFee = subtotal >= 4999 ? 0 : 99;
        const total = Number((subtotal + deliveryFee).toFixed(2));
        const amount = Math.round(total * 100);
        if (!Number.isSafeInteger(amount) || amount <= 0) {
          throw new Error('INVALID_ORDER_AMOUNT');
        }

        for (const item of orderedItems) {
          const changed = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (changed.count !== 1) {
            throw new Error(`INSUFFICIENT_STOCK:${item.product.name}`);
          }
        }

        const expiresAt = new Date(Date.now() + PAYMENT_EXPIRY_MINUTES * 60_000);
        const order = await tx.order.create({
          data: {
            orderNumber,
            userId,
            subtotal,
            deliveryFee,
            total,
            status: 'PENDING',
            stockDeducted: true,
            customerName: details.name,
            email: details.email,
            phone: details.phone,
            address: details.address,
            city: details.city,
            state: details.state,
            pincode: details.pincode,
            items: {
              create: orderedItems.map((item) => ({
                productId: item.productId,
                productName: item.product.name,
                quantity: item.quantity,
                price: item.product.price,
              })),
            },
          },
          include: { items: true },
        });
        const payment = await tx.payment.create({
          data: { orderId: order.id, amount: total, expiresAt },
        });
        return { order, payment, amount };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }))
    );

    let remoteOrder;
    try {
      remoteOrder = await client.orders.create({
        amount: created.amount,
        currency: 'INR',
        receipt: created.order.orderNumber,
        notes: {
          orderNumber: created.order.orderNumber,
          userId: String(userId),
        },
      });
    } catch (error) {
      console.error(
        'Create Razorpay order error:',
        JSON.stringify(getPaymentCreationDiagnostics(error))
      );
      await releaseUncreatedPaymentOrder(created.order.id);
      res.status(502).json({
        status: 'error',
        message: 'Unable to start payment. Your inventory reservation was released.',
      });
      return;
    }

    const payment = await prisma.payment.update({
      where: { id: created.payment.id },
      data: { razorpayOrderId: remoteOrder.id },
    });
    res.status(201).json({
      status: 'success',
      data: {
        keyId: razorpayConfig.keyId,
        razorpayOrderId: payment.razorpayOrderId,
        orderNumber: created.order.orderNumber,
        amount: created.amount,
        currency: payment.currency,
        expiresAt: payment.expiresAt,
        subtotal: Number(created.order.subtotal),
        deliveryFee: Number(created.order.deliveryFee),
        total: Number(created.order.total),
        items: created.order.items.map((item) => ({
          name: item.productName,
          quantity: item.quantity,
          price: Number(item.price),
        })),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CART_EMPTY') {
      res.status(400).json({ status: 'error', message: 'Your cart is empty.' });
      return;
    }
    if (error instanceof Error && error.message === 'ACTIVE_PAYMENT_EXISTS') {
      res.status(409).json({
        status: 'error',
        message: 'A checkout was created concurrently. Refresh and retry using the existing order.',
      });
      return;
    }
    if (error instanceof Error && error.message.startsWith('INSUFFICIENT_STOCK:')) {
      res.status(409).json({
        status: 'error',
        message: `Insufficient stock for ${error.message.split(':')[1]}. Please update your cart.`,
      });
      return;
    }
    if (isOrderNumberUniqueViolation(error)) {
      res.status(409).json({
        status: 'error',
        message: 'Could not allocate a unique order number. Please retry checkout.',
      });
      return;
    }
    if (isTransactionConflict(error)) {
      res.status(409).json({
        status: 'error',
        message: 'Inventory was updated concurrently. Please retry checkout.',
      });
      return;
    }
    if (error instanceof Error && error.message === 'RAZORPAY_TEST_MODE_REQUIRED') {
      res.status(503).json({
        status: 'error',
        message: 'Only Razorpay Test Mode credentials are permitted.',
      });
      return;
    }
    if (error instanceof Error && error.message === 'RAZORPAY_CONFIGURATION_MISSING') {
      res.status(503).json({
        status: 'error',
        message: 'Razorpay test credentials are not configured on the server.',
      });
      return;
    }
    console.error(
      'Create payment order error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({ status: 'error', message: 'Unable to start payment.' });
  }
});

router.post('/verify', paymentVerifyLimiter, async (req: AuthRequest, res) => {
  const razorpayOrderId = req.body?.razorpay_order_id;
  const razorpayPaymentId = req.body?.razorpay_payment_id;
  const signature = req.body?.razorpay_signature;
  if (
    typeof razorpayOrderId !== 'string' ||
    typeof razorpayPaymentId !== 'string' ||
    typeof signature !== 'string'
  ) {
    res.status(400).json({ status: 'error', message: 'Invalid payment verification data.' });
    return;
  }

  try {
    const localPayment = await prisma.payment.findUnique({
      where: { razorpayOrderId },
      include: { order: true },
    });
    if (!localPayment || localPayment.order.userId !== req.userId) {
      res.status(404).json({ status: 'error', message: 'Payment order not found.' });
      return;
    }

    const { keyId, keySecret } = getValidatedRazorpayConfig();
    const validSignature = isValidCheckoutSignature(
      razorpayOrderId,
      razorpayPaymentId,
      signature,
      keySecret
    );
    if (!validSignature) {
      res.status(400).json({ status: 'error', message: 'Invalid payment signature.' });
      return;
    }

    const client = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    const providerPayment = await client.payments.fetch(razorpayPaymentId);
    if (
      providerPayment.order_id !== razorpayOrderId ||
      providerPayment.amount !== Math.round(Number(localPayment.amount) * 100) ||
      providerPayment.currency !== localPayment.currency
    ) {
      res.status(400).json({ status: 'error', message: 'Payment amount or order mismatch.' });
      return;
    }
    if (providerPayment.status !== 'captured') {
      if (providerPayment.status === 'failed') {
        await markPaymentState(
          razorpayOrderId,
          'FAILED',
          providerPayment.error_code,
          providerPayment.error_description
        );
        res.status(409).json({ status: 'error', message: 'Payment failed. You can retry checkout.' });
      } else {
        await markPaymentState(razorpayOrderId, 'AUTHORIZED');
        res.status(202).json({
          status: 'pending',
          message: 'Payment is authorized and awaiting capture confirmation.',
        });
      }
      return;
    }

    const order = await recordCapturedPayment(razorpayOrderId, razorpayPaymentId);
    res.json({
      status: 'success',
      message: 'Payment verified and order confirmed.',
      data: order,
    });
  } catch (error) {
    if (isTransactionConflict(error)) {
      res.status(409).json({
        status: 'error',
        message: 'Payment state was updated concurrently. Please refresh and try again.',
      });
      return;
    }
    if (error instanceof Error && error.message === 'RAZORPAY_TEST_MODE_REQUIRED') {
      res.status(503).json({
        status: 'error',
        message: 'Only Razorpay Test Mode credentials are permitted.',
      });
      return;
    }
    if (error instanceof Error && error.message === 'RAZORPAY_CONFIGURATION_MISSING') {
      res.status(503).json({ status: 'error', message: 'Razorpay is not configured.' });
      return;
    }
    console.error(
      'Verify Razorpay payment error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(502).json({
      status: 'error',
      message: 'Unable to verify payment with Razorpay. Please check your order status before retrying.',
    });
  }
});

function formatPaymentStatusResponse(order: {
  orderNumber: string;
  status: string;
  payment: {
    status: string;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    failureDescription: string | null;
  } | null;
}) {
  return {
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    paymentStatus: order.payment?.status ?? null,
    paymentProvider: order.payment?.razorpayOrderId ? 'RAZORPAY' : null,
    paymentId: order.payment?.razorpayPaymentId ?? null,
    failureDescription: order.payment?.failureDescription ?? null,
  };
}

// Read-only payment status lookup — performs no external API calls or database writes.
router.get('/:orderNumber/status', paymentStatusLimiter, async (req: AuthRequest, res) => {
  try {
    const orderNumber = Array.isArray(req.params.orderNumber)
      ? req.params.orderNumber[0]
      : req.params.orderNumber;
    const order = await prisma.order.findFirst({
      where: { orderNumber, userId: req.userId },
      include: { payment: true },
    });
    if (!order) {
      res.status(404).json({ status: 'error', message: 'Order not found.' });
      return;
    }
    res.json({
      status: 'success',
      data: formatPaymentStatusResponse(order),
    });
  } catch (error) {
    console.error(
      'Fetch payment status error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({ status: 'error', message: 'Unable to fetch payment status.' });
  }
});

// Explicit reconciliation endpoint — checks Razorpay when pending and expires overdue payments.
router.post('/:orderNumber/sync', paymentStatusLimiter, async (req: AuthRequest, res) => {
  try {
    const orderNumber = Array.isArray(req.params.orderNumber)
      ? req.params.orderNumber[0]
      : req.params.orderNumber;
    const order = await prisma.order.findFirst({
      where: { orderNumber, userId: req.userId },
      include: { payment: true },
    });
    if (!order) {
      res.status(404).json({ status: 'error', message: 'Order not found.' });
      return;
    }
    if (order.payment?.razorpayOrderId && order.payment.status !== 'CAPTURED') {
      await syncCapturedPayment(
        order.payment.razorpayOrderId,
        order.payment.amount,
        order.payment.currency
      );
    }
    await expireUserPayments(req.userId!);
    const refreshed = await prisma.order.findUnique({
      where: { id: order.id },
      include: { payment: true },
    });
    res.json({
      status: 'success',
      data: formatPaymentStatusResponse(refreshed ?? order),
    });
  } catch (error) {
    if (isTransactionConflict(error)) {
      res.status(409).json({
        status: 'error',
        message: 'Payment state was updated concurrently. Please refresh and try again.',
      });
      return;
    }
    if (error instanceof Error && error.message === 'RAZORPAY_TEST_MODE_REQUIRED') {
      res.status(503).json({
        status: 'error',
        message: 'Only Razorpay Test Mode credentials are permitted.',
      });
      return;
    }
    if (error instanceof Error && error.message === 'RAZORPAY_CONFIGURATION_MISSING') {
      res.status(503).json({
        status: 'error',
        message: 'Razorpay is not configured on the server.',
      });
      return;
    }
    console.error(
      'Sync payment status error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({ status: 'error', message: 'Unable to sync payment status.' });
  }
});

export default router;
