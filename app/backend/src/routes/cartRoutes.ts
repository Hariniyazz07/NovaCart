import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../prisma';
import { protect, type AuthRequest } from '../middleware/authMiddleware';
import { getSafeErrorDiagnostics } from '../safeErrorDiagnostics';
import { isTransactionConflict, runWithConflictRetry } from '../inventory';

const router = Router();

router.use(protect);

// GET: Fetch the logged-in user's cart
router.get('/', async (req: AuthRequest, res) => {
  try {
    const cart = await prisma.cart.upsert({
      where: { userId: req.userId! },
      update: {},
      create: { userId: req.userId! },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    res.json({
      status: 'success',
      data: cart,
    });
  } catch (error) {
    console.error('Fetch cart error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to fetch cart.',
    });
  }
});

// POST: Add a product to the cart

// POST: Add a product to the cart
router.post('/items', async (req: AuthRequest, res) => {
  try {
    const productId = Number(req.body.productId);
    const quantity = req.body.quantity === undefined
      ? 1
      : Number(req.body.quantity);

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid product ID or quantity.',
      });
      return;
    }

    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      res.status(404).json({
        status: 'error',
        message: 'Product not found.',
      });
      return;
    }

    if (product.stock <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'This product is currently out of stock.',
      });
      return;
    }

    if (quantity > product.stock) {
      res.status(400).json({
        status: 'error',
        message: 'Requested quantity exceeds available stock.',
      });
      return;
    }

    const cart = await prisma.cart.upsert({
      where: { userId: req.userId! },
      update: {},
      create: { userId: req.userId! },
    });

    const existingItem = await prisma.cartItem.findUnique({
      where: {
        cartId_productId: {
          cartId: cart.id,
          productId,
        },
      },
    });

    if (existingItem) {
      const updated = await prisma.cartItem.updateMany({
        where: {
          cartId: cart.id,
          productId,
          quantity: {
            lte: product.stock - quantity,
          },
        },
        data: {
          quantity: {
            increment: quantity,
          },
        },
      });

      if (updated.count === 0) {
        res.status(400).json({
          status: 'error',
          message: 'Requested quantity exceeds available stock.',
        });
        return;
      }
    } else {
      try {
        await prisma.cartItem.create({
          data: {
            cartId: cart.id,
            productId,
            quantity,
          },
        });
      } catch (error) {
        if (
          !(
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          )
        ) {
          throw error;
        }

        // Another request created this item first.
        // Safely increment the existing item instead.
        const updated = await prisma.cartItem.updateMany({
          where: {
            cartId: cart.id,
            productId,
            quantity: {
              lte: product.stock - quantity,
            },
          },
          data: {
            quantity: {
              increment: quantity,
            },
          },
        });

        if (updated.count === 0) {
          res.status(400).json({
            status: 'error',
            message: 'Requested quantity exceeds available stock.',
          });
          return;
        }
      }
    }

    const updatedCart = await prisma.cart.findUnique({
      where: { id: cart.id },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    res.status(200).json({
      status: 'success',
      message: 'Product added to cart.',
      data: updatedCart,
    });
  } catch (error) {
    console.error('Add cart item error:', JSON.stringify(getSafeErrorDiagnostics(error)));

    res.status(500).json({
      status: 'error',
      message: 'Unable to add product to cart.',
    });
  }
});

// PATCH: Change the quantity of a cart item
router.patch('/items/:productId', async (req: AuthRequest, res) => {
  try {
    const productId = Number(req.params.productId);
    const quantity = Number(req.body.quantity);

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid product ID or quantity.',
      });
      return;
    }

    const updatedCart = await runWithConflictRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const cart = await tx.cart.findUnique({
            where: { userId: req.userId! },
          });
          if (!cart) {
            throw new Error('CART_NOT_FOUND');
          }

          const product = await tx.product.findUnique({
            where: { id: productId },
          });
          if (!product || quantity > product.stock) {
            throw new Error('STOCK_UNAVAILABLE');
          }

          const updated = await tx.cartItem.updateMany({
            where: {
              cartId: cart.id,
              productId,
            },
            data: { quantity },
          });
          if (updated.count === 0) {
            throw new Error('CART_ITEM_NOT_FOUND');
          }

          return tx.cart.findUnique({
            where: { id: cart.id },
            include: {
              items: {
                include: {
                  product: true,
                },
              },
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
      )
    );

    res.json({
      status: 'success',
      message: 'Cart quantity updated.',
      data: updatedCart,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'CART_NOT_FOUND') {
        res.status(404).json({
          status: 'error',
          message: 'Cart not found.',
        });
        return;
      }
      if (error.message === 'STOCK_UNAVAILABLE') {
        res.status(400).json({
          status: 'error',
          message: 'Requested quantity is unavailable.',
        });
        return;
      }
      if (error.message === 'CART_ITEM_NOT_FOUND') {
        res.status(404).json({
          status: 'error',
          message: 'Cart item not found.',
        });
        return;
      }
    }
    if (isTransactionConflict(error)) {
      res.status(409).json({
        status: 'error',
        message: 'Cart changed concurrently. Please retry.',
      });
      return;
    }
    console.error('Update cart error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to update cart.',
    });
  }
});

// DELETE: Remove one product from the cart
router.delete('/items/:productId', async (req: AuthRequest, res) => {
  try {
    const productId = Number(req.params.productId);

    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid product ID.',
      });
      return;
    }

    const cart = await prisma.cart.findUnique({
      where: { userId: req.userId! },
    });

    if (!cart) {
      res.status(404).json({
        status: 'error',
        message: 'Cart not found.',
      });
      return;
    }

    await prisma.cartItem.deleteMany({
      where: {
        cartId: cart.id,
        productId,
      },
    });

    const updatedCart = await prisma.cart.findUnique({
      where: { id: cart.id },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    res.json({
      status: 'success',
      message: 'Product removed from cart.',
      data: updatedCart,
    });
  } catch (error) {
    console.error('Remove cart item error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to remove cart item.',
    });
  }
});

// DELETE: Empty the entire cart
router.delete('/', async (req: AuthRequest, res) => {
  try {
    const cart = await prisma.cart.findUnique({
      where: { userId: req.userId! },
    });

    if (cart) {
      await prisma.cartItem.deleteMany({
        where: { cartId: cart.id },
      });
    }

    res.json({
      status: 'success',
      message: 'Cart cleared.',
    });
  } catch (error) {
    console.error('Clear cart error:', JSON.stringify(getSafeErrorDiagnostics(error)));
    res.status(500).json({
      status: 'error',
      message: 'Unable to clear cart.',
    });
  }
});

export default router;