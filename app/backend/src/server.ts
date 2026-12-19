import './loadEnvironment';
import orderRoutes from './routes/orderRoutes';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';

import productRoutes from './routes/productRoutes';
import authRoutes from './routes/authRoutes';
import cartRoutes from './routes/cartRoutes';
import adminRoutes from './routes/adminRoutes';
import paymentRoutes, { processExpiredPayments } from './routes/paymentRoutes';

import { prisma } from './prisma';
import { getSafeErrorDiagnostics } from './safeErrorDiagnostics';
import { parseTrustProxySetting } from './middleware/rateLimiters';

const app = express();
const PORT = process.env.PORT || 5000;

app.set('trust proxy', parseTrustProxySetting(process.env.TRUST_PROXY));

const runPaymentCleanup = () => {
  processExpiredPayments().catch((error) => {
    console.error(
      'Scheduled payment expiry check failed:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
  });
};

runPaymentCleanup();
const paymentCleanupTimer = setInterval(runPaymentCleanup, 60_000);
paymentCleanupTimer.unref();

const allowedOrigins = (
  process.env.FRONTEND_URL || 'http://localhost:5173'
)
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
});

app.use(cors({
  origin: allowedOrigins,
}));

app.use('/api/payments/webhook', express.raw({ type: 'application/json', limit: '256kb' }));
app.use(express.json({ limit: '100kb' }));

app.use('/api/products', productRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: 'success',
      message: 'NovaCart backend is running and the database is connected.',
    });
  } catch (error) {
    console.error(
      'Health check database query failed:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );

    res.status(503).json({
      status: 'error',
      message: 'NovaCart backend is running but the database is unreachable.',
    });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'API endpoint not found.',
  });
});

app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const record = error !== null && typeof error === 'object'
    ? (error as Record<string, unknown>)
    : null;

  if (record?.type === 'entity.parse.failed') {
    res.status(400).json({
      status: 'error',
      message: 'Malformed JSON request body.',
    });
    return;
  }

  if (record?.type === 'entity.too.large') {
    res.status(413).json({
      status: 'error',
      message: 'Request payload is too large.',
    });
    return;
  }

  console.error(
    'Unhandled server error:',
    JSON.stringify(getSafeErrorDiagnostics(error))
  );

  res.status(500).json({
    status: 'error',
    message: 'Internal server error.',
  });
});

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`NovaCart backend running on port ${PORT}`);
});