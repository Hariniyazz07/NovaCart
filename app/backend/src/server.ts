import './loadEnvironment';
import orderRoutes from './routes/orderRoutes';
import express from 'express';
import cors from 'cors';

import productRoutes from './routes/productRoutes';
import authRoutes from './routes/authRoutes';
import cartRoutes from './routes/cartRoutes';
import adminRoutes from './routes/adminRoutes';
import paymentRoutes, { processExpiredPayments } from './routes/paymentRoutes';

import { prisma } from './prisma';
import { getSafeErrorDiagnostics } from './safeErrorDiagnostics';

const app = express();
const PORT = process.env.PORT || 5000;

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

app.use(cors({
  origin: 'http://localhost:5173',
}));

app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));
app.use(express.json());

app.use('/api/products', productRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);
app.get('/api/health', (req, res) => {
  res.json({
    status: 'success',
    message: 'NovaCart backend is running!',
  });
});

app.get('/api/db-test', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: 'success',
      message: 'NovaCart MySQL database connected successfully!',
    });
  } catch (error) {
    console.error('Database connectivity check failed:', JSON.stringify(getSafeErrorDiagnostics(error)));

    res.status(500).json({
      status: 'error',
      message: 'Database connection failed',
    });
  }
});

app.listen(PORT, () => {
  console.log(`NovaCart backend running at http://localhost:${PORT}`);
});