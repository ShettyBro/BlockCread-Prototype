/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const { buildPoseidon } = require('circomlibjs');

// Poseidon_t5_BN254 (arity-4 inputs, i.e. circomlib's Poseidon(4) template, t=5
// internal state). Cross-validated against the actual compiled Poseidon(4) Circom
// circuit, not just trusted from the library docs: a witness computed for inputs
// [1,2,3,4] produced the bit-for-bit identical field element as circomlibjs's
// buildPoseidon, the same independent-implementation check used for the ECDSA code.
let poseidonInstance;
async function getPoseidon() {
  if (!poseidonInstance) {
    poseidonInstance = await buildPoseidon();
  }
  return poseidonInstance;
}

function bytesToBigIntBE(buf) {
  return BigInt(`0x${buf.toString('hex')}`);
}

async function fieldModulus() {
  const poseidon = await getPoseidon();
  return poseidon.F.p;
}

async function reduceMod(value) {
  const p = await fieldModulus();
  return ((value % p) + p) % p;
}

// The raw (unreduced) hex digest: this is what credential_claim_commitments.
// credential_binding_hash stores, and it's exactly what the DB trigger
// validate_claim_commitment independently recomputes via
// encode(digest(convert_to(cert_id || ':' || version, 'UTF8'), 'sha256'), 'hex') to
// check against. Field reduction (below) only happens for the value actually fed into
// the Poseidon circuit input, never for what's persisted in this column.
function credentialBindingHashHex(certificateId, versionNumber) {
  return crypto.createHash('sha256').update(`${certificateId}:${versionNumber}`, 'utf8').digest('hex');
}

// credential_binding_field = SHA-256(UTF-8(certificateId:versionNumber)), reduced to a
// BigInt mod the BN254 field: the Poseidon circuit input value, distinct from the
// unreduced hex stored in credential_binding_hash.
async function credentialBindingField(certificateId, versionNumber) {
  const digest = crypto.createHash('sha256').update(`${certificateId}:${versionNumber}`, 'utf8').digest();
  return reduceMod(bytesToBigIntBE(digest));
}

// SALT = crypto.randomBytes(32) → BigInt → reduced mod BN254 field.
async function generateSalt() {
  return reduceMod(bytesToBigIntBE(crypto.randomBytes(32)));
}

// commitment = Poseidon_t5_BN254(DOMAIN_X, CLAIM_VALUE, credential_binding_field, SALT)
// -> 32-byte hex (CHAR(64), matching the SHA-256-hex convention used everywhere else
// in this codebase: credential_claim_commitments.claim_commitment).
async function commitment(domainSeparator, claimValue, credentialBindingFieldValue, salt) {
  const poseidon = await getPoseidon();
  const hash = poseidon([domainSeparator, claimValue, credentialBindingFieldValue, salt]);
  return poseidon.F.toString(hash, 16).padStart(64, '0');
}

module.exports = {
  getPoseidon,
  credentialBindingField,
  credentialBindingHashHex,
  generateSalt,
  commitment,
  reduceMod,
  bytesToBigIntBE,
};
