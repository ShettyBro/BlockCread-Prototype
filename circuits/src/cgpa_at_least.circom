/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
pragma circom 2.0.0;

// Proves knowledge of (credential_binding_field, cgpa_scaled, salt) such that:
//   Poseidon(DOMAIN_CGPA=2, cgpa_scaled, credential_binding_field, salt) == claim_commitment
//   AND cgpa_scaled >= threshold_scaled
// without revealing cgpa_scaled or salt.
include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";

template CgpaAtLeast() {
    // Public inputs
    signal input claim_commitment;
    signal input threshold_scaled;
    signal input credential_binding_field;

    // Private witness
    signal input cgpa_scaled;
    signal input salt;

    var DOMAIN_CGPA = 2;

    component hasher = Poseidon(4);
    hasher.inputs[0] <== DOMAIN_CGPA;
    hasher.inputs[1] <== cgpa_scaled;
    hasher.inputs[2] <== credential_binding_field;
    hasher.inputs[3] <== salt;
    hasher.out === claim_commitment;

    // cgpa_scaled range: 10-100 (CGPA 1.0-10.0 scaled by 10, DB CHECK cgpa BETWEEN 1.0
    // AND 10.0); 16 bits is generously safe for GreaterEqThan's bit-length assumption.
    component geq = GreaterEqThan(16);
    geq.in[0] <== cgpa_scaled;
    geq.in[1] <== threshold_scaled;
    geq.out === 1;
}

component main {public [claim_commitment, threshold_scaled, credential_binding_field]} = CgpaAtLeast();
