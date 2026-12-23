import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';

async function seed() {
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      displayName: 'Islami Bank Bangladesh PLC',
      subtitle: 'Bank Statement QR Verification Portal',
      logoPath: '',
      primaryColor: '#14532d',
      defaultExpiryDays: 90,
      autoExpireEnabled: true,
    },
  });

  const existingAdmin = await prisma.admin.findFirst({
    where: {
      OR: [{ email: env.DEMO_ADMIN_EMAIL.toLowerCase() }, { username: env.DEMO_ADMIN_USERNAME }],
    },
  });

  if (!existingAdmin) {
    const rawPassword = env.DEMO_ADMIN_PASSWORD;
    if (!rawPassword && env.NODE_ENV === 'production') {
      throw new Error('DEMO_ADMIN_PASSWORD must be provided in production before running seed.');
    }
    const passwordToHash = rawPassword || 'Admin@123';
    const passwordHash = await bcrypt.hash(passwordToHash, 10);

    await prisma.admin.create({
      data: {
        username: env.DEMO_ADMIN_USERNAME,
        email: env.DEMO_ADMIN_EMAIL.toLowerCase(),
        fullName: env.DEMO_ADMIN_NAME,
        role: 'Chief Verification Officer',
        department: 'Statement Compliance & Audit',
        phone: '+1 (555) 234-8910',
        bio: 'Administrator account for Islami Bank Statement QR Verification Portal.',
        passwordHash,
      },
    });
  }

  // Provision separate dedicated demo evaluation user cleanly without overwriting main admin
  if (env.ENABLE_DEMO_LOGIN && env.NODE_ENV !== 'production') {
    const existingDemo = await prisma.admin.findFirst({
      where: {
        OR: [
          { email: env.DEMO_CLIENT_EMAIL.toLowerCase() },
          { username: env.DEMO_CLIENT_USERNAME },
        ],
      },
    });

    if (!existingDemo) {
      const demoPassword = env.DEMO_CLIENT_PASSWORD;
      if (!demoPassword) {
        throw new Error('DEMO_CLIENT_PASSWORD must be configured when ENABLE_DEMO_LOGIN=true.');
      }
      const demoHash = await bcrypt.hash(demoPassword, 10);
      await prisma.admin.create({
        data: {
          username: env.DEMO_CLIENT_USERNAME,
          email: env.DEMO_CLIENT_EMAIL.toLowerCase(),
          fullName: env.DEMO_CLIENT_NAME,
          role: env.DEMO_CLIENT_ROLE,
          department: 'Staging Evaluation Access',
          phone: '+880 1700-000000',
          bio: 'Dedicated demo evaluation account for staging preview.',
          passwordHash: demoHash,
        },
      });
    }
  }

  console.info('Seed completed successfully (SystemSettings, Primary Admin, and Demo Account verified).');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
