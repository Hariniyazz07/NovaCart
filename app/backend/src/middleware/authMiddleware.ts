import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../prisma';

export interface AuthRequest extends Request {
  userId?: number;
}

export function protect(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        status: 'error',
        message: 'Authentication required',
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      res.status(500).json({
        status: 'error',
        message: 'JWT configuration is missing',
      });
      return;
    }

    const decoded = jwt.verify(token, secret) as { userId: number };

    if (!Number.isInteger(decoded.userId)) {
      res.status(401).json({
        status: 'error',
        message: 'Invalid authentication token',
      });
      return;
    }

    req.userId = decoded.userId;
    next();
  } catch {
    res.status(401).json({
      status: 'error',
      message: 'Invalid or expired token',
    });
  }
}

export async function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.userId) {
      res.status(401).json({
        status: 'error',
        message: 'Authentication required',
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { role: true },
    });

    if (!user) {
      res.status(401).json({
        status: 'error',
        message: 'Invalid authentication user',
      });
      return;
    }

    if (user.role !== 'ADMIN') {
      res.status(403).json({
        status: 'error',
        message: 'Administrator access required',
      });
      return;
    }

    next();
  } catch (error) {
    console.error('Admin authorization error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Unable to verify administrator access',
    });
  }
}