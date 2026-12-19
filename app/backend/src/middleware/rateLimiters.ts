import { rateLimit } from 'express-rate-limit';

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw.trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function parseTrustProxySetting(
  raw: string | undefined,
  nodeEnv = process.env.NODE_ENV
): number | false {
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw.trim());
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 5) {
      return parsed === 0 ? false : parsed;
    }
  }
  return nodeEnv === 'production' ? 1 : false;
}

export function createApiLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        status: 'error',
        message: options.message,
      });
    },
  });
}

export const loginLimiter = createApiLimiter({
  windowMs: 15 * 60_000,
  max: parsePositiveInt(process.env.RATE_LIMIT_LOGIN_MAX, 15),
  message: 'Too many login attempts. Please wait a few minutes and try again.',
});

export const registerLimiter = createApiLimiter({
  windowMs: 60 * 60_000,
  max: parsePositiveInt(process.env.RATE_LIMIT_REGISTER_MAX, 10),
  message: 'Too many registration attempts. Please try again later.',
});

export const paymentOrderLimiter = createApiLimiter({
  windowMs: 15 * 60_000,
  max: parsePositiveInt(process.env.RATE_LIMIT_PAYMENT_ORDER_MAX, 15),
  message: 'Too many checkout requests. Please wait a moment and try again.',
});

export const paymentVerifyLimiter = createApiLimiter({
  windowMs: 15 * 60_000,
  max: parsePositiveInt(process.env.RATE_LIMIT_PAYMENT_VERIFY_MAX, 25),
  message: 'Too many payment verification requests. Please wait a moment and check your orders.',
});

export const paymentStatusLimiter = createApiLimiter({
  windowMs: 5 * 60_000,
  max: parsePositiveInt(process.env.RATE_LIMIT_PAYMENT_STATUS_MAX, 40),
  message: 'Too many payment status checks. Please wait a moment and try again.',
});

export const paymentWebhookLimiter = createApiLimiter({
  windowMs: 60_000,
  max: parsePositiveInt(process.env.RATE_LIMIT_PAYMENT_WEBHOOK_MAX, 300),
  message: 'Webhook rate limit reached. Please retry shortly.',
});
