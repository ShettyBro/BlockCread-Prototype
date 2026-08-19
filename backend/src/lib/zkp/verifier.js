const fs = require('fs');
const snarkjs = require('snarkjs');
const { circuitPaths, assertArtifactsExist } = require('./prover');

// SRS §85.5/§97.2: always verify before returning/caching any proof — a proof is never
// trusted merely because `generateProof` succeeded (see ZKPService.js).
async function verifyProof(circuitIdentifier, publicSignals, proof) {
  assertArtifactsExist(circuitIdentifier);
  const { verificationKeyPath } = circuitPaths(circuitIdentifier);
  const verificationKey = JSON.parse(fs.readFileSync(verificationKeyPath, 'utf8'));
  return snarkjs.plonk.verify(verificationKey, publicSignals, proof);
}

module.exports = { verifyProof };
