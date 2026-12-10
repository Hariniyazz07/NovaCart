import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../prisma';

async function createAdmin() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!name || !email || !password) {
    throw new Error(
      'Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD before running create-admin.'
    );
  }

  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD must contain at least 12 characters.');
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    if (existingUser.role === 'ADMIN') {
      console.log('An administrator account already exists for this email.');
      return;
    }

    throw new Error(
      'This email belongs to a customer account. Refusing to promote it automatically.'
    );
  }

  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
    },
  });

  console.log(`Administrator account created for ${email}.`);
}

createAdmin()
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : 'Unable to create administrator.';
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
