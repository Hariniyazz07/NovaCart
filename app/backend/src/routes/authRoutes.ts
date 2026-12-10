import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../prisma';

const router = Router();

function createToken(userId: number) {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }

  return jwt.sign({ userId }, secret, { expiresIn: '7d' });
}

function logLoginFailure(stage: string, error: unknown) {
  const record = error !== null && typeof error === 'object'
    ? error as Record<string, unknown>
    : null;
  const errorName = error instanceof Error &&
    /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name)
    ? error.name
    : 'UnknownError';
  const code = record?.code;
  const errorCode = typeof code === 'string' &&
    /^[A-Z][A-Z0-9_]{0,31}$/.test(code)
    ? code
    : undefined;

  console.error('Login request failed:', JSON.stringify({
    stage,
    errorName,
    ...(errorCode ? { errorCode } : {}),
  }));
}

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !name.trim() ||
      !email.trim() ||
      password.length < 6
    ) {
      res.status(400).json({
        status: 'error',
        message: 'Enter a name, valid email, and password of at least 6 characters.',
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      res.status(409).json({
        status: 'error',
        message: 'An account with this email already exists.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    const token = createToken(user.id);

    res.status(201).json({
      status: 'success',
      message: 'Account created successfully.',
      token,
      user,
    });
  } catch (error) {
    console.error('Registration error:', error);

    res.status(500).json({
      status: 'error',
      message: 'Unable to create account.',
    });
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  let stage = 'request-validation';

  try {
    const { email, password } = req.body;

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      res.status(400).json({
        status: 'error',
        message: 'Enter your email and password.',
      });
      return;
    }

    stage = 'user-lookup';
    const user = await prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
    });

    if (!user) {
      res.status(401).json({
        status: 'error',
        message: 'Invalid email or password.',
      });
      return;
    }

    stage = 'password-comparison';
    const passwordMatches = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!passwordMatches) {
      res.status(401).json({
        status: 'error',
        message: 'Invalid email or password.',
      });
      return;
    }

    stage = 'jwt-signing';
    const token = createToken(user.id);

    res.status(200).json({
      status: 'success',
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    logLoginFailure(stage, error);

    res.status(500).json({
      status: 'error',
      message: 'Unable to log in.',
    });
  }
});

export default router;