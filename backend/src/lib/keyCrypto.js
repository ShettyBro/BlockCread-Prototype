/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const ecdsa = require('./crypto/ecdsa');

// Institution private keys are AES-256-GCM encrypted with INSTITUTION_KEY_ENCRYPTION_KEY
// before being stored in institution_keys.private_key_reference. Never persisted,
// logged, or returned as plaintext.
const ENCRYPTION_PREFIX = 'aes256gcm';

function getEncryptionKey() {
  const raw = process.env.INSTITUTION_KEY_ENCRYPTION_KEY;
  // Accept either a 32-byte base64/hex value or derive a 32-byte key via SHA-256
  // so any sufficiently random secret string works without a separate encoding contract.
  return crypto.createHash('sha256').update(raw).digest();
}

function generateEcdsaP256KeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

function encryptPrivateKey(privateKeyPem) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(privateKeyPem, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTION_PREFIX}:${iv.toString('base64')}:${ciphertext.toString('base64')}:${authTag.toString('base64')}`;
}

function decryptPrivateKey(reference) {
  const parts = reference.split(':');
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_PREFIX) {
    throw new Error('Unrecognized private_key_reference format.');
  }
  const [, ivB64, ciphertextB64, tagB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextB64, 'base64')),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}

// Extracts the raw 32-byte EC private scalar from a PKCS8 PEM, for handing to
// lib/crypto/ecdsa.js, which operates on raw scalars/points (not PEM/DER) rather than
// Node's own crypto.sign for ECDSA.
function pemToRawPrivateScalar(privateKeyPem) {
  const jwk = crypto.createPrivateKey(privateKeyPem).export({ format: 'jwk' });
  return Buffer.from(jwk.d, 'base64url');
}

// Extracts the raw uncompressed SEC1 public key point (65 bytes: 0x04 || x || y) from
// an SPKI PEM, for lib/crypto/ecdsa.js verify.
function pemToRawPublicKey(publicKeyPem) {
  const jwk = crypto.createPublicKey(publicKeyPem).export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x04]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
}

// Signs a pre-hashed 32-byte credential_hash buffer. Never re-hashes the input.
// Returns RAW_RS_64 (64 bytes: r‖s, no DER).
function signPrehashedDigest(privateKeyPem, digestBuffer) {
  return ecdsa.sign(digestBuffer, pemToRawPrivateScalar(privateKeyPem));
}

// Derives the SPKI public key PEM from a PKCS8 private key PEM. Used by lib/vpKey.js:
// only the encrypted private key is persisted (PLATFORM_VP_PRIVATE_KEY), so the
// public key is re-derived at load time rather than stored separately.
function privateKeyPemToPublicKeyPem(privateKeyPem) {
  const privateKeyObject = crypto.createPrivateKey(privateKeyPem);
  return crypto.createPublicKey(privateKeyObject).export({ type: 'spki', format: 'pem' });
}

module.exports = {
  generateEcdsaP256KeyPair,
  encryptPrivateKey,
  decryptPrivateKey,
  signPrehashedDigest,
  pemToRawPrivateScalar,
  pemToRawPublicKey,
  privateKeyPemToPublicKeyPem,
};
