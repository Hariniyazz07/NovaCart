import { config } from 'dotenv';
import { resolve } from 'node:path';
import {
  validateJwtSecret,
  validateRazorpayConfig,
} from './envValidation';

config({ path: resolve(__dirname, '../.env'), quiet: true });

const REQUIRED_ENV_VARS = ['DATABASE_URL', 'JWT_SECRET', 'FRONTEND_URL'] as const;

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

const jwtValidation = validateJwtSecret(process.env.JWT_SECRET);
if (!jwtValidation.valid) {
  console.error(jwtValidation.reason);
  process.exit(1);
}

const razorpayValidation = validateRazorpayConfig();
if (!razorpayValidation.valid) {
  console.error(`Invalid Razorpay configuration: ${razorpayValidation.reason}`);
  process.exit(1);
}

if (razorpayValidation.missing.length > 0) {
  console.warn(
    `Warning: Razorpay environment variables not set: ${razorpayValidation.missing.join(', ')}. `
      + 'Payment endpoints will be unavailable until they are configured.'
  );
}
