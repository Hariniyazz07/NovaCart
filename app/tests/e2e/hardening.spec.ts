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
const testAdmin = {
  name: 'Hardening QA Admin',
  email: `hardening-admin-${suffix}@example.invalid`,
  password: 'NovaCart@Admin123',
};

let userToken = '';
let adminToken = '';
let qaProductId = 0;
let qaUserId = 0;
let qaOrderId = 0;
const qaOrderNumber = `NC-QA-${suffix.slice(0, 8).toUpperCase()}`;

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
    const regBody = await reg.json();
    userToken = regBody.token;
    qaUserId = regBody.user.id;

    const adminReg = await request.post(`${API}/auth/register`, { data: testAdmin });
    expect(adminReg.status()).toBe(201);
    await prisma.user.update({
      where: { email: testAdmin.email },
      data: { role: 'ADMIN' },
    });
    const adminLogin = await request.post(`${API}/auth/login`, {
      data: { email: testAdmin.email, password: testAdmin.password },
    });
    expect(adminLogin.status()).toBe(200);
    adminToken = (await adminLogin.json()).token;

    const createdOrder = await prisma.order.create({
      data: {
        orderNumber: qaOrderNumber,
        userId: qaUserId,
        subtotal: 1299,
        deliveryFee: 99,
        total: 1398,
        status: 'CONFIRMED',
        stockDeducted: true,
        customerName: testUser.name,
        email: testUser.email,
        phone: '9876543210',
        address: '123 QA Lane',
        city: 'Test City',
        state: 'Test State',
        pincode: '560001',
        items: {
          create: {
            productId: qaProductId,
            productName: `Hardening QA Lamp ${suffix.slice(0, 8)}`,
            quantity: 1,
            price: 1299,
          },
        },
        payment: {
          create: {
            razorpayOrderId: `order_qa_${suffix.slice(0, 12)}`,
            razorpayPaymentId: `pay_qa_${suffix.slice(0, 12)}`,
            amount: 1398,
            currency: 'INR',
            status: 'CAPTURED',
            expiresAt: new Date(Date.now() + 30 * 60_000),
            paidAt: new Date(),
          },
        },
      },
    });
    qaOrderId = createdOrder.id;
  });

  test.afterAll(async () => {
    try {
      if (qaOrderId) {
        await prisma.order.deleteMany({ where: { id: qaOrderId } });
      }
      if (qaProductId) {
        await prisma.product.deleteMany({ where: { id: qaProductId } });
      }
      await prisma.user.deleteMany({
        where: { email: { in: [testUser.email, testAdmin.email] } },
      });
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

  test('8. Admin product API enforces originalPrice > price without breaking stock updates', async ({ request }) => {
    const headers = { Authorization: `Bearer ${adminToken}` };

    const badCreate = await request.post(`${API}/admin/products`, {
      headers,
      data: {
        name: `Invalid MRP ${suffix.slice(0, 6)}`,
        description: 'Should be rejected due to invalid originalPrice.',
        category: 'HardeningQA',
        imageUrl: 'https://example.invalid/bad.jpg',
        price: 1500,
        originalPrice: 1500,
        stock: 2,
      },
    });
    expect(badCreate.status()).toBe(400);

    const badPatchMrp = await request.patch(`${API}/admin/products/${qaProductId}`, {
      headers,
      data: { originalPrice: 1000 },
    });
    expect(badPatchMrp.status()).toBe(400);

    const badPatchPrice = await request.patch(`${API}/admin/products/${qaProductId}`, {
      headers,
      data: { price: 1900 },
    });
    expect(badPatchPrice.status()).toBe(400);

    const stockOnly = await request.patch(`${API}/admin/products/${qaProductId}`, {
      headers,
      data: { stock: 6 },
    });
    expect(stockOnly.status()).toBe(200);
  });

  test('9. Storefront routes provide #main-content landmark and valid heading hierarchy', async ({ page }) => {
    for (const route of [
      '/',
      '/cart',
      '/login',
      '/register',
      `/products/${qaProductId}`,
      '/about',
      '/does-not-exist',
    ]) {
      await page.goto(route);
      await expect(page.locator('main#main-content')).toHaveCount(1);
      await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main-content');

      const skips = await page.evaluate(() => {
        const levels = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((el) =>
          Number(el.tagName[1])
        );
        const found: string[] = [];
        for (let i = 1; i < levels.length; i++) {
          if (levels[i] > levels[i - 1] + 1) {
            found.push(`h${levels[i - 1]}->h${levels[i]}`);
          }
        }
        return found;
      });
      expect(skips, `Heading skips on ${route}`).toEqual([]);
    }
  });

  test('10. Primary button uses accessible violet background meeting WCAG AA contrast', async ({ page }) => {
    await page.goto('/');
    const bg = await page.locator('.primary-button').first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(124, 58, 237)');
  });

  test('11. /order-success recovers verified order on refresh and rejects unowned references', async ({ page }) => {
    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: userToken,
        user: { id: qaUserId, name: testUser.name, email: testUser.email, role: 'CUSTOMER' },
      }
    );

    await page.goto(`/order-success?order=${encodeURIComponent(qaOrderNumber)}`);
    await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible();
    await expect(page.getByText(qaOrderNumber)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible();
    await expect(page.getByText(qaOrderNumber)).toBeVisible();

    await page.goto('/order-success?order=NC-NONEXISTENT-9999');
    await expect(page.getByRole('heading', { name: 'Payment confirmation pending' })).toBeVisible();
  });

  test('12. robots.txt disallows private/admin paths and index.html exposes Open Graph tags', async ({ page, request }) => {
    const robots = await request.get('http://localhost:5173/robots.txt');
    expect(robots.status()).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain('Disallow: /admin');
    expect(robotsText).toContain('Disallow: /checkout');
    expect(robotsText).toContain('Disallow: /orders');

    await page.goto('/');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /NovaCart/);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /demonstration/i);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary');
  });

  test('13. Admin product modal focuses inside, traps Tab, closes on Escape, and restores focus', async ({ page }) => {
    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: adminToken,
        user: { name: testAdmin.name, email: testAdmin.email, role: 'ADMIN' },
      }
    );

    await page.goto('/admin/products');
    const addButton = page.getByRole('button', { name: /Add product/i });
    await expect(addButton).toBeVisible();
    await addButton.focus();
    await addButton.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const focusedInsideAfterOpen = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(focusedInsideAfterOpen).toBe(true);

    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const stillInside = await dialog.evaluate((el) => el.contains(document.activeElement));
      expect(stillInside).toBe(true);
    }

    await page.keyboard.press('Shift+Tab');
    const insideAfterShiftTab = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(insideAfterShiftTab).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(addButton).toBeFocused();
  });

  test('14. ProtectedRoute preserves query parameter for /order-success after login', async ({ page }) => {
    await page.goto(`/order-success?order=${encodeURIComponent(qaOrderNumber)}`);
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email address').fill(testUser.email);
    await page.getByLabel('Password', { exact: true }).fill(testUser.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(new RegExp(`/order-success\\?order=${qaOrderNumber}$`));
    await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible();
    await expect(page.getByText(qaOrderNumber)).toBeVisible();
  });

  test('15. ProtectedRoute preserves query parameter and auto-opens /admin/orders modal after login', async ({ page }) => {
    await page.goto(`/admin/orders?orderId=${qaOrderId}`);
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email address').fill(testAdmin.email);
    await page.getByLabel('Password', { exact: true }).fill(testAdmin.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(new RegExp(`/admin/orders\\?orderId=${qaOrderId}$`));
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(`#${qaOrderNumber}`)).toBeVisible();
    const focusedInside = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(focusedInside).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('16. ProtectedRoute preserves URL hash after login', async ({ page }) => {
    await page.goto('/orders#recent');
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email address').fill(testUser.email);
    await page.getByLabel('Password', { exact: true }).fill(testUser.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/orders#recent$/);
  });

  test('17. Login rejects protocol-relative and backslash redirect destinations', async ({ page }) => {
    for (const invalidFrom of ['//example.invalid', '/\\example.invalid']) {
      await page.goto('/login');
      await page.evaluate((fromValue) => {
        const current = window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : { key: 'qa-redirect', idx: 0 };
        window.history.replaceState({ ...current, usr: { from: fromValue } }, '', '/login');
      }, invalidFrom);
      await page.reload();

      await page.getByLabel('Email address').fill(testUser.email);
      await page.getByLabel('Password', { exact: true }).fill(testUser.password);
      await page.getByRole('button', { name: 'Sign in' }).click();

      await expect(page).toHaveURL('http://localhost:5173/');
      await page.evaluate(() => {
        localStorage.removeItem('novacart-token');
        localStorage.removeItem('novacart-user');
      });
    }
  });

  test('18. AdminOrders detail modal focuses inside, traps Tab/Shift+Tab, closes on Escape, and restores focus', async ({ page }) => {
    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: adminToken,
        user: { name: testAdmin.name, email: testAdmin.email, role: 'ADMIN' },
      }
    );

    await page.goto('/admin/orders');
    const viewButton = page.getByRole('button', { name: `View order ${qaOrderNumber}` });
    await expect(viewButton).toBeVisible();
    await viewButton.focus();
    await viewButton.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(viewButton).toBeFocused();
  });

  test('19. AdminOrders status modal manages focus and blocks X, Escape, and backdrop while statusLoading is true', async ({ page }) => {
    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: adminToken,
        user: { name: testAdmin.name, email: testAdmin.email, role: 'ADMIN' },
      }
    );

    await page.goto('/admin/orders');
    const row = page.locator('tr', { hasText: `#${qaOrderNumber}` });
    const updateButton = row.getByRole('button', { name: 'Update' });
    await expect(updateButton).toBeVisible();
    await updateButton.focus();
    await updateButton.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const goBackButton = dialog.getByRole('button', { name: 'Go back' });
    await expect(goBackButton).toBeFocused();

    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(updateButton).toBeFocused();

    // Cancel ("Go back") closes and restores focus when idle.
    await updateButton.click();
    await expect(goBackButton).toBeFocused();
    await goBackButton.click();
    await expect(dialog).toHaveCount(0);
    await expect(updateButton).toBeFocused();

    // Hold PATCH response in flight to verify all dismissal controls are blocked while saving.
    let releasePatch: (() => void) | null = null;
    const patchStarted = new Promise<void>((resolve) => {
      page.route(`**/api/admin/orders/${qaOrderId}/status`, async (route) => {
        resolve();
        await new Promise<void>((done) => {
          releasePatch = done;
        });
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'error', message: 'Simulated failure for loading guard test.' }),
        });
      });
    });

    await updateButton.click();
    await dialog.getByRole('button', { name: /Set /i }).click();
    await patchStarted;

    const closeButton = dialog.getByRole('button', { name: 'Close status confirmation' });
    await expect(closeButton).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await page.locator('.admin-modal-backdrop').click({ position: { x: 8, y: 8 } });
    await expect(dialog).toBeVisible();

    releasePatch?.();
    await expect(dialog.getByRole('alert')).toContainText('Simulated failure for loading guard test.');
    await expect(closeButton).toBeEnabled();
    await closeButton.click();
    await expect(dialog).toHaveCount(0);
    await expect(updateButton).toBeFocused();
  });

  test('20. AdminCustomers profile modal focuses inside, traps Tab/Shift+Tab, closes on Escape, and restores focus', async ({ page }) => {
    await page.addInitScript(
      ({ token, user }) => {
        localStorage.setItem('novacart-token', token);
        localStorage.setItem('novacart-user', JSON.stringify(user));
      },
      {
        token: adminToken,
        user: { name: testAdmin.name, email: testAdmin.email, role: 'ADMIN' },
      }
    );

    await page.goto('/admin/customers');
    const row = page.locator('tr', { hasText: testUser.email });
    const profileButton = row.getByRole('button', { name: 'View profile' });
    await expect(profileButton).toBeVisible();
    await profileButton.focus();
    await profileButton.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(profileButton).toBeFocused();
  });
});
