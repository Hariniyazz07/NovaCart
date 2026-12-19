import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import crypto from 'node:crypto';

const API = 'http://localhost:5000/api';

const backendRequire = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);
const { PrismaClient } = backendRequire('@prisma/client');
const prisma = new PrismaClient();

const suffix = crypto.randomUUID();
const testUser = {
  name: 'Hardening QA User',
  email: `hardening-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

let userToken = '';
let qaProductId = 0;

test.describe.serial('NovaCart hardening, validation, and UX regression', () => {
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

    const product = await prisma.product.create({
      data: {
        name: `Hardening QA Lamp ${suffix.slice(0, 8)}`,
        description: 'Temporary lamp product for hardening tests.',
        price: 1299,
        originalPrice: 1799,
        imageUrl: 'https://example.invalid/lamp.jpg',
        category: 'HardeningQA',
        stock: 5,
        rating: 4.7,
      },
    });
    qaProductId = product.id;

    const reg = await request.post(`${API}/auth/register`, { data: testUser });
    expect(reg.status()).toBe(201);
    userToken = (await reg.json()).token;
  });

  test.afterAll(async () => {
    try {
      if (qaProductId) {
        await prisma.product.deleteMany({ where: { id: qaProductId } });
      }
      await prisma.user.deleteMany({ where: { email: testUser.email } });
    } finally {
      await prisma.$disconnect();
    }
  });

  test('1. /api/auth/me enforces JWT and omits passwordHash', async ({ request }) => {
    const unauth = await request.get(`${API}/auth/me`);
    expect(unauth.status()).toBe(401);

    const blankBearer = await request.get(`${API}/auth/me`, {
      headers: { Authorization: 'Bearer   ' },
    });
    expect(blankBearer.status()).toBe(401);

    const ok = await request.get(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(ok.status()).toBe(200);
    const body = await ok.json();
    expect(body.data.email).toBe(testUser.email);
    expect(body.data).not.toHaveProperty('passwordHash');
  });

  test('2. /api/payments/order rejects oversized delivery fields', async ({ request }) => {
    const res = await request.post(`${API}/payments/order`, {
      headers: { Authorization: `Bearer ${userToken}` },
      data: {
        name: 'A'.repeat(101),
        email: testUser.email,
        phone: '9876543210',
        address: '123 Test Street',
        city: 'Test City',
        state: 'Test State',
        pincode: '560001',
      },
    });
    expect(res.status()).toBe(400);

    const resAddr = await request.post(`${API}/payments/order`, {
      headers: { Authorization: `Bearer ${userToken}` },
      data: {
        name: 'Test User',
        email: testUser.email,
        phone: '9876543210',
        address: 'X'.repeat(501),
        city: 'Test City',
        state: 'Test State',
        pincode: '560001',
      },
    });
    expect(resAddr.status()).toBe(400);
  });

  test('3. /api/products supports search, category, price, and sort params', async ({ request }) => {
    const res = await request.get(
      `${API}/products?category=HardeningQA&minPrice=1000&maxPrice=1500&sort=price-asc`
    );
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.data.some((p: { id: number }) => p.id === qaProductId)).toBe(true);
  });

  test('4. Security headers are set and unknown /api route returns JSON 404', async ({ request }) => {
    const res = await request.get(`${API}/does-not-exist-qa`);
    expect(res.status()).toBe(404);
    expect(res.headers()['x-content-type-options']).toBe('nosniff');
    expect(res.headers()['x-frame-options']).toBe('DENY');
    expect(res.headers()['x-powered-by']).toBeUndefined();
    const body = await res.json();
    expect(body.status).toBe('error');
  });

  test('5. Expired/invalid JWT clears session and shows notice on /login', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('novacart-token', 'expired.invalid.jwt');
      localStorage.setItem(
        'novacart-user',
        JSON.stringify({ id: 999, name: 'Stale User', email: 'stale@example.invalid', role: 'CUSTOMER' })
      );
    });

    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(/Your session expired/i)).toBeVisible();
    const storedToken = await page.evaluate(() => localStorage.getItem('novacart-token'));
    expect(storedToken).toBeNull();
  });

  test('6. Skip link exists and mobile menu closes on Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main-content');

    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.locator('.mobile-nav-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.mobile-nav-drawer')).toHaveCount(0);
  });

  test('7. All six InfoPage routes and invalid ProductDetails route render cleanly', async ({ page }) => {
    for (const route of [
      '/about',
      '/contact',
      '/privacy-policy',
      '/terms',
      '/shipping-policy',
      '/refund-policy',
    ]) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.getByText(/Educational Project Notice/i)).toBeVisible();
    }

    await page.goto('/products/abc');
    await expect(page.getByRole('heading', { name: 'Product unavailable' })).toBeVisible();
  });
});
