/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
pragma circom 2.0.0;

// Not part of the production circuit set: kept as the reproducible cross-validation
// harness for backend/src/lib/zkp/poseidon.js. Compile this,
// generate a witness for in=[1,2,3,4], and confirm the output signal equals
// circomlibjs's buildPoseidon()([1n,2n,3n,4n]); both must produce
// 18821383157269793795438455681495246036402687001665670618754263018637548127333.
include "../node_modules/circomlib/circuits/poseidon.circom";

template PoseidonTest() {
    signal input in[4];
    signal output out;
    component p = Poseidon(4);
    for (var i = 0; i < 4; i++) {
        p.inputs[i] <== in[i];
    }
    out <== p.out;
}

component main = PoseidonTest();
