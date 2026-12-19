type ErrorRecord = Record<string, unknown>;

export interface SafeErrorDiagnostics {
  errorName: string;
  message: string;
  errorCode: string | null;
  clientVersion: string | null;
  metadata: Record<string, string>;
}

function asRecord(value: unknown): ErrorRecord | null {
  return value !== null && typeof value === 'object'
    ? value as ErrorRecord
    : null;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function redactSensitiveText(value: string): string {
  let safeValue = value;
  const secrets = Array.from(
    new Set(
      [
        process.env.DATABASE_URL,
        process.env.JWT_SECRET,
        process.env.RAZORPAY_KEY_ID,
        process.env.RAZORPAY_KEY_SECRET,
        process.env.RAZORPAY_WEBHOOK_SECRET,
      ]
        .flatMap((secret) => (secret ? [secret, secret.trim()] : []))
        .filter((secret): secret is string => Boolean(secret))
    )
  ).sort((left, right) => right.length - left.length);

  for (const secret of secrets) {
    safeValue = safeValue.split(secret).join('[REDACTED]');
  }

  return safeValue
    .replace(
      /\b(?:mysql|postgres(?:ql)?|mariadb|mongodb(?:\+srv)?|sqlserver):\/\/[^\s"'<>]+/gi,
      '[DATABASE_URL_REDACTED]'
    )
    .replace(
      /\b(password|passwd|pwd|database_url|jwt_secret|razorpay_key_id|razorpay_key_secret|razorpay_webhook_secret)\b\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1=[REDACTED]'
    )
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, '$1 [REDACTED]')
    .replace(
      /(["']?(?:authorization|x-razorpay-signature)["']?\s*[:=]\s*["']?)[^"'\s,;}]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\+?\d[\d ()-]{7,}\d/g, '[REDACTED_NUMBER]');
}

export function getSafeErrorDiagnostics(error: unknown): SafeErrorDiagnostics {
  const root = asRecord(error);
  const meta = asRecord(root?.meta);
  const cause = asRecord(root?.cause);
  const errorCode = readString(root?.errorCode) ?? readString(root?.code);
  const clientVersion = readString(root?.clientVersion);
  const metadata: Record<string, string> = {};

  for (const key of ['modelName', 'code']) {
    const value = readString(meta?.[key]);
    if (value) metadata[key] = redactSensitiveText(value);
  }

  const causeName = readString(cause?.name);
  if (causeName) metadata.causeName = redactSensitiveText(causeName);
  const causeCode = readString(cause?.code);
  if (causeCode) metadata.causeCode = redactSensitiveText(causeCode);

  return {
    errorName: error instanceof Error
      ? redactSensitiveText(error.name)
      : root
        ? 'Object'
        : typeof error,
    message: redactSensitiveText(
      readString(root?.message) ?? 'No error message provided.'
    ),
    errorCode: errorCode ? redactSensitiveText(errorCode) : null,
    clientVersion: clientVersion ? redactSensitiveText(clientVersion) : null,
    metadata,
  };
}
