type ErrorRecord = Record<string, unknown>;

export interface PaymentCreationDiagnostics {
  stage: 'razorpay_order_creation';
  failureType:
    | 'authentication'
    | 'request_validation'
    | 'network_communication'
    | 'razorpay_order_creation';
  errorType: string;
  message: string;
  httpStatusCode: number | null;
  razorpayErrorCode: string | null;
  razorpayErrorDescription: string | null;
  networkErrorCode: string | null;
}

function asRecord(value: unknown): ErrorRecord | null {
  return value !== null && typeof value === 'object'
    ? value as ErrorRecord
    : null;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readStatusCode(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d{3}$/.test(value)
      ? Number(value)
      : null;
  return parsed !== null && Number.isInteger(parsed) && parsed >= 100 && parsed <= 599
    ? parsed
    : null;
}

function redactDiagnostic(value: string): string {
  let safeValue = value.slice(0, 500);
  const secrets = [
    process.env.RAZORPAY_KEY_ID,
    process.env.RAZORPAY_KEY_SECRET,
    process.env.RAZORPAY_WEBHOOK_SECRET,
  ]
    .filter((secret): secret is string => Boolean(secret))
    .sort((left, right) => right.length - left.length);

  for (const secret of secrets) {
    safeValue = safeValue.split(secret).join('[REDACTED]');
  }

  return safeValue
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, '$1 [REDACTED]')
    .replace(
      /(["']?(?:authorization|x-razorpay-signature)["']?\s*[:=]\s*["']?)[^"'\s,;}]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\+?\d[\d ()-]{7,}\d/g, '[REDACTED_NUMBER]');
}

function classifyFailure(
  statusCode: number | null,
  providerCode: string | null,
  networkCode: string | null
): PaymentCreationDiagnostics['failureType'] {
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    /AUTH|CREDENTIAL|UNAUTHORIZED/i.test(providerCode ?? '')
  ) {
    return 'authentication';
  }
  if (
    statusCode === 400 ||
    statusCode === 422 ||
    /BAD_REQUEST|VALIDATION/i.test(providerCode ?? '')
  ) {
    return 'request_validation';
  }
  if (
    networkCode &&
    /^(?:ECONNABORTED|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ENETUNREACH|ENOTFOUND|EPIPE|ERR_NETWORK|ETIMEDOUT)$/i.test(networkCode)
  ) {
    return 'network_communication';
  }
  return 'razorpay_order_creation';
}

export function getPaymentCreationDiagnostics(
  error: unknown
): PaymentCreationDiagnostics {
  const root = asRecord(error);
  const providerError = asRecord(root?.error);
  const response = asRecord(root?.response);
  const cause = asRecord(root?.cause);
  const statusCode =
    readStatusCode(root?.statusCode) ??
    readStatusCode(response?.status);
  const razorpayErrorCode = readString(providerError?.code);
  const razorpayErrorDescription = readString(providerError?.description);
  const networkErrorCode =
    readString(root?.code) ??
    readString(cause?.code);
  const rawMessage =
    readString(root?.message) ??
    razorpayErrorDescription ??
    (error instanceof Error ? error.message : null) ??
    'No error message provided.';

  return {
    stage: 'razorpay_order_creation',
    failureType: classifyFailure(statusCode, razorpayErrorCode, networkErrorCode),
    errorType: error instanceof Error
      ? redactDiagnostic(error.name)
      : providerError
        ? 'RazorpayApiError'
        : error === null
          ? 'null'
          : typeof error,
    message: redactDiagnostic(rawMessage),
    httpStatusCode: statusCode,
    razorpayErrorCode: razorpayErrorCode
      ? redactDiagnostic(razorpayErrorCode)
      : null,
    razorpayErrorDescription: razorpayErrorDescription
      ? redactDiagnostic(razorpayErrorDescription)
      : null,
    networkErrorCode: networkErrorCode
      ? redactDiagnostic(networkErrorCode)
      : null,
  };
}
