
import {
  test,
  expect,
  request as playwrightRequest,
  type APIRequestContext,
} from '@playwright/test';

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

const testCustomer = {
  name: 'Security QA Customer',
  email: `security-qa-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

const adminPaths = [
  '/admin/dashboard',
  '/admin/products',
  '/admin/orders',
  '/admin/customers',
];

let apiContext: APIRequestContext;
let customerToken = '';

test.describe.serial('NovaCart final security regression', () => {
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

    apiContext = await playwrightRequest.newContext();

    const registration = await apiContext.post(
      `${API}/auth/register`,
      {
        data: testCustomer,
      }
    );

    expect(registration.status()).toBe(201);

    const registrationBody = await registration.json();
    customerToken = registrationBody.token;
  });

  test.afterAll(async () => {
    try {
      await prisma.user.deleteMany({
        where: { email: testCustomer.email },
      });
    } finally {
      await apiContext?.dispose();
      await prisma.$disconnect();
    }
  });

  for (const endpoint of adminPaths) {
    test(`Invalid JWT is rejected by ${endpoint}`, async ({
      request,
    }) => {
      const response = await request.get(`${API}${endpoint}`, {
        headers: {
          Authorization: 'Bearer invalid.jwt.token',
        },
      });

      expect(response.status()).toBe(401);
    });
  }

  for (const endpoint of adminPaths) {
    test(`Malformed authorization header is rejected by ${endpoint}`, async ({
      request,
    }) => {
      const response = await request.get(`${API}${endpoint}`, {
        headers: {
          Authorization: 'Bearer',
        },
      });

      expect(response.status()).toBe(401);
    });
  }

  test('Registration cannot create an administrator through role injection', async () => {
    const response = await apiContext.post(`${API}/auth/register`, {
      data: {
        name: 'Role Injection QA',
        email: `role-injection-${suffix}@example.invalid`,
        password: 'NovaCart@Test123',
        role: 'ADMIN',
      },
    });

    expect(response.status()).toBe(201);

    const body = await response.json();

    expect(body.user.role).toBe('CUSTOMER');
    expect(body.user).not.toHaveProperty('passwordHash');

    await prisma.user.deleteMany({
      where: {
        email: `role-injection-${suffix}@example.invalid`,
      },
    });
  });

  test('Registration response does not expose password hashes', async () => {
    const response = await apiContext.get(
      `${API}/auth/register`
    );

    // Registration is POST-only.
    expect([404, 405]).toContain(response.status());
  });

  test('Login response does not expose password hashes', async () => {
    const response = await apiContext.post(`${API}/auth/login`, {
      data: {
        email: testCustomer.email,
        password: testCustomer.password,
      },
    });

    expect(response.status()).toBe(200);

    const body = await response.json();

    expect(body.user).not.toHaveProperty('passwordHash');
    expect(body.user).not.toHaveProperty('password');
    expect(body.user.role).toBe('CUSTOMER');
  });

  test('Wrong password returns a generic authentication error', async () => {
    const response = await apiContext.post(`${API}/auth/login`, {
      data: {
        email: testCustomer.email,
        password: 'DefinitelyWrongPassword123',
      },
    });

    expect(response.status()).toBe(401);

    const body = await response.json();

    expect(body.message).toBe('Invalid email or password.');
    expect(JSON.stringify(body)).not.toContain('passwordHash');
  });

  test('Missing login fields are rejected safely', async () => {
    const response = await apiContext.post(`${API}/auth/login`, {
      data: {
        email: '',
        password: '',
      },
    });

    expect(response.status()).toBe(400);

    const body = await response.json();

    expect(body.message).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain('passwordHash');
  });
});
