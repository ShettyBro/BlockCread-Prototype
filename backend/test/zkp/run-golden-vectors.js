// Golden vector regression suite for the M9 ZKP library (SRS §85, §97.2, §97.8 — FROZEN
// contracts). Same self-generated-then-locked-baseline pattern as
// test/crypto/run-golden-vectors.js (see that file's header for the full rationale).
//
// PLONK proofs are randomized (blinded) per generation, so proof *bytes* are never
// byte-identical across runs even for the same witness — the deterministic invariants
// checked here are: (1) Poseidon commitment values for fixed inputs, (2) circuit public
// signals for fixed witnesses, (3) proof validity itself (a fresh proof for a
// TRUE statement always verifies; witness generation for a FALSE statement always
// fails). The Poseidon implementation itself was additionally cross-validated live
// against the actual compiled Poseidon(4) circuit (bit-for-bit identical output for
// inputs [1,2,3,4]) before being locked in.
//
// Run with: node test/zkp/run-golden-vectors.js (slow: real PLONK proving, ~30-90s per
// circuit measured live in this environment).

const fs = require('fs');
const path = require('path');
const poseidon = require('../../src/lib/zkp/poseidon');
const prover = require('../../src/lib/zkp/prover');
const verifier = require('../../src/lib/zkp/verifier');

const VECTORS_DIR = path.join(__dirname, 'vectors');
let failures = 0;

function check(label, pass, detail) {
  if (!pass) {
    failures += 1;
    console.error(`FAIL: ${label}${detail ? `\n  ${detail}` : ''}`);
  } else {
    console.log(`PASS: ${label}`);
  }
}

function loadOrInit(filename, computed) {
  const filePath = path.join(VECTORS_DIR, filename);
  if (fs.existsSync(filePath)) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  fs.mkdirSync(VECTORS_DIR, { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(computed, null, 2)}\n`);
  console.log(`INIT: wrote new golden vector file ${filename} (no prior baseline existed)`);
  return computed;
}

async function main() {
  // ---------------------------------------------------------------------
  // 1. Poseidon commitment — fixed inputs, deterministic output.
  // ---------------------------------------------------------------------
  const fixedCommitment = await poseidon.commitment(2n, 85n, 12345n, 999n);
  const commitmentVector = loadOrInit('poseidon-commitment.json', {
    domainSeparator: '2', claimValue: '85', credentialBindingField: '12345', salt: '999',
    expectedCommitment: fixedCommitment,
  });
  check('Poseidon commitment matches locked baseline', fixedCommitment === commitmentVector.expectedCommitment,
    `expected ${commitmentVector.expectedCommitment}, got ${fixedCommitment}`);

  // ---------------------------------------------------------------------
  // 2. credentialBindingField / credentialBindingHashHex — fixed inputs.
  // ---------------------------------------------------------------------
  const bindingField = await poseidon.credentialBindingField('K7mQ2xP9La', 1);
  const bindingHashHex = poseidon.credentialBindingHashHex('K7mQ2xP9La', 1);
  const bindingVector = loadOrInit('credential-binding.json', {
    certificateId: 'K7mQ2xP9La', versionNumber: 1,
    expectedBindingField: bindingField.toString(),
    expectedBindingHashHex: bindingHashHex,
  });
  check('credentialBindingField matches locked baseline', bindingField.toString() === bindingVector.expectedBindingField);
  check('credentialBindingHashHex matches locked baseline', bindingHashHex === bindingVector.expectedBindingHashHex);
  check('credentialBindingHashHex is 64 lowercase hex chars', /^[0-9a-f]{64}$/.test(bindingHashHex));

  // ---------------------------------------------------------------------
  // 3. CGPA_AT_LEAST — real proof for a TRUE statement (8.5 >= 8.0) must verify.
  // ---------------------------------------------------------------------
  {
    const credBinding = await poseidon.credentialBindingField('GOLDENVEC1', 1);
    const cgpaScaled = 85n;
    const salt = await poseidon.generateSalt();
    const commitment = await poseidon.commitment(2n, cgpaScaled, credBinding, salt);
    const input = {
      claim_commitment: BigInt(`0x${commitment}`).toString(),
      threshold_scaled: '80',
      credential_binding_field: credBinding.toString(),
      cgpa_scaled: cgpaScaled.toString(),
      salt: salt.toString(),
    };
    const { proof, publicSignals } = await prover.generateProof('cgpa_at_least', input);
    const valid = await verifier.verifyProof('cgpa_at_least', publicSignals, proof);
    check('CGPA_AT_LEAST: true statement (8.5 >= 8.0) produces a proof that verifies', valid === true);
    check(
      'CGPA_AT_LEAST: public signals match [claim_commitment, threshold_scaled, credential_binding_field]',
      publicSignals[0] === input.claim_commitment && publicSignals[1] === '80' && publicSignals[2] === credBinding.toString(),
      JSON.stringify(publicSignals),
    );
  }

  // ---------------------------------------------------------------------
  // 4. CGPA_AT_LEAST — a FALSE statement (7.5 >= 8.0) must fail witness generation,
  //    i.e. no proof can be produced for a claim that isn't actually true.
  // ---------------------------------------------------------------------
  {
    const credBinding = await poseidon.credentialBindingField('GOLDENVEC2', 1);
    const cgpaScaled = 75n;
    const salt = await poseidon.generateSalt();
    const commitment = await poseidon.commitment(2n, cgpaScaled, credBinding, salt);
    const input = {
      claim_commitment: BigInt(`0x${commitment}`).toString(),
      threshold_scaled: '80',
      credential_binding_field: credBinding.toString(),
      cgpa_scaled: cgpaScaled.toString(),
      salt: salt.toString(),
    };
    let rejected = false;
    try {
      await prover.generateProof('cgpa_at_least', input);
    } catch {
      rejected = true;
    }
    check('CGPA_AT_LEAST: false statement (7.5 >= 8.0) cannot produce a proof', rejected === true);
  }

  // ---------------------------------------------------------------------
  // 5. QUALIFICATION_MATCH — true statement must verify.
  // ---------------------------------------------------------------------
  {
    const credBinding = await poseidon.credentialBindingField('GOLDENVEC3', 1);
    const qualificationField = await poseidon.reduceMod(BigInt('0x1234567890abcdef1234567890abcdef'));
    const salt = await poseidon.generateSalt();
    const commitment = await poseidon.commitment(1n, qualificationField, credBinding, salt);
    const input = {
      claim_commitment: BigInt(`0x${commitment}`).toString(),
      expected_qualification_id_field: qualificationField.toString(),
      credential_binding_field: credBinding.toString(),
      qualification_id_field: qualificationField.toString(),
      salt: salt.toString(),
    };
    const { proof, publicSignals } = await prover.generateProof('qualification_match', input);
    const valid = await verifier.verifyProof('qualification_match', publicSignals, proof);
    check('QUALIFICATION_MATCH: true statement produces a proof that verifies', valid === true);
  }

  console.log(failures === 0 ? `\nAll ZKP golden vector checks passed.` : `\n${failures} ZKP golden vector check(s) FAILED.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error('ZKP golden vector suite crashed:', e);
  process.exitCode = 1;
});
