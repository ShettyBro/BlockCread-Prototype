/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const fs = require('fs');
const path = require('path');
const snarkjs = require('snarkjs');

// Circuit artifacts live outside backend/, at repo-root
// circuits/build/<circuit_identifier>/{circuit.wasm,circuit_final.zkey,verification_key.json},
// a sibling directory to backend/ the same way contracts/ holds its own Hardhat
// artifacts. If artifacts are absent (e.g. a deployment that never ran the circuit
// build step), this degrades gracefully to ZKP_UNAVAILABLE rather than crashing.
const CIRCUITS_BUILD_DIR = path.join(__dirname, '..', '..', '..', '..', 'circuits', 'build');

class ZkpUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.code = 'ZKP_UNAVAILABLE';
  }
}

function circuitPaths(circuitIdentifier) {
  const dir = path.join(CIRCUITS_BUILD_DIR, circuitIdentifier);
  return {
    wasmPath: path.join(dir, 'circuit.wasm'),
    zkeyPath: path.join(dir, 'circuit_final.zkey'),
    verificationKeyPath: path.join(dir, 'verification_key.json'),
  };
}

function assertArtifactsExist(circuitIdentifier) {
  const { wasmPath, zkeyPath } = circuitPaths(circuitIdentifier);
  if (!fs.existsSync(wasmPath) || !fs.existsSync(zkeyPath)) {
    throw new ZkpUnavailableError(`ZKP circuit artifacts not found for "${circuitIdentifier}".`);
  }
}

// input: an object of { signalName: string|BigInt } matching the circuit's declared
// input signals (both public and private). snarkjs.plonk.fullProve handles both
// witness calculation and PLONK proving. A wrong-shaped input never leaks which
// specific witness value was wrong: a witness-generation failure (including a false
// predicate, e.g. proving CGPA >= threshold when it isn't) surfaces as a generic
// error, exactly what should happen, since an unsatisfiable circuit for false claims
// is the whole point.
async function generateProof(circuitIdentifier, input) {
  assertArtifactsExist(circuitIdentifier);
  const { wasmPath, zkeyPath } = circuitPaths(circuitIdentifier);
  const { proof, publicSignals } = await snarkjs.plonk.fullProve(input, wasmPath, zkeyPath);
  return { proof, publicSignals };
}

module.exports = { generateProof, circuitPaths, assertArtifactsExist, ZkpUnavailableError };
