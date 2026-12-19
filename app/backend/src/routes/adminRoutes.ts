import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import {
  protect,
  requireAdmin,
  type AuthRequest,
} from '../middleware/authMiddleware';
import { getSafeErrorDiagnostics } from '../safeErrorDiagnostics';
import { restoreOrderInventory } from '../inventory';

const router = Router();

router.use(protect, requireAdmin);

router.get('/me', async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    if (!user) {
      res.status(404).json({
        status: 'error',
        message: 'Administrator account not found.',
      });
      return;
    }

    res.json({
      status: 'success',
      data: user,
    });
  } catch (error) {
    console.error('Fetch admin profile error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch administrator profile.',
    });
  }
});

router.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const today = new Date();
    const defaultStart = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() - 29
      )
    );
    const defaultEnd = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate(),
        23,
        59,
        59,
        999
      )
    );

    const parseDate = (value: unknown, endOfDay: boolean) => {
      if (typeof value !== 'string') return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

      const [year, month, day] = value.split('-').map(Number);
      const date = endOfDay
        ? new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999))
        : new Date(Date.UTC(year, month - 1, day));

      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        return null;
      }

      return date;
    };

    const startDate = parseDate(req.query.startDate, false) ?? defaultStart;
    const endDate = parseDate(req.query.endDate, true) ?? defaultEnd;

    if (
      typeof req.query.startDate === 'string' &&
      !parseDate(req.query.startDate, false)
    ) {
      res.status(400).json({
        status: 'error',
        message: 'startDate must be a valid date in YYYY-MM-DD format.',
      });
      return;
    }

    if (
      typeof req.query.endDate === 'string' &&
      !parseDate(req.query.endDate, true)
    ) {
      res.status(400).json({
        status: 'error',
        message: 'endDate must be a valid date in YYYY-MM-DD format.',
      });
      return;
    }

    if (startDate > endDate) {
      res.status(400).json({
        status: 'error',
        message: 'startDate cannot be after endDate.',
      });
      return;
    }

    const rangeInDays =
      Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;

    if (rangeInDays > 366) {
      res.status(400).json({
        status: 'error',
        message: 'Date range cannot exceed 366 days.',
      });
      return;
    }

    const thresholdValue = Number(req.query.lowStockThreshold ?? 10);
    const lowStockThreshold =
      Number.isInteger(thresholdValue) && thresholdValue >= 0
        ? thresholdValue
        : 10;

    const [
      totalOrders,
      totalRevenueAggregate,
      totalCustomers,
      totalProducts,
      pendingOrders,
      lowStockProductCount,
      lowStockProducts,
      recentOrders,
      rangeOrders,
      soldItems,
      paidCancelledOrdersCount,
      paidCancelledOrdersList,
    ] = await Promise.all([
      prisma.order.count(),
      prisma.order.aggregate({
        where: {
          status: { not: 'CANCELLED' },
          OR: [
            { payment: { is: null } },
            { payment: { is: { status: 'CAPTURED' } } },
          ],
        },
        _sum: { total: true },
      }),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.product.count(),
      prisma.order.count({ where: { status: 'PENDING' } }),
      prisma.product.count({
        where: { stock: { lt: lowStockThreshold } },
      }),
      prisma.product.findMany({
        where: { stock: { lt: lowStockThreshold } },
        select: {
          id: true,
          name: true,
          stock: true,
          imageUrl: true,
          price: true,
        },
        orderBy: [{ stock: 'asc' }, { name: 'asc' }],
        take: 8,
      }),
      prisma.order.findMany({
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          total: true,
          status: true,
          createdAt: true,
          payment: { select: { status: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      prisma.order.findMany({
        where: {
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
        },
        select: {
          createdAt: true,
          status: true,
          total: true,
          payment: { select: { status: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.orderItem.findMany({
        where: {
          order: {
            status: { not: 'CANCELLED' },
            OR: [
              { payment: { is: null } },
              { payment: { is: { status: 'CAPTURED' } } },
            ],
            createdAt: {
              gte: startDate,
              lte: endDate,
            },
          },
        },
        select: {
          productId: true,
          productName: true,
          quantity: true,
        },
      }),
      prisma.order.count({
        where: {
          status: 'CANCELLED',
          payment: { is: { status: 'CAPTURED' } },
        },
      }),
      prisma.order.findMany({
        where: {
          status: 'CANCELLED',
          payment: { is: { status: 'CAPTURED' } },
        },
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          total: true,
          status: true,
          createdAt: true,
          payment: { select: { status: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const salesByDate = new Map<
      string,
      { revenue: number; orders: number }
    >();

    for (let index = 0; index < rangeInDays; index += 1) {
      const date = new Date(startDate);
      date.setUTCDate(startDate.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      salesByDate.set(key, { revenue: 0, orders: 0 });
    }

    for (const order of rangeOrders) {
      const key = order.createdAt.toISOString().slice(0, 10);
      const point = salesByDate.get(key);
      if (!point) continue;

      point.orders += 1;
      if (
        order.status !== 'CANCELLED' &&
        (!order.payment || order.payment.status === 'CAPTURED')
      ) {
        point.revenue += Number(order.total);
      }
    }

    const sales = Array.from(salesByDate.entries()).map(
      ([date, values]) => ({ date, ...values })
    );

    const productSales = new Map<
      number,
      { productId: number; name: string; quantity: number; revenue: number }
    >();

    for (const item of soldItems) {
      const current = productSales.get(item.productId) ?? {
        productId: item.productId,
        name: item.productName,
        quantity: 0,
        revenue: 0,
      };

      current.quantity += item.quantity;
      productSales.set(item.productId, current);
    }

    const bestSellingProducts = Array.from(productSales.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5)
      .map(({ productId, name, quantity }) => ({
        productId,
        name,
        quantity,
      }));

    res.json({
      status: 'success',
      data: {
        cards: {
          totalRevenue: Number(totalRevenueAggregate._sum.total ?? 0),
          totalOrders,
          totalCustomers,
          totalProducts,
          pendingOrders,
          paidCancelledOrders: paidCancelledOrdersCount,
          lowStockProducts: lowStockProductCount,
          lowStockThreshold,
        },
        sales,
        recentOrders: recentOrders.map((order) => ({
          id: order.orderNumber,
          numericId: order.id,
          customerName: order.customerName,
          date: order.createdAt,
          total: Number(order.total),
          status: order.status,
          paymentStatus: order.payment?.status ?? null,
        })),
        paidCancelledList: paidCancelledOrdersList.map((order) => ({
          id: order.orderNumber,
          numericId: order.id,
          customerName: order.customerName,
          date: order.createdAt,
          total: Number(order.total),
          status: order.status,
          paymentStatus: order.payment?.status ?? null,
        })),
        bestSellingProducts,
        lowStockProducts: lowStockProducts.map((product) => ({
          id: product.id,
          name: product.name,
          stock: product.stock,
          imageUrl: product.imageUrl,
          price: Number(product.price),
        })),
      },
    });
  } catch (error) {
    console.error('Fetch admin dashboard error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch dashboard analytics.',
    });
  }
});

const validateProductInput = (
  body: Record<string, unknown>,
  partial = false
) => {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  const category =
    typeof body.category === 'string' ? body.category.trim() : '';
  const imageUrl =
    typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'name')) {
    if (name.length < 2 || name.length > 120) {
      throw new Error('Product name must contain between 2 and 120 characters.');
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'description')) {
    if (description.length < 5 || description.length > 5000) {
      throw new Error(
        'Product description must contain between 5 and 5000 characters.'
      );
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'category')) {
    if (category.length < 2 || category.length > 50) {
      throw new Error('Product category must contain between 2 and 50 characters.');
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'imageUrl')) {
    try {
      const parsedImageUrl = new URL(imageUrl);
      if (!['http:', 'https:'].includes(parsedImageUrl.protocol)) {
        throw new Error();
      }
    } catch {
      throw new Error('Provide a valid HTTP or HTTPS image URL.');
    }
  }

  let price: number | undefined;
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'price')) {
    price = Number(body.price);
    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      price > 99_999_999.99
    ) {
      throw new Error('Price must be greater than zero.');
    }
  }

  let originalPrice: number | null | undefined;
  if (
    Object.prototype.hasOwnProperty.call(body, 'originalPrice')
  ) {
    if (body.originalPrice === null || body.originalPrice === '') {
      originalPrice = null;
    } else {
      originalPrice = Number(body.originalPrice);
      if (
        !Number.isFinite(originalPrice) ||
        originalPrice <= 0 ||
        originalPrice > 99_999_999.99
      ) {
        throw new Error('Original price must be greater than zero.');
      }
    }
  }

  if (
    price !== undefined &&
    originalPrice !== null &&
    originalPrice !== undefined &&
    originalPrice <= price
  ) {
    throw new Error('Original price must be greater than the selling price.');
  }

  let stock: number | undefined;
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'stock')) {
    stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 0) {
      throw new Error('Stock must be a whole number of zero or more.');
    }
  }

  return {
    name,
    description,
    category,
    imageUrl,
    price,
    originalPrice,
    stock,
  };
};

router.get('/products', async (req: AuthRequest, res) => {
  try {
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category =
      typeof req.query.category === 'string'
        ? req.query.category.trim()
        : '';
    const stockStatus =
      typeof req.query.stockStatus === 'string'
        ? req.query.stockStatus
        : 'all';

    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(
      50,
      Math.max(1, Number(req.query.pageSize ?? 12) || 12)
    );

    const allowedSortFields = new Set([
      'name',
      'price',
      'stock',
      'createdAt',
    ]);
    const sortBy =
      typeof req.query.sortBy === 'string' &&
      allowedSortFields.has(req.query.sortBy)
        ? req.query.sortBy
        : 'createdAt';
    const sortOrder =
      req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const where: {
      name?: { contains: string };
      category?: string;
      stock?: { equals: number } | { gt: number } | { gt: number; lt: number };
    } = {};

    if (search) {
      where.name = { contains: search };
    }
    if (category && category !== 'All') {
      where.category = category;
    }
    if (stockStatus === 'out') {
      where.stock = { equals: 0 };
    } else if (stockStatus === 'low') {
      where.stock = { gt: 0, lt: 10 };
    } else if (stockStatus === 'in') {
      where.stock = { gt: 0 };
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.product.count({ where }),
    ]);

    const categoryRows = await prisma.product.findMany({
      select: { category: true },
      distinct: ['category'],
      orderBy: { category: 'asc' },
    });

    res.json({
      status: 'success',
      data: products,
      categories: categoryRows.map((row) => row.category),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error('Fetch admin products error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch products.',
    });
  }
});

router.post('/products', async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const validated = validateProductInput(body);

    const duplicate = await prisma.product.findFirst({
      where: { name: validated.name },
    });
    if (duplicate) {
      res.status(409).json({
        status: 'error',
        message: 'A product with this name already exists.',
      });
      return;
    }

    const product = await prisma.product.create({
      data: {
        name: validated.name,
        description: validated.description,
        price: validated.price!,
        originalPrice: validated.originalPrice,
        category: validated.category,
        imageUrl: validated.imageUrl,
        stock: validated.stock!,
      },
    });

    res.status(201).json({
      status: 'success',
      message: 'Product created successfully.',
      data: product,
    });
  } catch (error) {
    if (error instanceof Error && error.message) {
      const isValidation =
        error.message.includes('Product') ||
        error.message.includes('Price') ||
        error.message.includes('Original price') ||
        error.message.includes('Stock') ||
        error.message.includes('description') ||
        error.message.includes('category') ||
        error.message.includes('image URL');

      if (isValidation) {
        res.status(400).json({
          status: 'error',
          message: error.message,
        });
        return;
      }
    }

    console.error('Create product error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to create product.',
    });
  }
});

router.patch('/products/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid product ID.',
      });
      return;
    }

    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({
        status: 'error',
        message: 'Product not found.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const validated = validateProductInput(body, true);
    const data: Record<string, string | number | null> = {};

    if (Object.prototype.hasOwnProperty.call(body, 'name')) {
      data.name = validated.name;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'description')) {
      data.description = validated.description;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'category')) {
      data.category = validated.category;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'imageUrl')) {
      data.imageUrl = validated.imageUrl;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'price')) {
      data.price = validated.price!;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'originalPrice')) {
      data.originalPrice = validated.originalPrice ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'stock')) {
      data.stock = validated.stock!;
    }

    if (Object.keys(data).length === 0) {
      res.status(400).json({
        status: 'error',
        message: 'Provide at least one product field to update.',
      });
      return;
    }

    if (
      data.price !== undefined ||
      Object.prototype.hasOwnProperty.call(data, 'originalPrice')
    ) {
      const effectivePrice =
        data.price !== undefined ? Number(data.price) : Number(existing.price);
      const effectiveOriginalPrice = Object.prototype.hasOwnProperty.call(
        data,
        'originalPrice'
      )
        ? (data.originalPrice as number | null)
        : existing.originalPrice === null
          ? null
          : Number(existing.originalPrice);

      if (
        effectiveOriginalPrice !== null &&
        effectiveOriginalPrice <= effectivePrice
      ) {
        res.status(400).json({
          status: 'error',
          message: 'Original price must be greater than the selling price.',
        });
        return;
      }
    }

    if (typeof data.name === 'string' && data.name !== existing.name) {
      const duplicate = await prisma.product.findFirst({
        where: { name: data.name, NOT: { id } },
      });
      if (duplicate) {
        res.status(409).json({
          status: 'error',
          message: 'A product with this name already exists.',
        });
        return;
      }
    }

    const product = await prisma.product.update({
      where: { id },
      data,
    });

    res.json({
      status: 'success',
      message: 'Product updated successfully.',
      data: product,
    });
  } catch (error) {
    if (error instanceof Error && error.message) {
      const isValidation =
        error.message.includes('Product') ||
        error.message.includes('Price') ||
        error.message.includes('Original price') ||
        error.message.includes('Stock') ||
        error.message.includes('description') ||
        error.message.includes('category') ||
        error.message.includes('image URL');

      if (isValidation) {
        res.status(400).json({
          status: 'error',
          message: error.message,
        });
        return;
      }
    }

    console.error('Update product error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to update product.',
    });
  }
});

router.delete('/products/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid product ID.',
      });
      return;
    }

    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            orderItems: true,
            cartItems: true,
          },
        },
      },
    });

    if (!product) {
      res.status(404).json({
        status: 'error',
        message: 'Product not found.',
      });
      return;
    }

    if (product._count.orderItems > 0) {
      res.status(409).json({
        status: 'error',
        message:
          'This product exists in order history and cannot be deleted. Set its stock to zero to archive it safely.',
      });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({
        where: { productId: id },
      });
      await tx.product.delete({
        where: { id },
      });
    });

    res.json({
      status: 'success',
      message: 'Product deleted successfully.',
    });
  } catch (error) {
    console.error('Delete product error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to delete product.',
    });
  }
});

router.get('/orders', async (req: AuthRequest, res) => {
  try {
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status =
      typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(
      50,
      Math.max(1, Number(req.query.pageSize ?? 12) || 12)
    );

    const allowedStatuses = new Set([
      'ALL',
      'PENDING',
      'CONFIRMED',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED',
      'PAID_CANCELLED',
    ]);
    if (!allowedStatuses.has(status)) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid order status filter.',
      });
      return;
    }

    const parseDate = (value: unknown, endOfDay: boolean) => {
      if (typeof value !== 'string') return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

      const [year, month, day] = value.split('-').map(Number);
      const date = endOfDay
        ? new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999))
        : new Date(Date.UTC(year, month - 1, day));

      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        return null;
      }
      return date;
    };

    const startDate = parseDate(req.query.startDate, false);
    const endDate = parseDate(req.query.endDate, true);

    if (
      typeof req.query.startDate === 'string' &&
      !startDate
    ) {
      res.status(400).json({
        status: 'error',
        message: 'startDate must be a valid date in YYYY-MM-DD format.',
      });
      return;
    }

    if (
      typeof req.query.endDate === 'string' &&
      !endDate
    ) {
      res.status(400).json({
        status: 'error',
        message: 'endDate must be a valid date in YYYY-MM-DD format.',
      });
      return;
    }

    if (startDate && endDate && startDate > endDate) {
      res.status(400).json({
        status: 'error',
        message: 'startDate cannot be after endDate.',
      });
      return;
    }

    const allowedSortFields = new Set([
      'createdAt',
      'orderNumber',
      'total',
      'status',
    ]);
    const sortBy =
      typeof req.query.sortBy === 'string' &&
      allowedSortFields.has(req.query.sortBy)
        ? req.query.sortBy
        : 'createdAt';
    const sortOrder =
      req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const where: {
      status?: 'PENDING' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
      payment?: { is: { status: 'CAPTURED' } };
      createdAt?: { gte?: Date; lte?: Date };
      OR?: Array<
        | { orderNumber: { contains: string } }
        | { customerName: { contains: string } }
        | { email: { contains: string } }
      >;
    } = {};

    if (status === 'PAID_CANCELLED') {
      where.status = 'CANCELLED';
      where.payment = { is: { status: 'CAPTURED' } };
    } else if (status !== 'ALL') {
      where.status = status as typeof where.status;
    }
    if (search) {
      where.OR = [
        { orderNumber: { contains: search } },
        { customerName: { contains: search } },
        { email: { contains: search } },
      ];
    }
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = startDate;
      if (endDate) where.createdAt.lte = endDate;
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          email: true,
          total: true,
          status: true,
          createdAt: true,
          payment: {
            select: {
              razorpayOrderId: true,
              razorpayPaymentId: true,
              status: true,
              currency: true,
              paidAt: true,
              failureCode: true,
              failureDescription: true,
            },
          },
        },
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.order.count({ where }),
    ]);

    res.json({
      status: 'success',
      data: orders,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    console.error('Fetch admin orders error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch orders.',
    });
  }
});

router.get('/orders/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid order ID.',
      });
      return;
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                imageUrl: true,
                category: true,
              },
            },
          },
        },
        payment: {
          select: {
            razorpayOrderId: true,
            razorpayPaymentId: true,
            status: true,
            amount: true,
            currency: true,
            paidAt: true,
            failureCode: true,
            failureDescription: true,
          },
        },
      },
    });

    if (!order) {
      res.status(404).json({
        status: 'error',
        message: 'Order not found.',
      });
      return;
    }

    res.json({
      status: 'success',
      data: order,
    });
  } catch (error) {
    console.error('Fetch admin order detail error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch order details.',
    });
  }
});

router.patch('/orders/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid order ID.',
      });
      return;
    }

    const status = req.body.status;
    const allowedStatuses = new Set([
      'PENDING',
      'CONFIRMED',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED',
    ]);
    if (typeof status !== 'string' || !allowedStatuses.has(status)) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid order status.',
      });
      return;
    }

    const updatedOrder = await prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id },
          include: {
            items: true,
            payment: true,
          },
        });

        if (!order) {
          throw new Error('ORDER_NOT_FOUND');
        }

        if (order.status === status) {
          throw new Error(
            order.status === 'CANCELLED'
              ? 'ORDER_ALREADY_CANCELLED'
              : 'ORDER_STATUS_UNCHANGED'
          );
        }

        const allowedTransitions: Record<string, string[]> = {
          PENDING: ['CONFIRMED', 'CANCELLED'],
          CONFIRMED: ['SHIPPED', 'CANCELLED'],
          SHIPPED: ['DELIVERED', 'CANCELLED'],
          DELIVERED: [],
          CANCELLED: [],
        };

        if (!allowedTransitions[order.status]?.includes(status)) {
          throw new Error(
            `INVALID_TRANSITION:${order.status}:${status}`
          );
        }

        if (
          status === 'CONFIRMED' &&
          (!order.payment || order.payment.status !== 'CAPTURED')
        ) {
          throw new Error('PAYMENT_NOT_CAPTURED');
        }

        if (status === 'CANCELLED') {
          if (order.payment?.status === 'CAPTURED') {
            throw new Error('PAID_ORDER_CANCELLATION_UNSUPPORTED');
          }
          const cancelled = await tx.order.updateMany({
            where: {
              id,
              status: {
                in: ['PENDING', 'CONFIRMED', 'SHIPPED'],
              },
            },
            data: { status: 'CANCELLED' },
          });

          if (cancelled.count !== 1) {
            throw new Error('ORDER_ALREADY_CANCELLED_OR_COMPLETED');
          }

          await restoreOrderInventory(tx, id);
          if (order.payment) {
            await tx.payment.updateMany({
              where: {
                id: order.payment.id,
                status: { in: ['PENDING', 'FAILED', 'AUTHORIZED'] },
              },
              data: { status: 'EXPIRED' },
            });
          }
        } else {
          const changed = await tx.order.updateMany({
            where: {
              id,
              status: order.status,
            },
            data: { status: status as 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' },
          });

          if (changed.count !== 1) {
            throw new Error('ORDER_STATUS_CHANGED');
          }
        }

        return tx.order.findUnique({
          where: { id },
          include: {
            items: true,
            payment: true,
          },
        });
      },
      {
        isolationLevel: 'ReadCommitted',
      }
    );

    res.json({
      status: 'success',
      message:
        status === 'CANCELLED'
          ? 'Order cancelled and inventory restored.'
          : 'Order status updated successfully.',
      data: updatedOrder,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'ORDER_NOT_FOUND') {
        res.status(404).json({
          status: 'error',
          message: 'Order not found.',
        });
        return;
      }
      if (error.message === 'ORDER_ALREADY_CANCELLED') {
        res.status(409).json({
          status: 'error',
          message: 'This order is already cancelled.',
        });
        return;
      }
      if (error.message === 'ORDER_STATUS_UNCHANGED') {
        res.status(409).json({
          status: 'error',
          message: 'The order already has this status.',
        });
        return;
      }
      if (error.message === 'PAYMENT_NOT_CAPTURED') {
        res.status(409).json({
          status: 'error',
          message: 'An order cannot be confirmed until Razorpay confirms payment capture.',
        });
        return;
      }
      if (error.message === 'PAID_ORDER_CANCELLATION_UNSUPPORTED') {
        res.status(409).json({
          status: 'error',
          message: 'This order has a captured payment. Refunds are not available in this phase, so it cannot be cancelled here.',
        });
        return;
      }
      if (error.message.startsWith('INVALID_TRANSITION:')) {
        const [, from, to] = error.message.split(':');
        res.status(409).json({
          status: 'error',
          message: `Cannot change order status from ${from} to ${to}.`,
        });
        return;
      }
      if (
        error.message === 'ORDER_ALREADY_CANCELLED_OR_COMPLETED' ||
        error.message === 'ORDER_STATUS_CHANGED'
      ) {
        res.status(409).json({
          status: 'error',
          message: 'The order status changed concurrently. Refresh and try again.',
        });
        return;
      }
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      res.status(409).json({
        status: 'error',
        message: 'The order changed concurrently. Refresh and try again.',
      });
      return;
    }

    console.error('Update admin order status error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to update order status.',
    });
  }
});

router.get('/customers', async (req: AuthRequest, res) => {
  try {
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const activity =
      typeof req.query.activity === 'string'
        ? req.query.activity
        : 'all';
    const pageValue = Number(req.query.page ?? 1);
    const pageSizeValue = Number(req.query.pageSize ?? 12);

    if (
      !Number.isInteger(pageValue) ||
      pageValue < 1 ||
      !Number.isInteger(pageSizeValue) ||
      pageSizeValue < 1 ||
      pageSizeValue > 50
    ) {
      res.status(400).json({
        status: 'error',
        message: 'page must be positive and pageSize must be between 1 and 50.',
      });
      return;
    }

    const page = pageValue;
    const pageSize = pageSizeValue;

    if (search.length > 120) {
      res.status(400).json({
        status: 'error',
        message: 'Search query cannot exceed 120 characters.',
      });
      return;
    }

    if (!['all', 'ordered', 'never_ordered'].includes(activity)) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid customer activity filter.',
      });
      return;
    }

    const parseDate = (value: unknown, endOfDay: boolean) => {
      if (typeof value !== 'string') return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

      const [year, month, day] = value.split('-').map(Number);
      const date = endOfDay
        ? new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999))
        : new Date(Date.UTC(year, month - 1, day));
      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        return null;
      }
      return date;
    };

    const startDate = parseDate(req.query.startDate, false);
    const endDate = parseDate(req.query.endDate, true);

    if (typeof req.query.startDate === 'string' && !startDate) {
      res.status(400).json({
        status: 'error',
        message: 'startDate must be a valid date in YYYY-MM-DD format.',
      });
      return;
    }
    if (typeof req.query.endDate === 'string' && !endDate) {
      res.status(400).json({
        status: 'error',
        message: 'endDate must be a valid date in YYYY-MM-DD format.',
      });
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      res.status(400).json({
        status: 'error',
        message: 'startDate cannot be after endDate.',
      });
      return;
    }

    const orderBy =
      typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt';
    const allowedSortFields: Record<string, string> = {
      name: '`name`',
      createdAt: '`createdAt`',
      orderCount: '`totalOrders`',
      spending: '`totalSpending`',
    };
    if (!Object.prototype.hasOwnProperty.call(allowedSortFields, orderBy)) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid customer sort field.',
      });
      return;
    }
    if (
      req.query.sortOrder !== undefined &&
      req.query.sortOrder !== 'asc' &&
      req.query.sortOrder !== 'desc'
    ) {
      res.status(400).json({
        status: 'error',
        message: 'sortOrder must be asc or desc.',
      });
      return;
    }
    const sortOrder = req.query.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const filters: Prisma.Sql[] = [Prisma.sql`u.role = 'CUSTOMER'`];
    if (search) {
      const searchPattern = `%${search}%`;
      filters.push(
        Prisma.sql`(u.name LIKE ${searchPattern} OR u.email LIKE ${searchPattern})`
      );
    }
    if (startDate) {
      filters.push(Prisma.sql`u.createdAt >= ${startDate}`);
    }
    if (endDate) {
      filters.push(Prisma.sql`u.createdAt <= ${endDate}`);
    }
    if (activity === 'ordered') {
      filters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM \`Order\` activityOrder WHERE activityOrder.userId = u.id)`
      );
    } else if (activity === 'never_ordered') {
      filters.push(
        Prisma.sql`NOT EXISTS (SELECT 1 FROM \`Order\` activityOrder WHERE activityOrder.userId = u.id)`
      );
    }

    const whereSql = Prisma.join(filters, ' AND ');
    const offset = (page - 1) * pageSize;

    type CustomerRow = {
      id: number;
      name: string;
      email: string;
      role: 'CUSTOMER';
      createdAt: Date;
      totalOrders: bigint | number;
      totalSpending: string | number;
      latestOrderDate: Date | null;
    };

    const [
      customerRows,
      totalRows,
      totalCustomers,
      newCustomers,
      customersWithOrders,
      customersWithoutOrders,
      orderAggregate,
      nonCancelledOrderCount,
    ] = await Promise.all([
      prisma.$queryRaw<CustomerRow[]>(Prisma.sql`
        SELECT
          u.id,
          u.name,
          u.email,
          u.role,
          u.createdAt,
          COUNT(DISTINCT o.id) AS totalOrders,
          COALESCE(SUM(CASE
            WHEN o.status <> 'CANCELLED' AND (p.id IS NULL OR p.status = 'CAPTURED')
            THEN o.total ELSE 0 END), 0) AS totalSpending,
          MAX(o.createdAt) AS latestOrderDate
        FROM \`User\` u
        LEFT JOIN \`Order\` o ON o.userId = u.id
        LEFT JOIN \`Payment\` p ON p.orderId = o.id
        WHERE ${whereSql}
        GROUP BY u.id, u.name, u.email, u.role, u.createdAt
        ORDER BY ${Prisma.raw(allowedSortFields[orderBy])} ${Prisma.raw(sortOrder)}, u.id DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `),
      prisma.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`
        SELECT COUNT(*) AS total
        FROM \`User\` u
        WHERE ${whereSql}
      `),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.user.count({
        where: {
          role: 'CUSTOMER',
          ...(startDate || endDate
            ? {
                createdAt: {
                  ...(startDate ? { gte: startDate } : {}),
                  ...(endDate ? { lte: endDate } : {}),
                },
              }
            : {}),
        },
      }),
      prisma.user.count({
        where: {
          role: 'CUSTOMER',
          orders: { some: {} },
        },
      }),
      prisma.user.count({
        where: {
          role: 'CUSTOMER',
          orders: { none: {} },
        },
      }),
      prisma.order.aggregate({
        where: {
          status: { not: 'CANCELLED' },
          OR: [
            { payment: { is: null } },
            { payment: { is: { status: 'CAPTURED' } } },
          ],
        },
        _sum: { total: true },
      }),
      prisma.order.count({
        where: {
          status: { not: 'CANCELLED' },
          OR: [
            { payment: { is: null } },
            { payment: { is: { status: 'CAPTURED' } } },
          ],
        },
      }),
    ]);

    const total = Number(totalRows[0]?.total ?? 0);
    const averageOrderValue =
      nonCancelledOrderCount > 0
        ? Number(orderAggregate._sum.total ?? 0) / nonCancelledOrderCount
        : 0;

    res.json({
      status: 'success',
      data: customerRows.map((customer) => ({
        id: customer.id,
        name: customer.name,
        email: customer.email,
        role: customer.role,
        createdAt: customer.createdAt,
        totalOrders: Number(customer.totalOrders),
        totalSpending: Number(customer.totalSpending),
        latestOrderDate: customer.latestOrderDate,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      stats: {
        totalCustomers,
        newCustomers,
        customersWithOrders,
        customersWithoutOrders,
        averageOrderValue: Number(averageOrderValue.toFixed(2)),
      },
    });
  } catch (error) {
    console.error('Fetch admin customers error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch customer directory.',
    });
  }
});

router.get('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid customer ID.',
      });
      return;
    }

    const customer = await prisma.user.findFirst({
      where: {
        id,
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        _count: {
          select: { orders: true },
        },
        orders: {
          select: {
            id: true,
            orderNumber: true,
            total: true,
            status: true,
            createdAt: true,
            customerName: true,
            email: true,
            phone: true,
            address: true,
            city: true,
            state: true,
            pincode: true,
            items: {
              select: {
                id: true,
                productName: true,
                quantity: true,
                price: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!customer) {
      res.status(404).json({
        status: 'error',
        message: 'Customer not found.',
      });
      return;
    }

    const spending = await prisma.order.aggregate({
      where: {
        userId: id,
        status: { not: 'CANCELLED' },
        OR: [
          { payment: { is: null } },
          { payment: { is: { status: 'CAPTURED' } } },
        ],
      },
      _sum: { total: true },
    });

    res.json({
      status: 'success',
      data: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        role: customer.role,
        createdAt: customer.createdAt,
        totalOrders: customer._count.orders,
        totalSpending: Number(spending._sum.total ?? 0),
        recentOrders: customer.orders.map((order) => ({
          id: order.id,
          orderNumber: order.orderNumber,
          total: Number(order.total),
          status: order.status,
          createdAt: order.createdAt,
          delivery: {
            name: order.customerName,
            email: order.email,
            phone: order.phone,
            address: order.address,
            city: order.city,
            state: order.state,
            pincode: order.pincode,
          },
          items: order.items.map((item) => ({
            ...item,
            price: Number(item.price),
          })),
        })),
      },
    });
  } catch (error) {
    console.error('Fetch admin customer detail error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch customer details.',
    });
  }
});

export default router;
