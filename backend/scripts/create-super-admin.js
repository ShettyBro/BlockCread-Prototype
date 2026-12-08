/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// One-time operator-run bootstrap for the first SUPER_ADMIN account.
// Not an HTTP endpoint — no such endpoint exists, so this is a CLI-only path.
//
// Usage: node scripts/create-super-admin.js <loginId> <password> [displayName]

require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const prisma = require('../src/lib/prisma');
const { hashPassword } = require('../src/lib/password');

async function main() {
  const [loginId, password, displayName] = process.argv.slice(2);

  if (!loginId || !password || password.length < 8) {
    console.error('Usage: node scripts/create-super-admin.js <loginId> <password min 8 chars> [displayName]');
    process.exitCode = 1;
    return;
  }

  const existing = await prisma.platform_users.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (existing) {
    console.error('A SUPER_ADMIN already exists. Refusing to create another via this script.');
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.users.create({
      data: {
        login_id: loginId,
        display_name: displayName || null,
        password_hash: passwordHash,
        status: 'ACTIVE',
        force_password_reset: true,
      },
    });
    await tx.platform_users.create({
      data: { user_id: createdUser.id, role: 'SUPER_ADMIN' },
    });
    return createdUser;
  });

  console.log(`SUPER_ADMIN created: ${user.login_id} (id: ${user.id}). Forced password reset on first login.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
