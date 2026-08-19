const {
  generateEcdsaP256KeyPair,
  encryptPrivateKey,
  decryptPrivateKey,
  privateKeyPemToPublicKeyPem,
} = require('./keyCrypto');

// A single platform-level ECDSA P-256 key (not owned by any institution) used
// only to sign managed-holder Verifiable Presentations. Encrypted with the same
// INSTITUTION_KEY_ENCRYPTION_KEY mechanism institution keys already use.
//
// There is no table in the locked SQL schema for a platform-level key, and the schema
// isn't editable without explicit permission — a genuine gap the roadmap itself flagged
// as unresolved. Resolved by adding exactly one new environment variable,
// PLATFORM_VP_PRIVATE_KEY, holding the AES-256-GCM encrypted blob, rather than a schema
// addition or a non-persisted key — an explicit, documented exception to the otherwise
// frozen environment variable list.
const VP_KEY_ID = 'blockcred-vp-v1';

let cached;

// If PLATFORM_VP_PRIVATE_KEY is set, decrypts and reuses it (stable across restarts —
// the intended steady-state, generated once via scripts/generate-platform-vp-key.js and
// stored in deployment secrets). If unset, generates an EPHEMERAL key for this process
// only — VP signing still works, but every restart invalidates previously-issued VPs and
// changes the public key served at GET /api/v1/presentation-keys/blockcred-vp-v1, so a
// loud warning is logged with the exact value to persist.
function loadOrCreateVPKey() {
  if (cached) {
    return cached;
  }

  if (process.env.PLATFORM_VP_PRIVATE_KEY) {
    const privateKeyPem = decryptPrivateKey(process.env.PLATFORM_VP_PRIVATE_KEY);
    cached = { keyId: VP_KEY_ID, privateKeyPem, publicKeyPem: privateKeyPemToPublicKeyPem(privateKeyPem) };
    return cached;
  }

  const { publicKeyPem, privateKeyPem } = generateEcdsaP256KeyPair();
  console.warn(
    '[vpKey] PLATFORM_VP_PRIVATE_KEY is not set. Generated an EPHEMERAL platform VP key ' +
      'for this process only -- it will change on every restart, invalidating previously ' +
      'issued VPs. Run `node backend/scripts/generate-platform-vp-key.js` and set the ' +
      'printed value as PLATFORM_VP_PRIVATE_KEY in your deployment secrets to persist it.',
  );
  cached = { keyId: VP_KEY_ID, privateKeyPem, publicKeyPem };
  return cached;
}

module.exports = { loadOrCreateVPKey, VP_KEY_ID };
