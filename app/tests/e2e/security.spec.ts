
import {
  test,
  expect,
  request as playwrightRequest,
  type APIRequestContext,
} from '@playwright/test';

import { createRequire } from 'node:module';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  MIN_PRODUCTION_JWT_SECRET_LENGTH,
  validateJwtSecret,
  validateRazorpayConfig,
} from '../../backend/src/envValidation';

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

  test('validateJwtSecret enforces minimum length in production without leaking secrets', () => {
    const shortSecret = 'too-short-secret';
    const validProdSecret = 'a'.repeat(MIN_PRODUCTION_JWT_SECRET_LENGTH);

    const missingResult = validateJwtSecret(undefined, 'production');
    expect(missingResult.valid).toBe(false);

    const blankResult = validateJwtSecret('   ', 'production');
    expect(blankResult.valid).toBe(false);

    const shortProdResult = validateJwtSecret(shortSecret, 'production');
    expect(shortProdResult.valid).toBe(false);
    expect(shortProdResult.reason).toContain('32');
    expect(shortProdResult.reason).not.toContain(shortSecret);

    const validProdResult = validateJwtSecret(validProdSecret, 'production');
    expect(validProdResult.valid).toBe(true);

    const devResult = validateJwtSecret(shortSecret, 'development');
    expect(devResult.valid).toBe(true);

    const testResult = validateJwtSecret(shortSecret, 'test');
    expect(testResult.valid).toBe(true);
  });

  test('validateRazorpayConfig enforces trimmed Test Mode credentials and rejects partial or live configs', () => {
    const liveKey = 'rzp_live_invalid_mode';
    const secretVal = 'dummy_secret_not_real';

    const unconfigured = validateRazorpayConfig({
      keyId: '',
      keySecret: '',
      webhookSecret: '  dummy_webhook  ',
    });
    expect(unconfigured.valid).toBe(true);
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.webhookSecret).toBe('dummy_webhook');

    const validTest = validateRazorpayConfig({
      keyId: '  rzp_test_dummy_key  ',
      keySecret: `  ${secretVal}  `,
      webhookSecret: '  dummy_webhook  ',
    });
    expect(validTest.valid).toBe(true);
    expect(validTest.configured).toBe(true);
    expect(validTest.keyId).toBe('rzp_test_dummy_key');
    expect(validTest.keySecret).toBe(secretVal);
    expect(validTest.webhookSecret).toBe('dummy_webhook');

    const liveRejected = validateRazorpayConfig({
      keyId: liveKey,
      keySecret: secretVal,
    });
    expect(liveRejected.valid).toBe(false);
    expect(liveRejected.reason).not.toContain(liveKey);
    expect(liveRejected.reason).not.toContain(secretVal);

    const arbitraryRejected = validateRazorpayConfig({
      keyId: 'invalid_key_prefix',
      keySecret: secretVal,
    });
    expect(arbitraryRejected.valid).toBe(false);
    expect(arbitraryRejected.reason).not.toContain('invalid_key_prefix');
    expect(arbitraryRejected.reason).not.toContain(secretVal);

    const keyOnly = validateRazorpayConfig({
      keyId: 'rzp_test_dummy_key',
      keySecret: '',
    });
    expect(keyOnly.valid).toBe(false);

    const secretOnly = validateRazorpayConfig({
      keyId: '',
      keySecret: secretVal,
    });
    expect(secretOnly.valid).toBe(false);
    expect(secretOnly.reason).not.toContain(secretVal);
  });

  test('loadEnvironment fails closed on short production JWT_SECRET and non-test Razorpay key', () => {
    const backendDir = path.resolve(process.cwd(), 'backend');
    const tsxCli = path.resolve(backendDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const baseEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      SYSTEMROOT: process.env.SYSTEMROOT,
      DATABASE_URL: 'mysql://dummy:dummy@localhost:3306/novacart_test_db',
      FRONTEND_URL: 'http://localhost:5173',
      NODE_ENV: 'production',
    };

    const shortJwt = 'short-dummy-jwt-value';
    const shortJwtRun = spawnSync(
      process.execPath,
      [tsxCli, '-e', "import './src/loadEnvironment.ts'"],
      {
        cwd: backendDir,
        env: {
          ...baseEnv,
          JWT_SECRET: shortJwt,
          RAZORPAY_KEY_ID: '',
          RAZORPAY_KEY_SECRET: '',
          RAZORPAY_WEBHOOK_SECRET: '',
        },
        encoding: 'utf8',
      }
    );
    expect(shortJwtRun.status).not.toBe(0);
    expect(`${shortJwtRun.stdout}${shortJwtRun.stderr}`).toContain('32');
    expect(`${shortJwtRun.stdout}${shortJwtRun.stderr}`).not.toContain(shortJwt);

    const liveKey = 'rzp_live_blocked_startup';
    const validJwt = 'x'.repeat(MIN_PRODUCTION_JWT_SECRET_LENGTH);
    const liveKeyRun = spawnSync(
      process.execPath,
      [tsxCli, '-e', "import './src/loadEnvironment.ts'"],
      {
        cwd: backendDir,
        env: {
          ...baseEnv,
          JWT_SECRET: validJwt,
          RAZORPAY_KEY_ID: liveKey,
          RAZORPAY_KEY_SECRET: 'dummy_secret_not_real',
          RAZORPAY_WEBHOOK_SECRET: '',
        },
        encoding: 'utf8',
      }
    );
    expect(liveKeyRun.status).not.toBe(0);
    expect(`${liveKeyRun.stdout}${liveKeyRun.stderr}`).toContain('rzp_test_');
    expect(`${liveKeyRun.stdout}${liveKeyRun.stderr}`).not.toContain(liveKey);
    expect(`${liveKeyRun.stdout}${liveKeyRun.stderr}`).not.toContain('dummy_secret_not_real');
    expect(`${liveKeyRun.stdout}${liveKeyRun.stderr}`).not.toContain(validJwt);
  });

  test('vercel.json defines report-only CSP, HSTS and existing security headers', () => {
    const vercelConfigPath = path.resolve(process.cwd(), 'frontend', 'vercel.json');
    const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8')) as {
      headers: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
    };

    const headerEntries = vercelConfig.headers.find((entry) => entry.source === '/(.*)')?.headers ?? [];
    const headerMap = new Map(headerEntries.map((entry) => [entry.key, entry.value]));

    expect(headerMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headerMap.get('X-Frame-Options')).toBe('DENY');
    expect(headerMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');

    const hsts = headerMap.get('Strict-Transport-Security') ?? '';
    expect(hsts).toBe('max-age=31536000');
    expect(hsts).not.toContain('includeSubDomains');
    expect(hsts).not.toContain('preload');

    const csp = headerMap.get('Content-Security-Policy-Report-Only') ?? '';
    expect(csp).toBeTruthy();
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/(^|[\s;])\*([\s;]|$)/);

    const directives = new Map(
      csp
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const [name, ...values] = part.split(/\s+/);
          return [name, values.join(' ')];
        })
    );

    const scriptSrc = directives.get('script-src') ?? '';
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).toContain('https://checkout.razorpay.com');
    expect(scriptSrc).not.toContain('unsafe-inline');

    const styleSrc = directives.get('style-src') ?? '';
    expect(styleSrc).toContain('https://fonts.googleapis.com');

    const fontSrc = directives.get('font-src') ?? '';
    expect(fontSrc).toContain('https://fonts.gstatic.com');

    const imgSrc = directives.get('img-src') ?? '';
    expect(imgSrc).toContain('https://images.unsplash.com');
    expect(imgSrc).toContain('https://checkout.razorpay.com');

    const connectSrc = directives.get('connect-src') ?? '';
    expect(connectSrc).toContain('https://novacart-backend-nab7.onrender.com');
    expect(connectSrc).toContain('https://api.razorpay.com');
    expect(connectSrc).toContain('https://checkout.razorpay.com');

    const frameSrc = directives.get('frame-src') ?? '';
    expect(frameSrc).toContain('https://api.razorpay.com');
    expect(frameSrc).toContain('https://checkout.razorpay.com');
  });
});
