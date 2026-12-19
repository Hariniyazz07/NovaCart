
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
      const orderIdsToDelete = [orderId, raceOrderId].filter(Boolean);
      if (orderIdsToDelete.length > 0) {
        await prisma.order.deleteMany({
          where: { id: { in: orderIdsToDelete } },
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
});
