/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
pragma circom 2.0.0;

// mirrors cgpa_at_least.circom's exact structure. New domain constant
// DOMAIN_SEMESTER=5 (scheme: QUALIFICATION=1, CGPA=2, BACKLOGS=3,
// GRADUATION_YEAR=4 were already taken by CommitmentService.js/academic_eligibility.circom).
// Proves knowledge of (credential_binding_field, semester, salt) such that:
//   Poseidon(DOMAIN_SEMESTER=5, semester, credential_binding_field, salt) == claim_commitment
//   AND semester >= minimum_semester
// without revealing semester or salt. "At least" (not exact match) so a claim like
// "currently in final year or beyond" can be proven without pinning the exact semester.
include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";

template SemesterAtLeast() {
    // Public inputs
    signal input claim_commitment;
    signal input minimum_semester;
    signal input credential_binding_field;

    // Private witness
    signal input semester;
    signal input salt;

    var DOMAIN_SEMESTER = 5;

    component hasher = Poseidon(4);
    hasher.inputs[0] <== DOMAIN_SEMESTER;
    hasher.inputs[1] <== semester;
    hasher.inputs[2] <== credential_binding_field;
    hasher.inputs[3] <== salt;
    hasher.out === claim_commitment;

    // semester range: 1-10 (DB CHECK current_semester BETWEEN 1 AND 10); 16 bits is
    // generously safe for GreaterEqThan's bit-length assumption.
    component geq = GreaterEqThan(16);
    geq.in[0] <== semester;
    geq.in[1] <== minimum_semester;
    geq.out === 1;
}

component main {public [claim_commitment, minimum_semester, credential_binding_field]} = SemesterAtLeast();
