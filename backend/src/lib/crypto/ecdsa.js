const { p256 } = require('@noble/curves/nist.js');

// SRS §70.7, §84.2, §97.3: ECDSA P-256/secp256r1, deterministic RFC6979, RAW_RS_64
// (r||s, exactly 64 bytes, NO DER).
//
// CRITICAL: `prehash: false` is required on every call. @noble/curves defaults to
// `prehash: true` (re-hashes its input internally before signing) — using the default
// here would silently double-hash `credential_hash`, which is already a 32-byte SHA-256
// digest (R-006). Verified empirically against Node's crypto (non-deterministic by
// default, ruled out) and independently cross-validated against the OpenSSL 3.5.7 CLI
// (`openssl dgst -sha256 -verify`) before adoption.

function assertDigest32(digestBuffer, label) {
  if (!Buffer.isBuffer(digestBuffer) || digestBuffer.length !== 32) {
    throw new Error(`${label} must be a 32-byte prehashed Buffer, got ${digestBuffer?.length ?? typeof digestBuffer} bytes.`);
  }
}

// sign(credentialHashBuffer32, privateKeyScalar) -> 64-byte Buffer (r||s), NO DER.
// privateKeyScalar is the raw 32-byte EC private key scalar (not a PEM string).
function sign(credentialHashBuffer32, privateKeyScalar) {
  assertDigest32(credentialHashBuffer32, 'credentialHashBuffer32');
  const sig = p256.sign(credentialHashBuffer32, privateKeyScalar, { prehash: false });
  return Buffer.from(sig);
}

// verify(credentialHashBuffer32, sig64, publicKeyBytes) -> boolean.
// publicKeyBytes is the raw SEC1 public key point (compressed 33 bytes or uncompressed
// 65 bytes), not a PEM string.
function verify(credentialHashBuffer32, sig64, publicKeyBytes) {
  assertDigest32(credentialHashBuffer32, 'credentialHashBuffer32');
  if (!Buffer.isBuffer(sig64) || sig64.length !== 64) {
    throw new Error(`sig64 must be exactly 64 bytes (RAW_RS_64), got ${sig64?.length}.`);
  }
  return p256.verify(sig64, credentialHashBuffer32, publicKeyBytes, { prehash: false });
}

module.exports = { sign, verify };
