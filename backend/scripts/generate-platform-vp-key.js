#!/usr/bin/env node
/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// One-time operator script: generates the platform VP signing key
// (blockcred-vp-v1) and prints the AES-256-GCM encrypted value to set as
// PLATFORM_VP_PRIVATE_KEY in deployment secrets. Requires INSTITUTION_KEY_ENCRYPTION_KEY
// to already be set (the same encryption key institution keys use). Never writes the
// plaintext private key to disk or logs.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const { generateEcdsaP256KeyPair, encryptPrivateKey } = require('../src/lib/keyCrypto');

if (!process.env.INSTITUTION_KEY_ENCRYPTION_KEY) {
  console.error('INSTITUTION_KEY_ENCRYPTION_KEY must be set before generating the platform VP key.');
  process.exit(1);
}

const { publicKeyPem, privateKeyPem } = generateEcdsaP256KeyPair();
const encrypted = encryptPrivateKey(privateKeyPem);

console.log('Platform VP key generated (blockcred-vp-v1).');
console.log('\nSet this in your deployment secrets as PLATFORM_VP_PRIVATE_KEY:');
console.log(encrypted);
console.log('\nPublic key (for reference only -- served automatically at runtime via');
console.log('GET /api/v1/presentation-keys/blockcred-vp-v1):');
console.log(publicKeyPem);
