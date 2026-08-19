const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

// SRS §9 (the frozen contract): 10-char Base62, case-sensitive, randomly generated, not
// derived from student data, not a cryptographic hash. The roadmap suggests
// randomBytes(8) mapped to "first 10 chars", which is ambiguous (8 bytes maps 1:1 to only
// 8 alphabet characters, not 10) — using randomBytes(10), one byte per output character
// via modulo, satisfies the actual frozen SRS §9 contract exactly and more simply. A
// small modulo bias (256 % 62 != 0) is acceptable: this is a convenience lookup key, not
// a cryptographic secret (SRS §55).
function generateCertificateId() {
  const bytes = crypto.randomBytes(10);
  let id = '';
  for (let i = 0; i < 10; i += 1) {
    id += ALPHABET[bytes[i] % 62];
  }
  return id;
}

module.exports = { generateCertificateId };
