import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(__dirname, '../.env'), quiet: true });

const REQUIRED_ENV_VARS = ['DATABASE_URL', 'JWT_SECRET', 'FRONTEND_URL'] as const;
const RAZORPAY_ENV_VARS = [
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
] as const;

const missingRequired = REQUIRED_ENV_VARS.filter(
  (name) => !process.env[name] || process.env[name]!.trim() === ''
);

if (missingRequired.length > 0) {
  console.error(
    `Missing required environment variables: ${missingRequired.join(', ')}. `
      + 'Set them before starting the server.'
  );
  process.exit(1);
}

const missingRazorpay = RAZORPAY_ENV_VARS.filter(
  (name) => !process.env[name] || process.env[name]!.trim() === ''
);

if (missingRazorpay.length > 0) {
  console.warn(
    `Warning: Razorpay environment variables not set: ${missingRazorpay.join(', ')}. `
      + 'Payment endpoints will be unavailable until they are configured.'
  );
}
