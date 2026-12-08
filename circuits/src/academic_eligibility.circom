/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
pragma circom 2.0.0;

// Combines four single-claim predicates (qualification match, CGPA, backlogs,
// graduation-year thresholds) into one proof, each independently committed with its own salt.
include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";

template AcademicEligibility() {
    // Public inputs
    signal input qualification_commitment;
    signal input expected_qualification_id_field;
    signal input cgpa_commitment;
    signal input minimum_cgpa_scaled;
    signal input backlog_commitment;
    signal input maximum_backlogs;
    signal input graduation_year_commitment;
    signal input minimum_graduation_year;
    signal input credential_binding_field;

    // Private witness
    signal input qualification_id_field;
    signal input cgpa_scaled;
    signal input backlogs;
    signal input graduation_year;
    signal input salt_qualification;
    signal input salt_cgpa;
    signal input salt_backlogs;
    signal input salt_graduation_year;

    var DOMAIN_QUALIFICATION = 1;
    var DOMAIN_CGPA = 2;
    var DOMAIN_BACKLOGS = 3;
    var DOMAIN_GRADUATION_YEAR = 4;

    // Qualification: exact match.
    component qHasher = Poseidon(4);
    qHasher.inputs[0] <== DOMAIN_QUALIFICATION;
    qHasher.inputs[1] <== qualification_id_field;
    qHasher.inputs[2] <== credential_binding_field;
    qHasher.inputs[3] <== salt_qualification;
    qHasher.out === qualification_commitment;
    qualification_id_field === expected_qualification_id_field;

    // CGPA: at-least threshold. 16 bits generously covers the 10-100 scaled range
    // (DB CHECK cgpa BETWEEN 1.0 AND 10.0).
    component cHasher = Poseidon(4);
    cHasher.inputs[0] <== DOMAIN_CGPA;
    cHasher.inputs[1] <== cgpa_scaled;
    cHasher.inputs[2] <== credential_binding_field;
    cHasher.inputs[3] <== salt_cgpa;
    cHasher.out === cgpa_commitment;
    component cgpaGeq = GreaterEqThan(16);
    cgpaGeq.in[0] <== cgpa_scaled;
    cgpaGeq.in[1] <== minimum_cgpa_scaled;
    cgpaGeq.out === 1;

    // Backlogs: at-most threshold (DB CHECK backlogs BETWEEN 0 AND 20).
    component bHasher = Poseidon(4);
    bHasher.inputs[0] <== DOMAIN_BACKLOGS;
    bHasher.inputs[1] <== backlogs;
    bHasher.inputs[2] <== credential_binding_field;
    bHasher.inputs[3] <== salt_backlogs;
    bHasher.out === backlog_commitment;
    component backlogsLeq = LessEqThan(16);
    backlogsLeq.in[0] <== backlogs;
    backlogsLeq.in[1] <== maximum_backlogs;
    backlogsLeq.out === 1;

    // Graduation year: at-least threshold (job_requirement GRADUATION_YEAR range 1900-2200).
    component gHasher = Poseidon(4);
    gHasher.inputs[0] <== DOMAIN_GRADUATION_YEAR;
    gHasher.inputs[1] <== graduation_year;
    gHasher.inputs[2] <== credential_binding_field;
    gHasher.inputs[3] <== salt_graduation_year;
    gHasher.out === graduation_year_commitment;
    component yearGeq = GreaterEqThan(16);
    yearGeq.in[0] <== graduation_year;
    yearGeq.in[1] <== minimum_graduation_year;
    yearGeq.out === 1;
}

component main {public [
    qualification_commitment,
    expected_qualification_id_field,
    cgpa_commitment,
    minimum_cgpa_scaled,
    backlog_commitment,
    maximum_backlogs,
    graduation_year_commitment,
    minimum_graduation_year,
    credential_binding_field
]} = AcademicEligibility();
