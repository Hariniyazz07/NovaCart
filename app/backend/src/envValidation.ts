export const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;

export interface JwtSecretValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateJwtSecret(
  rawSecret: string | undefined,
  nodeEnv = process.env.NODE_ENV
): JwtSecretValidationResult {
  const trimmed = rawSecret?.trim() ?? '';
  if (!trimmed) {
    return {
      valid: false,
      reason: 'JWT_SECRET is missing or empty.',
    };
  }

  if (
    nodeEnv === 'production' &&
    trimmed.length < MIN_PRODUCTION_JWT_SECRET_LENGTH
  ) {
    return {
      valid: false,
      reason: `JWT_SECRET must contain at least ${MIN_PRODUCTION_JWT_SECRET_LENGTH} characters in production.`,
    };
  }

  return { valid: true };
}

export interface RazorpayConfigInput {
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
}

export interface RazorpayConfigValidationResult {
  configured: boolean;
  valid: boolean;
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
  missing: string[];
  reason?: string;
}

export function validateRazorpayConfig(
  input: RazorpayConfigInput = {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
  }
): RazorpayConfigValidationResult {
  const keyId = input.keyId?.trim() ?? '';
  const keySecret = input.keySecret?.trim() ?? '';
  const webhookSecret = input.webhookSecret?.trim() ?? '';

  const missing: string[] = [];
  if (!keyId) missing.push('RAZORPAY_KEY_ID');
  if (!keySecret) missing.push('RAZORPAY_KEY_SECRET');
  if (!webhookSecret) missing.push('RAZORPAY_WEBHOOK_SECRET');

  // Preserve optional unconfigured mode when neither API key nor secret is provided.
  if (!keyId && !keySecret) {
    return {
      configured: false,
      valid: true,
      ...(webhookSecret ? { webhookSecret } : {}),
      missing,
    };
  }

  if (!keyId) {
    return {
      configured: false,
      valid: false,
      ...(webhookSecret ? { webhookSecret } : {}),
      missing,
      reason: 'RAZORPAY_KEY_ID is missing while RAZORPAY_KEY_SECRET is set.',
    };
  }

  if (!keyId.startsWith('rzp_test_')) {
    return {
      configured: true,
      valid: false,
      missing,
      reason:
        'Only Razorpay Test Mode keys (starting with rzp_test_) are permitted. Non-test credentials are rejected.',
    };
  }

  if (!keySecret) {
    return {
      configured: false,
      valid: false,
      keyId,
      ...(webhookSecret ? { webhookSecret } : {}),
      missing,
      reason: 'RAZORPAY_KEY_SECRET is missing while RAZORPAY_KEY_ID is set.',
    };
  }

  return {
    configured: true,
    valid: true,
    keyId,
    keySecret,
    ...(webhookSecret ? { webhookSecret } : {}),
    missing,
  };
}
