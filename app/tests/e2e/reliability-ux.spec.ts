import { test, expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from '../../backend/node_modules/bcryptjs';
import { runWithConflictRetry } from '../../backend/src/inventory';

const API = 'http://localhost:5000/api';

const backendRequire = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);
const { Prisma, PrismaClient } = backendRequire('@prisma/client');
const prisma = new PrismaClient();

const suffix = crypto.randomUUID();
const customer = {
  name: 'Reliability UX Customer',
  email: `rel-cust-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};
const admin = {
  name: 'Reliability UX Admin',
  email: `rel-admin-${suffix}@example.invalid`,
  password: 'NovaCart@Admin123',
};

let apiContext: APIRequestContext;
let limitedProductId = 0;
let pendingOrderId = 0;
let pendingOrderNumber = '';

test.describe.serial('NovaCart Prompt 3 accessibility, checkout, concurrency & mobile', () => {
  test.beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (
      !databaseUrl ||
      decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\/+/, '')) !== 'novacart_test_db'
    ) {
      throw new Error('Refusing to run outside novacart_test_db.');
    }

    apiContext = await playwrightRequest.newContext();

    const custReg = await apiContext.post(`${API}/auth/register`, { data: customer });
    expect(custReg.status()).toBe(201);

    const adminHash = await bcrypt.hash(admin.password, 10);
    await prisma.user.create({
      data: {
        name: admin.name,
        email: admin.email,
        passwordHash: adminHash,
        role: 'ADMIN',
      },
    });
    const adminLogin = await apiContext.post(`${API}/auth/login`, {
      data: { email: admin.email, password: admin.password },
    });
    expect(adminLogin.status()).toBe(200);

    const product = await prisma.product.create({
      data: {
        name: `Limited Stock QA ${suffix.slice(0, 8)}`,
        description: 'Temporary limited stock product for concurrency testing',
        price: 1999,
        imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e',
        category: 'Electronics',
        stock: 2,
      },
      select: { id: true },
    });
    limitedProductId = product.id;

    pendingOrderNumber = `NC-REL-${suffix.slice(0, 8).toUpperCase()}`;
    const pendingOrder = await prisma.order.create({
      data: {
        orderNumber: pendingOrderNumber,
        user: { connect: { email: customer.email } },
        subtotal: 1999,
        deliveryFee: 99,
        total: 2098,
        status: 'PENDING',
        stockDeducted: true,
        customerName: customer.name,
        email: customer.email,
        phone: '9876543210',
        address: '123 QA Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        items: {
          create: {
            productId: limitedProductId,
            productName: `Limited Stock QA ${suffix.slice(0, 8)}`,
            quantity: 1,
            price: 1999,
          },
        },
        payment: {
          create: {
            amount: 2098,
            currency: 'INR',
            status: 'PENDING',
            razorpayOrderId: `order_rel_${suffix.slice(0, 12).replace(/-/g, '')}`,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        },
      },
      select: { id: true },
    });
    pendingOrderId = pendingOrder.id;
  });

  test.afterAll(async () => {
    try {
      if (pendingOrderId) {
        await prisma.order.deleteMany({ where: { id: pendingOrderId } });
      }
      if (limitedProductId) {
        await prisma.product.deleteMany({ where: { id: limitedProductId } });
      }
      await prisma.user.deleteMany({
        where: { email: { in: [customer.email, admin.email] } },
      });
    } finally {
      await apiContext?.dispose();
      await prisma.$disconnect();
    }
  });

  test('1. AdminProducts modal locks close, cancel, save, and Escape while saving', async ({ page }) => {
    let notifySaveStarted: (() => void) | null = null;
    const saveStarted = new Promise<void>((resolve) => {
      notifySaveStarted = resolve;
    });
    let releaseSaveResponse: (() => void) | null = null;
    const saveResponseGate = new Promise<void>((resolve) => {
      releaseSaveResponse = resolve;
    });

    await page.route('**/api/admin/products', async (route) => {
      if (route.request().method() === 'POST') {
        notifySaveStarted?.();
        await saveResponseGate;
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'error', message: 'Simulated validation rejection.' }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/login');
    await page.getByLabel('Email address').fill(admin.email);
    await page.getByLabel('Password', { exact: true }).fill(admin.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto('/admin/products');

    await page.getByRole('button', { name: /Add product/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-describedby', 'product-form-description');

    await dialog.getByLabel('Product name').fill('Modal Lock QA Product');
    await dialog.getByLabel('Category').fill('Electronics');
    await dialog.getByLabel('Price', { exact: true }).fill('1500');
    await dialog.getByLabel('Stock quantity').fill('5');
    await dialog.getByLabel('Image URL').fill('https://images.unsplash.com/photo-1505740420928-5e560c06d30e');
    await dialog.getByLabel('Description').fill('Testing mutation locking in admin product modal');

    await dialog.getByRole('button', { name: 'Create product' }).click();
    await saveStarted;

    await expect(dialog).toHaveAttribute('aria-busy', 'true');
    await expect(dialog.getByRole('button', { name: 'Close product form' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Saving...' })).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();

    releaseSaveResponse?.();
    await expect(dialog.getByRole('alert')).toContainText('Simulated validation rejection.');

    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('2. AdminOrders status modal disables select and controls while update is loading', async ({ page }) => {
    let notifyPatchStarted: (() => void) | null = null;
    const patchStarted = new Promise<void>((resolve) => {
      notifyPatchStarted = resolve;
    });
    let releasePatchResponse: (() => void) | null = null;
    const patchResponseGate = new Promise<void>((resolve) => {
      releasePatchResponse = resolve;
    });

    await page.route('**/api/admin/orders/*/status', async (route) => {
      notifyPatchStarted?.();
      await patchResponseGate;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', message: 'Simulated status conflict.' }),
      });
    });

    await page.goto('/login');
    await page.getByLabel('Email address').fill(admin.email);
    await page.getByLabel('Password', { exact: true }).fill(admin.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto('/admin/orders');

    const row = page.locator('tr', { hasText: `#${pendingOrderNumber}` });
    await row.getByRole('button', { name: 'Update' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-describedby', 'order-status-description');

    await dialog.locator('button[type="submit"]').click();
    await patchStarted;

    await expect(dialog).toHaveAttribute('aria-busy', 'true');
    await expect(dialog.locator('select')).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Close status confirmation' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Go back' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Updating...' })).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();

    releasePatchResponse?.();
    await expect(dialog.getByRole('alert')).toContainText('Simulated status conflict.');
  });

  test('3. Checkout dismissal calls POST /sync and recovers confirmed orders cleanly', async ({ page }) => {
    const mockOrderNumber = `NC-MOCK-${suffix.slice(0, 8).toUpperCase()}`;
    let syncCalls = 0;
    let statusGetCalls = 0;

    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).Razorpay = class MockRazorpay {
        private readonly ondismiss?: () => void;
        constructor(options: { modal?: { ondismiss?: () => void } }) {
          this.ondismiss = options.modal?.ondismiss;
        }
        on() {}
        open() {
          window.setTimeout(() => this.ondismiss?.(), 50);
        }
      };
    });

    await page.route('https://checkout.razorpay.com/**', (route) => route.abort());
    await page.route(/\/api\/cart\/?$/, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              items: [
                {
                  id: 1,
                  productId: limitedProductId,
                  quantity: 1,
                  product: {
                    id: limitedProductId,
                    name: 'Checkout Recovery QA Item',
                    description: 'Temporary item for checkout recovery test',
                    price: 1999,
                    originalPrice: null,
                    imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e',
                    category: 'Electronics',
                    stock: 5,
                    rating: 4.5,
                  },
                },
              ],
            },
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.route('**/api/payments/order', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            keyId: 'rzp_test_mock_key',
            razorpayOrderId: 'order_mock_checkout',
            orderNumber: mockOrderNumber,
            amount: 209800,
            currency: 'INR',
            expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
            subtotal: 1999,
            deliveryFee: 99,
            total: 2098,
            items: [{ name: 'Checkout Recovery QA Item', quantity: 1, price: 1999 }],
          },
        }),
      });
    });
    await page.route(`**/api/payments/${mockOrderNumber}/status`, async (route) => {
      statusGetCalls += 1;
      await route.fulfill({ status: 500, body: '{}' });
    });
    await page.route(`**/api/payments/${mockOrderNumber}/sync`, async (route) => {
      expect(route.request().method()).toBe('POST');
      syncCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            orderNumber: mockOrderNumber,
            orderStatus: 'CONFIRMED',
            paymentStatus: 'CAPTURED',
            paymentProvider: 'RAZORPAY',
            paymentId: 'pay_mock_recovered',
            failureDescription: null,
          },
        }),
      });
    });
    await page.route(/\/api\/orders\/?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: [
            {
              id: 99999,
              orderNumber: mockOrderNumber,
              subtotal: 1999,
              deliveryFee: 99,
              total: 2098,
              status: 'CONFIRMED',
              customerName: customer.name,
              email: customer.email,
              phone: '9876543210',
              address: '123 QA Street',
              city: 'Bengaluru',
              state: 'Karnataka',
              pincode: '560001',
              createdAt: new Date().toISOString(),
              items: [
                {
                  id: 1,
                  productId: limitedProductId,
                  productName: 'Checkout Recovery QA Item',
                  quantity: 1,
                  price: 1999,
                  product: {
                    id: limitedProductId,
                    name: 'Checkout Recovery QA Item',
                    imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e',
                    category: 'Electronics',
                  },
                },
              ],
              payment: {
                status: 'CAPTURED',
                razorpayOrderId: 'order_mock_checkout',
                razorpayPaymentId: 'pay_mock_recovered',
                currency: 'INR',
                paidAt: new Date().toISOString(),
                failureCode: null,
                failureDescription: null,
              },
            },
          ],
        }),
      });
    });

    await page.goto('/login');
    await page.getByLabel('Email address').fill(customer.email);
    await page.getByLabel('Password', { exact: true }).fill(customer.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto('/checkout');

    await page.getByLabel('Full Name').fill(customer.name);
    await page.getByLabel('Email Address').fill(customer.email);
    await page.getByLabel('Phone Number (Indian 10-digit)').fill('9876543210');
    await page.getByLabel('House / Apartment Address').fill('123 QA Street');
    await page.getByLabel('City').fill('Bengaluru');
    await page.getByLabel('State').fill('Karnataka');
    await page.getByLabel('PIN Code').fill('560001');

    await page.getByRole('button', { name: /Pay/i }).click();

    await expect(page).toHaveURL(new RegExp(`/order-success\\?order=${mockOrderNumber}`));
    await expect(page.getByText(mockOrderNumber)).toBeVisible();
    expect(syncCalls).toBe(1);
    expect(statusGetCalls).toBe(0);
  });

  test('4. Five concurrent purchase attempts against stock=2 never oversell', async () => {
    const attemptPurchase = () =>
      runWithConflictRetry(
        () =>
          prisma.$transaction(
            async (tx: typeof prisma) => {
              const updated = await tx.product.updateMany({
                where: { id: limitedProductId, stock: { gte: 1 } },
                data: { stock: { decrement: 1 } },
              });
              if (updated.count !== 1) {
                throw new Error('INSUFFICIENT_STOCK');
              }
              return true;
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
          ),
        5
      );

    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () => attemptPurchase())
    );

    const succeeded = outcomes.filter((item) => item.status === 'fulfilled').length;
    const failed = outcomes.filter((item) => item.status === 'rejected').length;

    expect(succeeded).toBe(2);
    expect(failed).toBe(3);

    const finalProduct = await prisma.product.findUnique({ where: { id: limitedProductId } });
    expect(finalProduct?.stock).toBe(0);
  });

  test('5. Checkout and admin pages remain usable without horizontal overflow on mobile (390x844)', async ({ browser }) => {
    const customerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const adminContext = await browser.newContext({ viewport: { width: 390, height: 844 } });

    try {
      const customerPage = await customerContext.newPage();
      await customerPage.goto('/login');
      await customerPage.getByLabel('Email address').fill(customer.email);
      await customerPage.getByLabel('Password', { exact: true }).fill(customer.password);
      await customerPage.getByRole('button', { name: 'Sign in' }).click();
      await expect(customerPage).not.toHaveURL(/\/login$/);
      await customerPage.goto('/checkout');
      await expect(customerPage.getByRole('heading').first()).toBeVisible();
      const checkoutOverflow = await customerPage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
      );
      expect(checkoutOverflow).toBe(true);

      const adminPage = await adminContext.newPage();
      await adminPage.goto('/login');
      await adminPage.getByLabel('Email address').fill(admin.email);
      await adminPage.getByLabel('Password', { exact: true }).fill(admin.password);
      await adminPage.getByRole('button', { name: 'Sign in' }).click();
      await expect(adminPage).not.toHaveURL(/\/login$/);
      await adminPage.goto('/admin/products');
      await expect(adminPage.getByRole('heading', { name: 'Product management' })).toBeVisible();
      const productsOverflow = await adminPage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
      );
      expect(productsOverflow).toBe(true);

      await adminPage.goto('/admin/orders');
      await expect(adminPage.getByRole('heading', { name: 'Order management' })).toBeVisible();
      const ordersOverflow = await adminPage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
      );
      expect(ordersOverflow).toBe(true);
    } finally {
      await customerContext.close();
      await adminContext.close();
    }
  });
});
