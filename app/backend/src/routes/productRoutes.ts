import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { getSafeErrorDiagnostics } from '../safeErrorDiagnostics';

const router = Router();

// GET: Fetch all products (supports optional search, category, price range, and sort)
router.get('/', async (req, res) => {
  try {
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const minPriceRaw = req.query.minPrice;
    const maxPriceRaw = req.query.maxPrice;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : '';

    const where: Prisma.ProductWhereInput = {};

    if (search) {
      where.OR = [
        { name: { contains: search } },
        { category: { contains: search } },
        { description: { contains: search } },
      ];
    }

    if (category && category !== 'All') {
      where.category = category;
    }

    const priceFilter: Prisma.DecimalFilter = {};
    if (typeof minPriceRaw === 'string' && minPriceRaw !== '') {
      const minPrice = Number(minPriceRaw);
      if (Number.isFinite(minPrice) && minPrice >= 0) {
        priceFilter.gte = minPrice;
      }
    }
    if (typeof maxPriceRaw === 'string' && maxPriceRaw !== '') {
      const maxPrice = Number(maxPriceRaw);
      if (Number.isFinite(maxPrice) && maxPrice >= 0) {
        priceFilter.lte = maxPrice;
      }
    }
    if (priceFilter.gte !== undefined || priceFilter.lte !== undefined) {
      where.price = priceFilter;
    }

    let orderBy: Prisma.ProductOrderByWithRelationInput = { createdAt: 'desc' };
    if (sort === 'price-asc') {
      orderBy = { price: 'asc' };
    } else if (sort === 'price-desc') {
      orderBy = { price: 'desc' };
    } else if (sort === 'rating-desc') {
      orderBy = { rating: 'desc' };
    } else if (sort === 'name-asc') {
      orderBy = { name: 'asc' };
    }

    const products = await prisma.product.findMany({
      where,
      orderBy,
    });

    res.status(200).json({
      status: 'success',
      count: products.length,
      data: products,
    });
  } catch (error) {
    console.error(
      'Error fetching products:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch products',
    });
  }
});

// GET: Fetch a single product by ID
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid product ID',
      });
      return;
    }

    const product = await prisma.product.findUnique({
      where: { id },
    });

    if (!product) {
      res.status(404).json({
        status: 'error',
        message: 'Product not found',
      });
      return;
    }

    res.status(200).json({
      status: 'success',
      data: product,
    });
  } catch (error) {
    console.error(
      'Error fetching product:',
      JSON.stringify(getSafeErrorDiagnostics(error))
    );
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch product',
    });
  }
});

export default router;
