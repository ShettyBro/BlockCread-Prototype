/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Base58 (Bitcoin alphabet) + multibase 'z' prefix, per the W3C Data Integrity spec's
// convention for proof.proofValue. No existing dependency provides this; the algorithm
// is a standard, well-known big-number base conversion (identical in structure to
// every other base58 implementation, e.g. bs58/bitcore), implemented directly rather
// than adding a package for ~30 lines.
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ALPHABET_MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

function base58Encode(buffer) {
  if (buffer.length === 0) return '';
  const digits = [0];
  for (let i = 0; i < buffer.length; i += 1) {
    let carry = buffer[i];
    for (let j = 0; j < digits.length; j += 1) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  // One leading-zero digit is already implicit in the digits=[0] seed; for each
  // additional leading zero byte (bar the last, to avoid double-counting an
  // all-zero buffer), push one more explicit zero digit.
  for (let k = 0; buffer[k] === 0 && k < buffer.length - 1; k += 1) {
    digits.push(0);
  }
  return digits.reverse().map((d) => ALPHABET[d]).join('');
}

function base58Decode(str) {
  if (str.length === 0) return Buffer.alloc(0);
  const bytes = [0];
  for (let i = 0; i < str.length; i += 1) {
    const value = ALPHABET_MAP.get(str[i]);
    if (value === undefined) throw new Error(`Invalid base58 character: ${str[i]}`);
    let carry = value;
    for (let j = 0; j < bytes.length; j += 1) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  // Symmetric to base58Encode: one leading zero byte is already implicit in the
  // bytes=[0] seed; push one more explicit zero byte per additional leading '1'
  // character (bar the last, to avoid double-counting an all-'1' string).
  for (let k = 0; str[k] === ALPHABET[0] && k < str.length - 1; k += 1) {
    bytes.push(0);
  }
  return Buffer.from(bytes.reverse());
}

function multibaseEncode(buffer) {
  return `z${base58Encode(buffer)}`;
}

function multibaseDecode(str) {
  if (!str.startsWith('z')) {
    throw new Error('Unsupported multibase prefix (only base58-btc \'z\' is implemented).');
  }
  return base58Decode(str.slice(1));
}

module.exports = { base58Encode, base58Decode, multibaseEncode, multibaseDecode };
