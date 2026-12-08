/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
pragma circom 2.0.0;

// Proves knowledge of (credential_binding_field, qualification_id_field, salt) such that:
//   Poseidon(DOMAIN_QUALIFICATION=1, qualification_id_field, credential_binding_field, salt) == claim_commitment
//   AND qualification_id_field == expected_qualification_id_field
// without revealing qualification_id_field or salt (the equality check itself only
// confirms a match against a publicly-supplied expected value, never discloses which
// qualification it is beyond that comparison).
include "../node_modules/circomlib/circuits/poseidon.circom";

template QualificationMatch() {
    // Public inputs
    signal input claim_commitment;
    signal input expected_qualification_id_field;
    signal input credential_binding_field;

    // Private witness
    signal input qualification_id_field;
    signal input salt;

    var DOMAIN_QUALIFICATION = 1;

    component hasher = Poseidon(4);
    hasher.inputs[0] <== DOMAIN_QUALIFICATION;
    hasher.inputs[1] <== qualification_id_field;
    hasher.inputs[2] <== credential_binding_field;
    hasher.inputs[3] <== salt;
    hasher.out === claim_commitment;

    qualification_id_field === expected_qualification_id_field;
}

component main {public [claim_commitment, expected_qualification_id_field, credential_binding_field]} = QualificationMatch();
