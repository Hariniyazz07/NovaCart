import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_PRODUCTION_JWT_SECRET_LENGTH,
  validateJwtSecret,
  validateRazorpayConfig,
} from '../../src/envValidation';

describe('envValidation', () => {
  it('enforces JWT_SECRET presence and minimum 32 chars in production', () => {
    assert.equal(MIN_PRODUCTION_JWT_SECRET_LENGTH, 32);
    assert.equal(validateJwtSecret(undefined, 'production').valid, false);
    assert.equal(validateJwtSecret('   ', 'production').valid, false);

    const shortSecret = 'too-short-unit-secret';
    const shortResult = validateJwtSecret(shortSecret, 'production');
    assert.equal(shortResult.valid, false);
    assert.match(shortResult.reason ?? '', /32/);
    assert.equal((shortResult.reason ?? '').includes(shortSecret), false);

    assert.equal(validateJwtSecret('a'.repeat(32), 'production').valid, true);
    assert.equal(validateJwtSecret(shortSecret, 'development').valid, true);
    assert.equal(validateJwtSecret(shortSecret, 'test').valid, true);
  });

  it('allows unconfigured optional Razorpay mode when both key and secret are unset', () => {
    const result = validateRazorpayConfig({
      keyId: '  ',
      keySecret: '',
      webhookSecret: '  dummy_wh  ',
    });
    assert.equal(result.valid, true);
    assert.equal(result.configured, false);
    assert.equal(result.webhookSecret, 'dummy_wh');
    assert.deepEqual(result.missing, ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET']);
  });

  it('trims valid Test Mode credentials and rejects live or partial configs without leaking values', () => {
    const valid = validateRazorpayConfig({
      keyId: '  rzp_test_unit_key  ',
      keySecret: '  dummy_test_secret  ',
      webhookSecret: '  dummy_webhook  ',
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.configured, true);
    assert.equal(valid.keyId, 'rzp_test_unit_key');
    assert.equal(valid.keySecret, 'dummy_test_secret');
    assert.equal(valid.webhookSecret, 'dummy_webhook');

    const liveKey = 'rzp_live_blocked_unit';
    const secret = 'dummy_secret_never_leak';
    const live = validateRazorpayConfig({ keyId: liveKey, keySecret: secret });
    assert.equal(live.valid, false);
    assert.equal((live.reason ?? '').includes(liveKey), false);
    assert.equal((live.reason ?? '').includes(secret), false);

    const keyOnly = validateRazorpayConfig({ keyId: 'rzp_test_unit_key', keySecret: '' });
    assert.equal(keyOnly.valid, false);

    const secretOnly = validateRazorpayConfig({ keyId: '', keySecret: secret });
    assert.equal(secretOnly.valid, false);
    assert.equal((secretOnly.reason ?? '').includes(secret), false);
  });
});
