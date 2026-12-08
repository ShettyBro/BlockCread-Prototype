/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
pragma circom 2.0.0;

// mirrors cgpa_at_least.circom's exact structure (same domain
// constants already used by CommitmentService.js/academic_eligibility.circom).
// Proves knowledge of (credential_binding_field, backlogs, salt) such that:
//   Poseidon(DOMAIN_BACKLOGS=3, backlogs, credential_binding_field, salt) == claim_commitment
//   AND backlogs <= maximum_backlogs
// without revealing backlogs or salt.
include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";

template BacklogsAtMost() {
    // Public inputs
    signal input claim_commitment;
    signal input maximum_backlogs;
    signal input credential_binding_field;

    // Private witness
    signal input backlogs;
    signal input salt;

    var DOMAIN_BACKLOGS = 3;

    component hasher = Poseidon(4);
    hasher.inputs[0] <== DOMAIN_BACKLOGS;
    hasher.inputs[1] <== backlogs;
    hasher.inputs[2] <== credential_binding_field;
    hasher.inputs[3] <== salt;
    hasher.out === claim_commitment;

    // backlogs range: 0-20 (DB CHECK backlogs BETWEEN 0 AND 20); 16 bits is generously
    // safe for LessEqThan's bit-length assumption.
    component leq = LessEqThan(16);
    leq.in[0] <== backlogs;
    leq.in[1] <== maximum_backlogs;
    leq.out === 1;
}

component main {public [claim_commitment, maximum_backlogs, credential_binding_field]} = BacklogsAtMost();
