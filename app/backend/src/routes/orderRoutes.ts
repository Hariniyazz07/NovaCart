
import { Router } from 'express';
import { prisma } from '../prisma';
import { protect, type AuthRequest } from '../middleware/authMiddleware';
import { getSafeErrorDiagnostics } from '../safeErrorDiagnostics';

const router = Router();

router.use(protect);

const orderInclude = {
  items: {
    include: {
      product: true,
    },
  },
  payment: {
    select: {
      status: true,
      razorpayOrderId: true,
      razorpayPaymentId: true,
      currency: true,
      paidAt: true,
      failureCode: true,
      failureDescription: true,
    },
  },
};

// GET: Fetch all orders belonging to the logged-in user
router.get('/', async (req: AuthRequest, res) => {
  try {
    const orders = await prisma.order.findMany({
      where: { userId: req.userId! },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      status: 'success',
      data: orders,
    });
  } catch (error) {
    console.error(
      'Fetch orders error:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );

    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch orders.',
    });
  }
});

router.post('/', (_req, res) => {
  res.status(410).json({
    status: 'error',
    message: 'Direct order creation is disabled. Start a payment checkout instead.',
  });
});

export default router;
