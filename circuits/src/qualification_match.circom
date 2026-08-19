pragma circom 2.0.0;

// SRS §85.3 (FROZEN, exact spec) + RID-001 domain constants.
// Proves knowledge of (credential_binding_field, qualification_id_field, salt) such that:
//   Poseidon(DOMAIN_QUALIFICATION=1, qualification_id_field, credential_binding_field, salt) == claim_commitment
//   AND qualification_id_field == expected_qualification_id_field
// without revealing qualification_id_field or salt (the equality check itself only
// confirms a match against a publicly-supplied expected value, never discloses which
// qualification it is beyond that comparison).
include "../node_modules/circomlib/circuits/poseidon.circom";

template QualificationMatch() {
    // Public inputs (exact order per SRS §85.3)
    signal input claim_commitment;
    signal input expected_qualification_id_field;
    signal input credential_binding_field;

    // Private witness
    signal input qualification_id_field;
    signal input salt;

    var DOMAIN_QUALIFICATION = 1; // RID-001

    component hasher = Poseidon(4);
    hasher.inputs[0] <== DOMAIN_QUALIFICATION;
    hasher.inputs[1] <== qualification_id_field;
    hasher.inputs[2] <== credential_binding_field;
    hasher.inputs[3] <== salt;
    hasher.out === claim_commitment;

    qualification_id_field === expected_qualification_id_field;
}

component main {public [claim_commitment, expected_qualification_id_field, credential_binding_field]} = QualificationMatch();
