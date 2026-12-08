/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { generateEcdsaP256KeyPair, encryptPrivateKey, decryptPrivateKey, signPrehashedDigest } = require('../lib/keyCrypto');

// Each institution has exactly one active ECDSA P-256 signing key.
// Enforced by the DB partial unique index uq_institution_one_active_key.
//
// institution_keys.cryptographic_profile_id must be set to BC-CRED-V1:
// trg_validate_issuer_key_profile on certificate_versions rejects any UPDATE that sets
// a certificate_version's cryptographic_profile_id unless the referenced
// institution_keys row has the same cryptographic_profile_id. Leaving it NULL here
// would silently block every future certificate signature write.
async function generateInstitutionKey(institutionId, tx = prisma) {
  const { publicKeyPem, privateKeyPem } = generateEcdsaP256KeyPair();
  const encryptedReference = encryptPrivateKey(privateKeyPem);
  const profile = await tx.cryptographic_profiles.findUnique({ where: { profile_id: 'BC-CRED-V1' } });

  const key = await tx.institution_keys.create({
    data: {
      institution_id: institutionId,
      key_id: `key-${institutionId}-v1`,
      algorithm: 'ECDSA',
      curve: 'secp256r1',
      signing_scheme: 'ECDSA-P256-SHA256',
      canonicalization_version: 'v1',
      public_key: publicKeyPem,
      private_key_reference: encryptedReference,
      key_version: 1,
      status: 'ACTIVE',
      cryptographic_profile_id: profile.id,
    },
  });

  // Never log or return the plaintext private key; only non-sensitive metadata.
  return { id: key.id, keyId: key.key_id, publicKey: key.public_key, keyVersion: key.key_version };
}

// Loads and decrypts the institution's active signing key, signs a prehashed 32-byte
// credential_hash buffer, and discards the decrypted key material immediately.
// input must already be the 32-byte hash: never re-hashed here.
async function loadAndSign(institutionId, credentialHashBuffer) {
  const key = await prisma.institution_keys.findFirst({
    where: { institution_id: institutionId, status: 'ACTIVE' },
  });
  if (!key) {
    throw new Error(`No ACTIVE signing key found for institution ${institutionId}.`);
  }

  let privateKeyPem = decryptPrivateKey(key.private_key_reference);
  try {
    const signature = signPrehashedDigest(privateKeyPem, credentialHashBuffer);
    return { signature, keyId: key.id };
  } finally {
    privateKeyPem = null; // best-effort: drop the reference so it's eligible for GC promptly
  }
}

module.exports = { generateInstitutionKey, loadAndSign };
