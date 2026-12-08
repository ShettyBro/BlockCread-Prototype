#!/usr/bin/env node
/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// One-time (idempotent) seed for zkp_circuits rows, matching the compiled circuit
// artifacts at circuits/build/<circuit_identifier>/. Run after compiling/setting up the
// circuits (see circuits/README for the build steps).
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../src/lib/prisma');

const CIRCUITS_BUILD_DIR = path.join(__dirname, '..', '..', 'circuits', 'build');

const CIRCUITS = [
  {
    circuitIdentifier: 'cgpa_at_least',
    name: 'CGPA_AT_LEAST',
    publicInputOrder: ['claim_commitment', 'threshold_scaled', 'credential_binding_field'],
  },
  {
    circuitIdentifier: 'qualification_match',
    name: 'QUALIFICATION_MATCH',
    publicInputOrder: ['claim_commitment', 'expected_qualification_id_field', 'credential_binding_field'],
  },
  {
    circuitIdentifier: 'academic_eligibility',
    name: 'ACADEMIC_ELIGIBILITY',
    publicInputOrder: [
      'qualification_commitment', 'expected_qualification_id_field',
      'cgpa_commitment', 'minimum_cgpa_scaled',
      'backlog_commitment', 'maximum_backlogs',
      'graduation_year_commitment', 'minimum_graduation_year',
      'credential_binding_field',
    ],
  },
];

async function main() {
  for (const c of CIRCUITS) {
    const vkeyPath = path.join(CIRCUITS_BUILD_DIR, c.circuitIdentifier, 'verification_key.json');
    if (!fs.existsSync(vkeyPath)) {
      console.error(`Missing verification_key.json for ${c.circuitIdentifier} at ${vkeyPath} -- skipping.`);
      continue;
    }
    const vkeyContent = fs.readFileSync(vkeyPath, 'utf8');
    const vkeyHash = crypto.createHash('sha256').update(vkeyContent, 'utf8').digest('hex');

    await prisma.zkp_circuits.upsert({
      where: { circuit_identifier_version: { circuit_identifier: c.circuitIdentifier, version: 'v1' } },
      create: {
        name: c.name,
        version: 'v1',
        circuit_identifier: c.circuitIdentifier,
        proving_system: 'PLONK',
        curve: 'BN254',
        commitment_scheme: 'POSEIDON_BN254_ARITY4',
        verification_key_reference: `circuits/build/${c.circuitIdentifier}/verification_key.json`,
        verification_key_hash: vkeyHash,
        public_input_order: c.publicInputOrder,
        proof_serialization: 'SNARKJS_PLONK_JSON_V1',
        status: 'ACTIVE',
      },
      update: {
        verification_key_reference: `circuits/build/${c.circuitIdentifier}/verification_key.json`,
        verification_key_hash: vkeyHash,
        public_input_order: c.publicInputOrder,
        status: 'ACTIVE',
      },
    });
    console.log(`Seeded zkp_circuits row for ${c.circuitIdentifier} (verification_key_hash=${vkeyHash.slice(0, 16)}...)`);
  }
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
