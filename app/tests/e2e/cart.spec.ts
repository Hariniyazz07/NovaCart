
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';

const API = 'http://localhost:5000/api';

const backendRequire = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);

const { PrismaClient } = backendRequire('@prisma/client');
const prisma = new PrismaClient();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const customerA = {
  name: 'Cart QA Customer A',
  email: `cart-a-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

const customerB = {
  name: 'Cart QA Customer B',
  email: `cart-b-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

let tokenA = '';
let tokenB = '';
let productId = 0;

test.describe.serial('NovaCart cart security and isolation', () => {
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

    // Create a dedicated product fixture in the test database.
    const product = await prisma.product.create({
      data: {
        name: `Cart QA Product ${suffix}`,
        description: 'Temporary product for automated cart tests.',
        price: 499,
        originalPrice: 599,
        imageUrl: 'https://example.invalid/cart-qa-product.jpg',
        category: 'QA Testing',
        stock: 10,
        rating: 4.5,
      },
    });

    productId = product.id;

    const [registerA, registerB] = await Promise.all([
      request.post(`${API}/auth/register`, { data: customerA }),
      request.post(`${API}/auth/register`, { data: customerB }),
    ]);

    expect(registerA.status()).toBe(201);
    expect(registerB.status()).toBe(201);

    tokenA = (await registerA.json()).token;
    tokenB = (await registerB.json()).token;
  });

  test.afterAll(async () => {
    try {
      if (productId) {
        await prisma.cartItem.deleteMany({
          where: { productId },
        });

        await prisma.product.deleteMany({
          where: { id: productId },
        });
      }

      await prisma.user.deleteMany({
        where: {
          email: { in: [customerA.email, customerB.email] },
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  test('1. Customer A can access their own cart', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    expect(response.status()).toBe(200);
  });

  test('2. Customer B can access their own cart', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });

    expect(response.status()).toBe(200);
  });

  test('3. Customer A can add an available product', async ({ request }) => {
    const response = await request.post(`${API}/cart/items`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        productId,
        quantity: 1,
      },
    });

    expect(response.status()).toBe(200);
  });

  test('4. Customer A can see the product in their cart', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    expect(response.status()).toBe(200);

    const body = await response.json();

    expect(body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ productId }),
      ])
    );
  });

  test('5. Customer B cannot see Customer A cart items', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });

    expect(response.status()).toBe(200);

    const body = await response.json();

    expect(body.data.items).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ productId }),
      ])
    );
  });

  test('6. Unauthenticated users cannot add products to a cart', async ({ request }) => {
    const response = await request.post(`${API}/cart/items`, {
      data: {
        productId,
        quantity: 1,
      },
    });

    expect(response.status()).toBe(401);
  });
});
