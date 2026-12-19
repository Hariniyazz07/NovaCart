
import {
  test,
  expect,
  request as playwrightRequest,
  type APIRequestContext,
} from '@playwright/test';

import { createRequire } from 'node:module';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSafeErrorDiagnostics } from '../../backend/src/safeErrorDiagnostics';
import {
  generateOrderNumber,
  isOrderNumberUniqueViolation,
  runWithOrderNumberRetry,
} from '../../backend/src/orderNumber';
import {
  EXPIRED_PAYMENT_BATCH_SIZE,
  processExpiredPayments,
} from '../../backend/src/routes/paymentRoutes';

const API = 'http://localhost:5000/api';
const WEBHOOK_SECRET = 'novacart-playwright-webhook-secret';

const backendRequire = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);

const { PrismaClient } = backendRequire('@prisma/client');
const prisma = new PrismaClient();

const suffix = crypto.randomUUID();

const customerA = {
  name: 'Payment QA Customer A',
  email: `payment-a-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

const customerB = {
  name: 'Payment QA Customer B',
  email: `payment-b-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

let apiContext: APIRequestContext;
let tokenA = '';
let tokenB = '';
let orderNumber = '';
let orderId = 0;
let raceOrderId = 0;
const extraOrderIds: number[] = [];
const extraProductIds: number[] = [];

test.describe.serial('NovaCart payment security', () => {
  test.beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (
      !databaseUrl ||
      decodeURIComponent(
        new URL(databaseUrl).pathname.replace(/^\/+/, '')
      ) !== 'novacart_test_db'
    ) {
      throw new Error('Refusing to run outside novacart_test_db.');
    }

    apiContext = await playwrightRequest.newContext({
      baseURL: API,
    });

    const [registerA, registerB] = await Promise.all([
  apiContext.post(`${API}/auth/register`, { data: customerA }),
  apiContext.post(`${API}/auth/register`, { data: customerB }),
]);

    expect(registerA.status()).toBe(201);
    expect(registerB.status()).toBe(201);

    tokenA = (await registerA.json()).token;
    tokenB = (await registerB.json()).token;

    // Create an isolated unpaid order for payment ownership tests.
    const order = await prisma.order.create({
      data: {
        orderNumber: `NC-PAY-QA-${suffix.slice(0, 12)}`,
        user: {
          connect: {
            email: customerA.email,
          },
        },
        subtotal: 100,
        deliveryFee: 0,
        total: 100,
        status: 'PENDING',
        stockDeducted: false,
        customerName: customerA.name,
        email: customerA.email,
        phone: '9876543210',
        address: 'Temporary QA address',
        city: 'Test City',
        state: 'Test State',
        pincode: '123456',
        payment: {
          create: {
            amount: 100,
            currency: 'INR',
            status: 'PENDING',
            razorpayOrderId: `order_qa_${suffix.replace(/-/g, '')}`,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        },
      },
      select: {
        id: true,
        orderNumber: true,
      },
    });

    orderId = order.id;
    orderNumber = order.orderNumber;
  });

  test.afterAll(async () => {
    try {
      const orderIdsToDelete = [orderId, raceOrderId, ...extraOrderIds].filter(Boolean);
      if (orderIdsToDelete.length > 0) {
        await prisma.order.deleteMany({
          where: { id: { in: orderIdsToDelete } },
        });
      }

      if (extraProductIds.length > 0) {
        await prisma.product.deleteMany({
          where: { id: { in: extraProductIds } },
        });
      }

      await prisma.user.deleteMany({
        where: {
          email: {
            in: [customerA.email, customerB.email],
          },
        },
      });

      await prisma.razorpayWebhookEvent.deleteMany({
        where: {
          eventId: {
            startsWith: `payment-qa-${suffix}`,
          },
        },
      });
    } finally {
      await apiContext?.dispose();
      await prisma.$disconnect();
    }
  });

  test('1. Unauthenticated users cannot create payment orders', async ({ request }) => {
    const response = await request.post(`${API}/payments/order`, {
      data: {},
    });

    expect(response.status()).toBe(401);
  });

  test('2. Unauthenticated users cannot verify payments', async ({ request }) => {
    const response = await request.post(`${API}/payments/verify`, {
      data: {},
    });

    expect(response.status()).toBe(401);
  });

  test('3. Unauthenticated users cannot view payment status', async ({ request }) => {
    const response = await request.get(
      `${API}/payments/${orderNumber}/status`
    );

    expect(response.status()).toBe(401);
  });

  test('4. Another customer cannot access the order payment status', async ({ request }) => {
    const response = await request.get(
      `${API}/payments/${orderNumber}/status`,
      {
        headers: {
          Authorization: `Bearer ${tokenB}`,
        },
      }
    );

    expect(response.status()).toBe(404);
  });

  test('5. Invalid payment signatures are rejected', async ({ request }) => {
    const response = await request.post(`${API}/payments/verify`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
      data: {
        razorpay_order_id: `order_qa_${suffix.replace(/-/g, '')}`,
        razorpay_payment_id: `pay_qa_${suffix.replace(/-/g, '')}`,
        razorpay_signature: 'invalid-signature',
      },
    });

    expect(response.status()).toBe(400);
  });

  test('6. Direct order creation cannot bypass payment verification', async ({ request }) => {
    const response = await request.post(`${API}/orders`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
      data: {},
    });

    expect(response.status()).toBe(410);
  });

  test('7. Invalid webhook signatures are rejected', async ({ request }) => {
    const rawBody = JSON.stringify({
      event: 'payment.reviewed',
      payload: {},
    });

    const response = await request.post(`${API}/payments/webhook`, {
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'invalid-signature',
        'x-razorpay-event-id': `payment-qa-${suffix}-invalid`,
      },
      data: rawBody,
    });

    expect(response.status()).toBe(401);
  });

  test('8. Duplicate signed webhook events are acknowledged safely', async ({ request }) => {
    const rawBody = JSON.stringify({
      event: 'payment.reviewed',
      payload: {},
    });

    const eventId = `payment-qa-${suffix}-duplicate`;

    const signature = crypto
      .createHmac('sha256', WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    const headers = {
      'Content-Type': 'application/json',
      'x-razorpay-signature': signature,
      'x-razorpay-event-id': eventId,
    };

    const firstResponse = await request.post(`${API}/payments/webhook`, {
      headers,
      data: rawBody,
    });

    const duplicateResponse = await request.post(`${API}/payments/webhook`, {
      headers,
      data: rawBody,
    });

    expect(firstResponse.status()).toBe(200);
    expect(duplicateResponse.status()).toBe(200);

    const eventCount = await prisma.razorpayWebhookEvent.count({
      where: { eventId },
    });

    expect(eventCount).toBe(1);
  });

  test('9. payment.captured before local payment exists returns 503 and reconciles safely on retry', async ({ request }) => {
    const raceRazorpayOrderId = `order_qa_race_${suffix.replace(/-/g, '').slice(0, 16)}`;
    const racePaymentId = `pay_qa_race_${suffix.replace(/-/g, '').slice(0, 16)}`;
    const eventId = `payment-qa-${suffix}-race`;

    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: racePaymentId,
            order_id: raceRazorpayOrderId,
            amount: 10000,
            currency: 'INR',
          },
        },
      },
    });

    const signature = crypto
      .createHmac('sha256', WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    const headers = {
      'Content-Type': 'application/json',
      'x-razorpay-signature': signature,
      'x-razorpay-event-id': eventId,
    };

    // First delivery arrives before localPayment.razorpayOrderId is persisted.
    const earlyResponse = await request.post(`${API}/payments/webhook`, {
      headers,
      data: rawBody,
    });
    expect(earlyResponse.status()).toBe(503);

    const earlyEventCount = await prisma.razorpayWebhookEvent.count({
      where: { eventId },
    });
    expect(earlyEventCount).toBe(0);

    // Local payment row is now persisted with the matching razorpayOrderId.
    const raceOrder = await prisma.order.create({
      data: {
        orderNumber: `NC-PAY-RACE-${suffix.slice(0, 10)}`,
        user: { connect: { email: customerA.email } },
        subtotal: 100,
        deliveryFee: 0,
        total: 100,
        status: 'PENDING',
        stockDeducted: false,
        customerName: customerA.name,
        email: customerA.email,
        phone: '9876543210',
        address: 'Temporary QA race address',
        city: 'Test City',
        state: 'Test State',
        pincode: '123456',
        payment: {
          create: {
            amount: 100,
            currency: 'INR',
            status: 'PENDING',
            razorpayOrderId: raceRazorpayOrderId,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        },
      },
      select: { id: true },
    });
    raceOrderId = raceOrder.id;

    // Retry with the exact same eventId now reconciles payment & order cleanly.
    const retryResponse = await request.post(`${API}/payments/webhook`, {
      headers,
      data: rawBody,
    });
    expect(retryResponse.status()).toBe(200);

    const reconciledOrder = await prisma.order.findUnique({
      where: { id: raceOrderId },
      include: { payment: true },
    });
    expect(reconciledOrder?.status).toBe('CONFIRMED');
    expect(reconciledOrder?.payment?.status).toBe('CAPTURED');
    expect(reconciledOrder?.payment?.razorpayPaymentId).toBe(racePaymentId);
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId } })).toBe(1);

    // Duplicate delivery is acknowledged safely without creating extra records.
    const duplicateResponse = await request.post(`${API}/payments/webhook`, {
      headers,
      data: rawBody,
    });
    expect(duplicateResponse.status()).toBe(200);
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId } })).toBe(1);
    expect(await prisma.payment.count({ where: { razorpayOrderId: raceRazorpayOrderId } })).toBe(1);
  });

  test('10. safeErrorDiagnostics redacts JWT_SECRET and jwt_secret key/value pairs', async () => {
    const previousJwtSecret = process.env.JWT_SECRET;
    const dummySecret = `  qa-jwt-secret-${suffix}  `;
    process.env.JWT_SECRET = dummySecret;

    try {
      const diagnostics = getSafeErrorDiagnostics(
        new Error(`Failure with raw=${dummySecret} trimmed=${dummySecret.trim()} jwt_secret=other-token-value`)
      );

      expect(diagnostics.message).not.toContain(dummySecret);
      expect(diagnostics.message).not.toContain(dummySecret.trim());
      expect(diagnostics.message).not.toContain('other-token-value');
      expect(diagnostics.message).toContain('[REDACTED]');
    } finally {
      if (previousJwtSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = previousJwtSecret;
      }
    }
  });

  test('11. payment.authorized and payment.failed retry safely when local payment is missing and respect terminal states', async ({ request }) => {
    const signWebhook = (rawBody: string, eventId: string) => ({
      'Content-Type': 'application/json',
      'x-razorpay-signature': crypto
        .createHmac('sha256', WEBHOOK_SECRET)
        .update(rawBody)
        .digest('hex'),
      'x-razorpay-event-id': eventId,
    });

    const missingAuthOrderId = `order_qa_auth_${suffix.replace(/-/g, '').slice(0, 14)}`;
    const authEventId = `payment-qa-${suffix}-auth-race`;
    const authBody = JSON.stringify({
      event: 'payment.authorized',
      payload: { payment: { entity: { id: `pay_auth_${suffix.slice(0, 8)}`, order_id: missingAuthOrderId } } },
    });

    const authEarly = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(authBody, authEventId),
      data: authBody,
    });
    expect(authEarly.status()).toBe(503);
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId: authEventId } })).toBe(0);

    const authOrder = await prisma.order.create({
      data: {
        orderNumber: `NC-PAY-AUTH-${suffix.slice(0, 8).toUpperCase()}`,
        user: { connect: { email: customerA.email } },
        subtotal: 150,
        deliveryFee: 0,
        total: 150,
        status: 'PENDING',
        stockDeducted: false,
        customerName: customerA.name,
        email: customerA.email,
        phone: '9876543210',
        address: 'Temporary QA auth race address',
        city: 'Test City',
        state: 'Test State',
        pincode: '123456',
        payment: {
          create: {
            amount: 150,
            currency: 'INR',
            status: 'PENDING',
            razorpayOrderId: missingAuthOrderId,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        },
      },
      select: { id: true },
    });
    extraOrderIds.push(authOrder.id);

    const authRetry = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(authBody, authEventId),
      data: authBody,
    });
    expect(authRetry.status()).toBe(200);
    expect((await prisma.payment.findUnique({ where: { razorpayOrderId: missingAuthOrderId } }))?.status).toBe('AUTHORIZED');
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId: authEventId } })).toBe(1);

    // Duplicate payment.authorized event is ignored safely.
    const authDup = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(authBody, authEventId),
      data: authBody,
    });
    expect(authDup.status()).toBe(200);
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId: authEventId } })).toBe(1);

    // payment.failed arriving before local payment exists returns 503 and does not record event.
    const missingFailOrderId = `order_qa_fail_${suffix.replace(/-/g, '').slice(0, 14)}`;
    const failEventId = `payment-qa-${suffix}-fail-race`;
    const failBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: `pay_fail_${suffix.slice(0, 8)}`,
            order_id: missingFailOrderId,
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'Simulated test failure',
          },
        },
      },
    });

    const failEarly = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(failBody, failEventId),
      data: failBody,
    });
    expect(failEarly.status()).toBe(503);
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId: failEventId } })).toBe(0);

    const failOrder = await prisma.order.create({
      data: {
        orderNumber: `NC-PAY-FAIL-${suffix.slice(0, 8).toUpperCase()}`,
        user: { connect: { email: customerA.email } },
        subtotal: 120,
        deliveryFee: 0,
        total: 120,
        status: 'PENDING',
        stockDeducted: false,
        customerName: customerA.name,
        email: customerA.email,
        phone: '9876543210',
        address: 'Temporary QA fail race address',
        city: 'Test City',
        state: 'Test State',
        pincode: '123456',
        payment: {
          create: {
            amount: 120,
            currency: 'INR',
            status: 'PENDING',
            razorpayOrderId: missingFailOrderId,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        },
      },
      select: { id: true },
    });
    extraOrderIds.push(failOrder.id);

    const failRetry = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(failBody, failEventId),
      data: failBody,
    });
    expect(failRetry.status()).toBe(200);
    const failedPayment = await prisma.payment.findUnique({ where: { razorpayOrderId: missingFailOrderId } });
    expect(failedPayment?.status).toBe('FAILED');
    expect(failedPayment?.failureCode).toBe('BAD_REQUEST_ERROR');
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId: failEventId } })).toBe(1);

    // Invalid state transition: delayed payment.failed/payment.authorized cannot revert a CAPTURED payment.
    const capturedOrderId = `order_qa_cap_${suffix.replace(/-/g, '').slice(0, 14)}`;
    const capturedOrder = await prisma.order.create({
      data: {
        orderNumber: `NC-PAY-CAP-${suffix.slice(0, 8).toUpperCase()}`,
        user: { connect: { email: customerA.email } },
        subtotal: 200,
        deliveryFee: 0,
        total: 200,
        status: 'CONFIRMED',
        stockDeducted: true,
        customerName: customerA.name,
        email: customerA.email,
        phone: '9876543210',
        address: 'Temporary QA captured address',
        city: 'Test City',
        state: 'Test State',
        pincode: '123456',
        payment: {
          create: {
            amount: 200,
            currency: 'INR',
            status: 'CAPTURED',
            razorpayOrderId: capturedOrderId,
            razorpayPaymentId: `pay_cap_${suffix.slice(0, 8)}`,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            paidAt: new Date(),
          },
        },
      },
      select: { id: true },
    });
    extraOrderIds.push(capturedOrder.id);

    const lateFailEventId = `payment-qa-${suffix}-late-fail`;
    const lateFailBody = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: `pay_lfail_${suffix.slice(0, 8)}`, order_id: capturedOrderId } } },
    });
    const lateFailRes = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(lateFailBody, lateFailEventId),
      data: lateFailBody,
    });
    expect(lateFailRes.status()).toBe(200);
    expect((await prisma.payment.findUnique({ where: { razorpayOrderId: capturedOrderId } }))?.status).toBe('CAPTURED');

    const lateAuthEventId = `payment-qa-${suffix}-late-auth`;
    const lateAuthBody = JSON.stringify({
      event: 'payment.authorized',
      payload: { payment: { entity: { id: `pay_lauth_${suffix.slice(0, 8)}`, order_id: capturedOrderId } } },
    });
    const lateAuthRes = await request.post(`${API}/payments/webhook`, {
      headers: signWebhook(lateAuthBody, lateAuthEventId),
      data: lateAuthBody,
    });
    expect(lateAuthRes.status()).toBe(200);
    expect((await prisma.payment.findUnique({ where: { razorpayOrderId: capturedOrderId } }))?.status).toBe('CAPTURED');
  });

  test('12. Order number generation uses secure randomness and retries boundedly on P2002 collisions', async () => {
    const generated = new Set<string>();
    const pattern = /^NC-\d{13}-[0-9A-Z]{6}$/;

    for (let i = 0; i < 500; i += 1) {
      const value = generateOrderNumber();
      expect(value).toMatch(pattern);
      generated.add(value);
    }
    expect(generated.size).toBe(500);

    const { Prisma } = backendRequire('@prisma/client');
    const orderNumberConflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3', meta: { target: 'Order_orderNumber_key' } }
    );
    const otherConflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3', meta: { target: 'User_email_key' } }
    );

    expect(isOrderNumberUniqueViolation(orderNumberConflict)).toBe(true);
    expect(isOrderNumberUniqueViolation(otherConflict)).toBe(false);
    expect(isOrderNumberUniqueViolation(new Error('other'))).toBe(false);

    const seen: string[] = [];
    const sequence = ['NC-1-AAA111', 'NC-1-AAA111', 'NC-1-BBB222'];
    let idx = 0;
    const allocated = await runWithOrderNumberRetry(
      async (orderNumber) => {
        seen.push(orderNumber);
        if (seen.length < 3) throw orderNumberConflict;
        return orderNumber;
      },
      { maxAttempts: 4, generator: () => sequence[idx++] }
    );
    expect(allocated).toBe('NC-1-BBB222');
    expect(seen).toHaveLength(3);

    await expect(
      runWithOrderNumberRetry(
        async () => {
          throw orderNumberConflict;
        },
        { maxAttempts: 3, generator: () => 'NC-1-DUP000' }
      )
    ).rejects.toThrow('Unique constraint failed');

    let nonOrderAttempts = 0;
    await expect(
      runWithOrderNumberRetry(
        async () => {
          nonOrderAttempts += 1;
          throw otherConflict;
        },
        { maxAttempts: 4, generator: () => 'NC-1-XYZ999' }
      )
    ).rejects.toThrow('Unique constraint failed');
    expect(nonOrderAttempts).toBe(1);
  });

  test('13. GET payment status is read-only while POST sync enforces auth/ownership and reconciles expired orders', async ({ request }) => {
    const product = await prisma.product.create({
      data: {
        name: `Sync QA Product ${suffix.slice(0, 8)}`,
        description: 'Temporary product for read-only status vs sync test',
        price: 250,
        imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e',
        category: 'QA',
        stock: 5,
      },
      select: { id: true },
    });
    extraProductIds.push(product.id);

    const syncOrderNumber = `NC-PAY-SYNC-${suffix.slice(0, 8).toUpperCase()}`;
    const expiredOrder = await prisma.order.create({
      data: {
        orderNumber: syncOrderNumber,
        user: { connect: { email: customerA.email } },
        subtotal: 250,
        deliveryFee: 0,
        total: 250,
        status: 'PENDING',
        stockDeducted: true,
        customerName: customerA.name,
        email: customerA.email,
        phone: '9876543210',
        address: 'Temporary QA sync address',
        city: 'Test City',
        state: 'Test State',
        pincode: '123456',
        items: {
          create: {
            productId: product.id,
            productName: `Sync QA Product ${suffix.slice(0, 8)}`,
            quantity: 2,
            price: 250,
          },
        },
        payment: {
          create: {
            amount: 250,
            currency: 'INR',
            status: 'PENDING',
            razorpayOrderId: null,
            expiresAt: new Date(Date.now() - 60 * 60 * 1000),
          },
        },
      },
      select: { id: true },
    });
    extraOrderIds.push(expiredOrder.id);

    // POST /sync enforces auth and ownership.
    expect((await request.post(`${API}/payments/${syncOrderNumber}/sync`)).status()).toBe(401);
    expect(
      (
        await request.post(`${API}/payments/${syncOrderNumber}/sync`, {
          headers: { Authorization: `Bearer ${tokenB}` },
        })
      ).status()
    ).toBe(404);

    // GET /status must be strictly read-only — overdue PENDING order stays unchanged.
    const getRes = await request.get(`${API}/payments/${syncOrderNumber}/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(getRes.status()).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.data.orderStatus).toBe('PENDING');
    expect(getBody.data.paymentStatus).toBe('PENDING');

    const afterGet = await prisma.order.findUnique({
      where: { id: expiredOrder.id },
      include: { payment: true },
    });
    expect(afterGet?.status).toBe('PENDING');
    expect(afterGet?.payment?.status).toBe('PENDING');
    expect(afterGet?.stockDeducted).toBe(true);

    // Explicit POST /sync reconciles the overdue unpaid order and restores stock.
    const syncRes = await request.post(`${API}/payments/${syncOrderNumber}/sync`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(syncRes.status()).toBe(200);
    const syncBody = await syncRes.json();
    expect(syncBody.data.orderStatus).toBe('CANCELLED');
    expect(syncBody.data.paymentStatus).toBe('EXPIRED');

    const restoredProduct = await prisma.product.findUnique({ where: { id: product.id } });
    expect(restoredProduct?.stock).toBe(7);
  });

  test('14. processExpiredPayments bounds batches to 50, skips concurrent runs, and drains remaining records', async () => {
    expect(EXPIRED_PAYMENT_BATCH_SIZE).toBe(50);

    const totalOrders = 52;
    const baseExpiry = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const createdIds: number[] = [];

    for (let i = 0; i < totalOrders; i += 1) {
      const order = await prisma.order.create({
        data: {
          orderNumber: `NC-EXP-${suffix.slice(0, 6).toUpperCase()}-${String(i).padStart(2, '0')}`,
          user: { connect: { email: customerA.email } },
          subtotal: 50,
          deliveryFee: 0,
          total: 50,
          status: 'PENDING',
          stockDeducted: false,
          customerName: customerA.name,
          email: customerA.email,
          phone: '9876543210',
          address: 'Temporary QA expiry batch address',
          city: 'Test City',
          state: 'Test State',
          pincode: '123456',
          payment: {
            create: {
              amount: 50,
              currency: 'INR',
              status: 'PENDING',
              razorpayOrderId: null,
              expiresAt: new Date(baseExpiry.getTime() + i * 1000),
            },
          },
        },
        select: { id: true },
      });
      createdIds.push(order.id);
      extraOrderIds.push(order.id);
    }

    // Concurrent calls: one runs bounded at 50, the overlapping call is skipped safely.
    const [firstRun, concurrentRun] = await Promise.all([
      processExpiredPayments(200),
      processExpiredPayments(50),
    ]);
    const runs = [firstRun, concurrentRun];
    expect(runs.filter((run) => run.skipped)).toHaveLength(1);
    const activeRun = runs.find((run) => !run.skipped)!;
    expect(activeRun.selected).toBe(50);
    expect(activeRun.processed).toBe(50);
    expect(activeRun.failed).toBe(0);

    const remainingAfterFirst = await prisma.order.count({
      where: { id: { in: createdIds }, status: 'PENDING' },
    });
    expect(remainingAfterFirst).toBe(2);

    // Next run drains the remaining 2 expired orders.
    const secondRun = await processExpiredPayments();
    expect(secondRun.skipped).toBe(false);
    expect(secondRun.selected).toBeGreaterThanOrEqual(2);
    expect(secondRun.failed).toBe(0);

    const remainingAfterSecond = await prisma.order.count({
      where: { id: { in: createdIds }, status: 'PENDING' },
    });
    expect(remainingAfterSecond).toBe(0);

    const expiredCount = await prisma.payment.count({
      where: { orderId: { in: createdIds }, status: 'EXPIRED' },
    });
    expect(expiredCount).toBe(totalOrders);
  });
});
