
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';

const API = 'http://localhost:5000/api';

// Load Prisma and bcrypt from the existing backend installation.
const backendRequire = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);

const { PrismaClient } = backendRequire('@prisma/client');
const bcrypt = backendRequire('bcryptjs');
const prisma = new PrismaClient();

const testEmail =
  `qa-auth-${Date.now()}@example.invalid`;
const eightCharEmail =
  `qa-auth-8ch-${Date.now()}@example.invalid`;

const testPassword = 'NovaCart@Test123';

let customerToken = '';

test.describe.serial('NovaCart authentication security', () => {
  test.beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error('Test DATABASE_URL is missing.');
    }

    const databaseName = decodeURIComponent(
      new URL(databaseUrl).pathname.replace(/^\/+/, '')
    );

    if (databaseName !== 'novacart_test_db') {
      throw new Error('Refusing to run against a non-test database.');
    }
  });

  test.afterAll(async () => {
    try {
      await prisma.user.deleteMany({
        where: { email: { in: [testEmail, eightCharEmail] } },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  test('1. Rejects registration with missing fields', async ({ request }) => {
    const response = await request.post(`${API}/auth/register`, {
      data: {},
    });

    expect(response.status()).toBe(400);
  });

  test('2. Rejects passwords shorter than eight characters (including 7 chars)', async ({ request }) => {
    const response = await request.post(`${API}/auth/register`, {
      data: {
        name: 'QA Customer',
        email: testEmail,
        password: '1234567',
      },
    });

    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.message).toMatch(/8/);
  });

  test('2b. Accepts an eight-character customer password', async ({ request }) => {
    const response = await request.post(`${API}/auth/register`, {
      data: {
        name: 'QA Eight Char',
        email: eightCharEmail,
        password: 'Abcd1234',
      },
    });

    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body.user.role).toBe('CUSTOMER');
    expect(body.user).not.toHaveProperty('passwordHash');
  });

  test('3. Registers a customer and prevents ADMIN role injection', async ({ request }) => {
    const response = await request.post(`${API}/auth/register`, {
      data: {
        name: 'NovaCart QA Customer',
        email: `  ${testEmail.toUpperCase()}  `,
        password: testPassword,
        role: 'ADMIN',
      },
    });

    expect(response.status()).toBe(201);

    const body = await response.json();

    expect(body.status).toBe('success');
    expect(body.user.role).toBe('CUSTOMER');
    expect(body.user.email).toBe(testEmail);
    expect(body.token).toBeTruthy();

    expect(body.user).not.toHaveProperty('passwordHash');
    expect(body).not.toHaveProperty('passwordHash');

    customerToken = body.token;
  });

  test('4. Stores a bcrypt password hash, not the original password', async () => {
    const user = await prisma.user.findUnique({
      where: { email: testEmail },
      select: { passwordHash: true },
    });

    expect(user).not.toBeNull();
    expect(user!.passwordHash).not.toBe(testPassword);

    const passwordMatches = await bcrypt.compare(
      testPassword,
      user!.passwordHash
    );

    expect(passwordMatches).toBe(true);
  });

  test('5. Rejects duplicate registration regardless of email case', async ({ request }) => {
    const response = await request.post(`${API}/auth/register`, {
      data: {
        name: 'Duplicate Customer',
        email: testEmail.toUpperCase(),
        password: testPassword,
      },
    });

    expect(response.status()).toBe(409);
  });

  test('6. Rejects an incorrect login password', async ({ request }) => {
    const response = await request.post(`${API}/auth/login`, {
      data: {
        email: testEmail,
        password: 'WrongPassword123',
      },
    });

    expect(response.status()).toBe(401);
  });

  test('7. Allows login with normalized email', async ({ request }) => {
    const response = await request.post(`${API}/auth/login`, {
      data: {
        email: testEmail.toUpperCase(),
        password: testPassword,
      },
    });

    expect(response.status()).toBe(200);

    const body = await response.json();

    expect(body.status).toBe('success');
    expect(body.user.role).toBe('CUSTOMER');
    expect(body.user.email).toBe(testEmail);
    expect(body.token).toBeTruthy();
    expect(body.user).not.toHaveProperty('passwordHash');

    customerToken = body.token;
  });

  test('8. Allows an authenticated customer to access their cart', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: {
        Authorization: `Bearer ${customerToken}`,
      },
    });

    expect(response.status()).toBe(200);
  });

  test('9. Rejects requests without an authentication token', async ({ request }) => {
    const response = await request.get(`${API}/cart`);

    expect(response.status()).toBe(401);
  });

  test('10. Rejects an invalid authentication token', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: {
        Authorization: 'Bearer invalid.test.token',
      },
    });

    expect(response.status()).toBe(401);
  });

  test('11. Prevents customers from accessing admin dashboard', async ({ request }) => {
    const response = await request.get(`${API}/admin/dashboard`, {
      headers: {
        Authorization: `Bearer ${customerToken}`,
      },
    });

    expect(response.status()).toBe(403);
  });

  test('12. Rejects malformed bearer authorization', async ({ request }) => {
    const response = await request.get(`${API}/cart`, {
      headers: {
        Authorization: 'Bearer',
      },
    });

    expect(response.status()).toBe(401);
  });
});
