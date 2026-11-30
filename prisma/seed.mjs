// Creates (or updates) the admin account from ADMIN_EMAIL / ADMIN_PASSWORD.
// Runs automatically on every Vercel build (scripts/setup-db.mjs), or by hand: npm run db:seed
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) first.');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.user.upsert({
    where: { email },
    // The password is only set when the account is first created, so a password changed later
    // isn't reset on every deploy. Set ADMIN_FORCE_PASSWORD=1 for one deploy to reset it.
    update: {
      role: 'ADMIN',
      banned: false,
      ...(process.env.ADMIN_FORCE_PASSWORD === '1' ? { passwordHash, sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null } : {}),
      // Lost the phone with your authenticator app? Set ADMIN_RESET_2FA=1 for one deploy to turn two-step login off.
      ...(process.env.ADMIN_RESET_2FA === '1' ? { totpEnabled: false, totpSecret: null, totpLastStep: 0, sessionVersion: { increment: 1 } } : {}),
    },
    create: { name: 'Admin', email, passwordHash, role: 'ADMIN' },
  });

  // Starter categories (only added when there are none yet)
  if ((await prisma.category.count()) === 0) {
    const cats = [
      ['Instagram', '📸'], ['Facebook', '📘'], ['TikTok', '🎵'], ['Twitter / X', '🐦'],
      ['Texting apps', '💬'], ['Email accounts', '✉️'], ['VPN & tools', '🛡️'], ['Others', '📦'],
    ];
    await prisma.category.createMany({ data: cats.map(([name, emoji], i) => ({ name, emoji, order: i })) });
  }
  console.log(`Admin ready: ${admin.email}. Log in at /login and you'll land on /admin.`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
