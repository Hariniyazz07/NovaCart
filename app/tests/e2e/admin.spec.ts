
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

const customer = {
  name: 'Admin QA Customer',
  email: `admin-customer-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

const admin = {
  name: 'Admin QA Account',
  email: `admin-account-${suffix}@example.invalid`,
  password: 'NovaCart@Test123',
};

const adminEndpoints = [
  { name: 'dashboard', path: '/admin/dashboard' },
  { name: 'products', path: '/admin/products' },
  { name: 'orders', path: '/admin/orders' },
  { name: 'customers', path: '/admin/customers' },
];

let apiContext: APIRequestContext;
let customerToken = '';
let adminToken = '';

test.describe.serial('NovaCart admin API security', () => {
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

    const [customerResponse, adminResponse] = await Promise.all([
      apiContext.post(`${API}/auth/register`, {
        data: customer,
      }),
      apiContext.post(`${API}/auth/register`, {
        data: admin,
      }),
    ]);

    expect(customerResponse.status()).toBe(201);
    expect(adminResponse.status()).toBe(201);

    customerToken = (await customerResponse.json()).token;

    // Promote only this temporary test account.
    await prisma.user.update({
      where: { email: admin.email },
      data: { role: 'ADMIN' },
    });

    const adminLogin = await apiContext.post(`${API}/auth/login`, {
      data: {
        email: admin.email,
        password: admin.password,
      },
    });

    expect(adminLogin.status()).toBe(200);
    adminToken = (await adminLogin.json()).token;
  });

  test.afterAll(async () => {
    try {
      await prisma.user.deleteMany({
        where: {
          email: {
            in: [customer.email, admin.email],
          },
        },
      });
    } finally {
      await apiContext?.dispose();
      await prisma.$disconnect();
    }
  });

  for (const endpoint of adminEndpoints) {
    test(`Unauthenticated access to ${endpoint.name} is rejected`, async ({
      request,
    }) => {
      const response = await request.get(`${API}${endpoint.path}`);

      expect(response.status()).toBe(401);
    });
  }

  for (const endpoint of adminEndpoints) {
    test(`Customer access to ${endpoint.name} is forbidden`, async ({
      request,
    }) => {
      const response = await request.get(`${API}${endpoint.path}`, {
        headers: {
          Authorization: `Bearer ${customerToken}`,
        },
      });

      expect(response.status()).toBe(403);
    });
  }

  for (const endpoint of adminEndpoints) {
    test(`Admin can access ${endpoint.name}`, async ({ request }) => {
      const response = await request.get(`${API}${endpoint.path}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });

      expect(response.status()).toBe(200);
    });
  }
});
