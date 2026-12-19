import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import {
  restoreOrderInventory,
  runWithConflictRetry,
} from '../../backend/src/inventory';
import {
  createApiLimiter,
  parseTrustProxySetting,
} from '../../backend/src/middleware/rateLimiters';

const API = 'http://localhost:5000/api';
const WEBHOOK_SECRET = 'novacart-playwright-webhook-secret';

const backendRequire = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);
const { PrismaClient, Prisma } = backendRequire('@prisma/client');
const express = backendRequire('express');
const prisma = new PrismaClient();

const suffix = crypto.randomUUID();
const customer = {
  name: 'P1 Hardening Customer',
  email: `p1-customer-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};
const admin = {
  name: 'P1 Hardening Admin',
  email: `p1-admin-${suffix}@example.invalid`,
  password: 'NovaCart@Admin123',
};

let customerToken = '';
let adminToken = '';
let customerId = 0;
let prodAId = 0;
let prodBId = 0;
const createdOrderIds: number[] = [];
const webhookPrefix = `p1-qa-${suffix}`;

test.describe.serial('NovaCart P1 Batches 2, 3, and 4 hardening', () => {
  test.beforeAll(async ({ request }) => {
    const databaseUrl = process.env.DATABASE_URL;
    if (
      !databaseUrl ||
      decodeURIComponent(
        new URL(databaseUrl).pathname.replace(/^\/+/, '')
      ) !== 'novacart_test_db'
    ) {
      throw new Error('Refusing to run outside novacart_test_db.');
    }

    const [pA, pB] = await Promise.all([
      prisma.product.create({
        data: {
          name: `P1 QA Product A ${suffix.slice(0, 6)}`,
          description: 'Temporary product A for P1 hardening tests.',
          price: 500,
          originalPrice: 700,
          imageUrl: 'https://example.invalid/a.jpg',
          category: 'P1Hardening',
          stock: 4,
          rating: 4.5,
        },
      }),
      prisma.product.create({
        data: {
          name: `P1 QA Product B ${suffix.slice(0, 6)}`,
          description: 'Temporary product B for P1 hardening tests.',
          price: 800,
          originalPrice: 1100,
          imageUrl: 'https://example.invalid/b.jpg',
          category: 'P1Hardening',
          stock: 3,
          rating: 4.2,
        },
      }),
    ]);
    prodAId = pA.id;
    prodBId = pB.id;

    const reg = await request.post(`${API}/auth/register`, { data: customer });
    expect(reg.status()).toBe(201);
    const regBody = await reg.json();
    customerToken = regBody.token;
    customerId = regBody.user.id;

    const adminReg = await request.post(`${API}/auth/register`, { data: admin });
    expect(adminReg.status()).toBe(201);
    await prisma.user.update({
      where: { email: admin.email },
      data: { role: 'ADMIN' },
    });
    const adminLogin = await request.post(`${API}/auth/login`, {
      data: { email: admin.email, password: admin.password },
    });
    expect(adminLogin.status()).toBe(200);
    adminToken = (await adminLogin.json()).token;
  });

  test.afterAll(async () => {
    try {
      await prisma.razorpayWebhookEvent.deleteMany({
        where: { eventId: { startsWith: webhookPrefix } },
      });
      if (createdOrderIds.length > 0) {
        await prisma.order.deleteMany({
          where: { id: { in: createdOrderIds } },
        });
      }
      await prisma.cart.deleteMany({ where: { userId: customerId } });
      await prisma.product.deleteMany({
        where: { id: { in: [prodAId, prodBId].filter(Boolean) } },
      });
      await prisma.user.deleteMany({
        where: { email: { in: [customer.email, admin.email] } },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  test('1. Successful guest-cart merge moves items to server cart and clears localStorage', async ({ page }) => {
    const guestItems = [
      {
        id: prodAId,
        name: `P1 QA Product A ${suffix.slice(0, 6)}`,
        category: 'P1Hardening',
        price: 500,
        originalPrice: 700,
        rating: 4.5,
        reviews: 0,
        stock: 4,
        image: 'https://example.invalid/a.jpg',
        description: 'Temp A',
        quantity: 2,
      },
    ];

    await page.addInitScript((items) => {
      localStorage.setItem('novacart-cart', JSON.stringify(items));
    }, guestItems);

    await page.goto('/login');
    await page.getByLabel('Email address').fill(customer.email);
    await page.getByLabel('Password', { exact: true }).fill(customer.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL('http://localhost:5173/');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('novacart-cart'))).toBeNull();
    await expect(page.locator('.cart-count')).toHaveText('2');
  });

  test('2. Transient 500 during guest-cart merge retains item for retry and warns user', async ({ page }) => {
    let attempts = 0;
    await page.route('**/api/cart/items', async (route) => {
      attempts += 1;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', message: 'Temporary cart failure.' }),
      });
    });

    const guestItems = [
      {
        id: prodBId,
        name: `P1 QA Product B ${suffix.slice(0, 6)}`,
        category: 'P1Hardening',
        price: 800,
        originalPrice: 1100,
        rating: 4.2,
        reviews: 0,
        stock: 3,
        image: 'https://example.invalid/b.jpg',
        description: 'Temp B',
        quantity: 1,
      },
    ];

    await page.addInitScript(
      ({ token, user, items }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
        localStorage.setItem('novacart-cart', JSON.stringify(items));
      },
      {
        token: customerToken,
        user: { id: customerId, name: customer.name, email: customer.email, role: 'CUSTOMER' },
        items: guestItems,
      }
    );

    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText(/saved to retry/i);
    const retained = await page.evaluate(() => JSON.parse(localStorage.getItem('novacart-cart') || '[]'));
    expect(retained).toHaveLength(1);
    expect(retained[0].id).toBe(prodBId);
    expect(attempts).toBe(1);
  });

  test('3. Permanent 404/400 during guest-cart merge skips invalid item and notifies user', async ({ page }) => {
    await page.route('**/api/cart/items', async (route) => {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', message: 'Product not found.' }),
      });
    });

    const guestItems = [
      {
        id: 999999,
        name: 'Removed Demo Item',
        category: 'P1Hardening',
        price: 100,
        originalPrice: 200,
        rating: 4.0,
        reviews: 0,
        stock: 1,
        image: 'https://example.invalid/x.jpg',
        description: 'Removed',
        quantity: 1,
      },
    ];

    await page.addInitScript(
      ({ token, user, items }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
        localStorage.setItem('novacart-cart', JSON.stringify(items));
      },
      {
        token: customerToken,
        user: { id: customerId, name: customer.name, email: customer.email, role: 'CUSTOMER' },
        items: guestItems,
      }
    );

    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText(/Removed Demo Item/);
    const retained = await page.evaluate(() => localStorage.getItem('novacart-cart'));
    expect(retained).toBeNull();
  });

  test('4. Logout during in-flight guest-cart sync does not repopulate cart with stale response', async ({ page }) => {
    let releaseCart: (() => void) | null = null;
    const cartStarted = new Promise<void>((resolve) => {
      page.route('**/api/cart/', async (route) => {
        resolve();
        await new Promise<void>((done) => {
          releaseCart = done;
        });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              id: 1,
              items: [
                {
                  id: 1,
                  productId: prodAId,
                  quantity: 2,
                  product: {
                    id: prodAId,
                    name: 'Stale Item',
                    description: 'Should not appear after logout',
                    price: 500,
                    originalPrice: 700,
                    imageUrl: 'https://example.invalid/a.jpg',
                    category: 'P1Hardening',
                    stock: 4,
                    rating: 4.5,
                  },
                },
              ],
            },
          }),
        });
      });
    });

    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: customerToken,
        user: { id: customerId, name: customer.name, email: customer.email, role: 'CUSTOMER' },
      }
    );

    await page.goto('/');
    await cartStarted;
    await page.getByRole('button', { name: 'Logout' }).click();
    releaseCart?.();
    await expect(page.locator('.cart-count')).toHaveText('0');
    const storedGuest = await page.evaluate(() => localStorage.getItem('novacart-cart'));
    expect(storedGuest).toBeNull();
  });

  test('5. runWithConflictRetry retries Prisma P2034 conflicts and bounds attempts', async () => {
    let calls = 0;
    const value = await runWithConflictRetry(async () => {
      calls += 1;
      if (calls < 2) {
        throw new Prisma.PrismaClientKnownRequestError('Write conflict', {
          code: 'P2034',
          clientVersion: 'test',
        });
      }
      return 'recovered';
    }, 3);
    expect(value).toBe('recovered');
    expect(calls).toBe(2);

    let failedCalls = 0;
    await expect(
      runWithConflictRetry(async () => {
        failedCalls += 1;
        throw new Prisma.PrismaClientKnownRequestError('Persistent conflict', {
          code: 'P2034',
          clientVersion: 'test',
        });
      }, 2)
    ).rejects.toThrow('Persistent conflict');
    expect(failedCalls).toBe(2);
  });

  test('6. restoreOrderInventory restores stock exactly once in deterministic order', async () => {
    const order = await prisma.order.create({
      data: {
        orderNumber: `NC-P1-RESTORE-${suffix.slice(0, 8)}`,
        userId: customerId,
        subtotal: 1300,
        deliveryFee: 99,
        total: 1399,
        status: 'PENDING',
        stockDeducted: true,
        customerName: customer.name,
        email: customer.email,
        phone: '9876543210',
        address: '123 Test',
        city: 'City',
        state: 'State',
        pincode: '560001',
        items: {
          create: [
            { productId: prodBId, productName: 'B', quantity: 1, price: 800 },
            { productId: prodAId, productName: 'A', quantity: 2, price: 500 },
          ],
        },
      },
      select: { id: true },
    });
    createdOrderIds.push(order.id);

    const beforeA = (await prisma.product.findUnique({ where: { id: prodAId } })).stock;
    const beforeB = (await prisma.product.findUnique({ where: { id: prodBId } })).stock;

    const first = await prisma.$transaction((tx: unknown) =>
      restoreOrderInventory(tx as never, order.id)
    );
    const second = await prisma.$transaction((tx: unknown) =>
      restoreOrderInventory(tx as never, order.id)
    );

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect((await prisma.product.findUnique({ where: { id: prodAId } })).stock).toBe(beforeA + 2);
    expect((await prisma.product.findUnique({ where: { id: prodBId } })).stock).toBe(beforeB + 1);
  });

  test('7. Cart PATCH executes atomically and rejects quantities above available stock', async ({ request }) => {
    const res = await request.patch(`${API}/cart/items/${prodAId}`, {
      headers: { Authorization: `Bearer ${customerToken}` },
      data: { quantity: 999 },
    });
    expect(res.status()).toBe(400);

    const okRes = await request.patch(`${API}/cart/items/${prodAId}`, {
      headers: { Authorization: `Bearer ${customerToken}` },
      data: { quantity: 3 },
    });
    expect(okRes.status()).toBe(200);
  });

  test('8. Late payment.captured on CANCELLED order preserves CANCELLED, excludes revenue, surfaces in admin', async ({ request, page }) => {
    const rpOrderId = `order_p1_late_${suffix.replace(/-/g, '').slice(0, 14)}`;
    const rpPayId = `pay_p1_late_${suffix.replace(/-/g, '').slice(0, 14)}`;
    const eventId = `${webhookPrefix}-late-capture`;
    const orderNumber = `NC-P1-LATE-${suffix.slice(0, 8)}`;

    const lateOrder = await prisma.order.create({
      data: {
        orderNumber,
        userId: customerId,
        subtotal: 500,
        deliveryFee: 99,
        total: 599,
        status: 'CANCELLED',
        stockDeducted: false,
        customerName: customer.name,
        email: customer.email,
        phone: '9876543210',
        address: '123 Late St',
        city: 'City',
        state: 'State',
        pincode: '560001',
        payment: {
          create: {
            amount: 599,
            currency: 'INR',
            status: 'EXPIRED',
            razorpayOrderId: rpOrderId,
            expiresAt: new Date(Date.now() - 60_000),
          },
        },
      },
      select: { id: true },
    });
    createdOrderIds.push(lateOrder.id);

    const beforeDash = await (
      await request.get(`${API}/admin/dashboard`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();

    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: rpPayId,
            order_id: rpOrderId,
            amount: 59900,
            currency: 'INR',
          },
        },
      },
    });
    const sig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');

    // Note: EXPIRED -> CAPTURED on cancelled order stays CANCELLED & stockDeducted=false.
    const wh1 = await request.post(`${API}/payments/webhook`, {
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': sig,
        'x-razorpay-event-id': eventId,
      },
      data: rawBody,
    });
    expect(wh1.status()).toBe(200);

    const wh2 = await request.post(`${API}/payments/webhook`, {
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': sig,
        'x-razorpay-event-id': eventId,
      },
      data: rawBody,
    });
    expect(wh2.status()).toBe(200);
    expect(await prisma.razorpayWebhookEvent.count({ where: { eventId } })).toBe(1);

    const updatedOrder = await prisma.order.findUnique({
      where: { id: lateOrder.id },
      include: { payment: true },
    });
    expect(updatedOrder?.status).toBe('CANCELLED');
    expect(updatedOrder?.stockDeducted).toBe(false);
    expect(updatedOrder?.payment?.status).toBe('CAPTURED');

    const afterDash = await (
      await request.get(`${API}/admin/dashboard`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(afterDash.data.cards.totalRevenue).toBe(beforeDash.data.cards.totalRevenue);
    expect(afterDash.data.cards.paidCancelledOrders).toBe(
      (beforeDash.data.cards.paidCancelledOrders ?? 0) + 1
    );

    const filterRes = await (
      await request.get(`${API}/admin/orders?status=PAID_CANCELLED`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(filterRes.data.some((o: { id: number }) => o.id === lateOrder.id)).toBe(true);

    // UI banner + filter verification.
    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: adminToken,
        user: { name: admin.name, email: admin.email, role: 'ADMIN' },
      }
    );
    await page.goto('/admin');
    await expect(page.getByText(/paid after cancellation/i)).toBeVisible();
    await page.getByRole('button', { name: 'Review orders' }).click();
    await expect(page).toHaveURL(/\/admin\/orders\?status=PAID_CANCELLED$/);
    await expect(page.getByText(`#${orderNumber}`)).toBeVisible();
  });

  test('9. Rate limiter enforces 429 JSON format, standard headers, and Render proxy hop safety', async () => {
    expect(parseTrustProxySetting(undefined, 'production')).toBe(1);
    expect(parseTrustProxySetting(undefined, 'development')).toBe(false);
    expect(parseTrustProxySetting('2', 'production')).toBe(2);
    expect(parseTrustProxySetting('0', 'production')).toBe(false);
    expect(parseTrustProxySetting('true', 'development')).toBe(false);

    const app = express();
    app.set('trust proxy', parseTrustProxySetting('1', 'production'));
    app.post(
      '/test-limit',
      createApiLimiter({
        windowMs: 60_000,
        max: 2,
        message: 'Too many test requests.',
      }),
      (_req: unknown, res: { json: (body: unknown) => void }) => res.json({ ok: true })
    );

    const server: Server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid test server address');
      const url = `http://127.0.0.1:${addr.port}/test-limit`;

      const r1 = await fetch(url, { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.10' } });
      const r2 = await fetch(url, { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.10' } });
      const r3 = await fetch(url, { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.10' } });
      const rOtherIp = await fetch(url, { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.20' } });

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r1.headers.get('ratelimit')).toBeTruthy();
      expect(r3.status).toBe(429);
      const body429 = await r3.json();
      expect(body429).toEqual({ status: 'error', message: 'Too many test requests.' });
      expect(rOtherIp.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('10. Live test backend sends RateLimit headers on auth/payment while leaving health and products unthrottled', async ({ request }) => {
    const health = await request.get(`${API}/health`);
    expect(health.status()).toBe(200);
    expect(health.headers()['ratelimit']).toBeUndefined();

    const products = await request.get(`${API}/products`);
    expect(products.status()).toBe(200);
    expect(products.headers()['ratelimit']).toBeUndefined();

    const login = await request.post(`${API}/auth/login`, {
      data: { email: customer.email, password: 'wrong-password' },
    });
    expect(login.status()).toBe(401);
    expect(login.headers()['ratelimit']).toBeTruthy();

    const payOrder = await request.post(`${API}/payments/order`, {
      headers: { Authorization: `Bearer ${customerToken}` },
      data: {},
    });
    expect(payOrder.status()).toBe(400);
    expect(payOrder.headers()['ratelimit']).toBeTruthy();
  });
});
