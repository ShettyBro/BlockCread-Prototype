# BlockCred ZKP Circuits

Circom 2 / PLONK circuits for SRS §85 (FROZEN specs): `CGPA_AT_LEAST`, `QUALIFICATION_MATCH`,
`ACADEMIC_ELIGIBILITY`. Source lives in `src/*.circom`; compiled artifacts (`build/`) and
the Powers-of-Tau ceremony file (`ptau/`) are gitignored (large binaries, deterministically
regenerable from source) — `backend/src/lib/zkp/prover.js` degrades gracefully to
`ZKP_UNAVAILABLE` if they're missing, so this is safe to skip until ZKP proving is
actually needed.

## Prerequisites

- [Circom 2.2.3](https://github.com/iden3/circom/releases) on `PATH` (prebuilt binary,
  no Rust toolchain required — download `circom-<platform>` for your OS).
- `npm install` in this directory (installs `circomlib` + `snarkjs`).

## Build steps (regenerate everything)

```bash
npm install

# 1. Compile all three circuits (R1CS + WASM witness calculator).
circom src/cgpa_at_least.circom --r1cs --wasm --sym -o build
circom src/qualification_match.circom --r1cs --wasm --sym -o build
circom src/academic_eligibility.circom --r1cs --wasm --sym -o build

# 2. Download the Powers-of-Tau ceremony file. Power 14 (2^14=16384 constraints) covers
#    all three circuits with headroom — academic_eligibility alone needs ~4213 PLONK
#    constraints. A real public multi-party ceremony (Polygon Hermez), not a locally
#    faked single-party setup — this is a prototype, so a single-party local
#    contribution would also be acceptable, but reusing a genuine ceremony result is
#    strictly better and no harder.
mkdir -p ptau
curl -L -o ptau/powersOfTau28_hez_final_14.ptau \
  https://storage.googleapis.com/zkevm/ptau/powersOfTau28_hez_final_14.ptau

# 3. PLONK setup per circuit (universal trusted setup — no per-circuit "phase 2"
#    ceremony needed, unlike Groth16). MUST use the snarkjs CLI, not its JS API — the JS
#    API silently swallowed a "circuit too big for this power of tau" error during
#    initial development and wrote a corrupt/truncated .zkey instead of failing loudly;
#    the CLI surfaces the error correctly.
for name in cgpa_at_least qualification_match academic_eligibility; do
  ./node_modules/.bin/snarkjs plonk setup \
    build/$name.r1cs ptau/powersOfTau28_hez_final_14.ptau build/${name}_final.zkey
done

# 4. Organize into the per-circuit directory convention lib/zkp/prover.js expects, and
#    export verification keys.
for name in cgpa_at_least qualification_match academic_eligibility; do
  mkdir -p build/$name
  cp build/${name}_js/${name}.wasm build/$name/circuit.wasm
  cp build/${name}_final.zkey build/$name/circuit_final.zkey
  ./node_modules/.bin/snarkjs zkey export verificationkey \
    build/$name/circuit_final.zkey build/$name/verification_key.json
done

# 5. Seed the zkp_circuits DB rows (reads the verification_key.json files above).
cd ../backend && node scripts/seed-zkp-circuits.js
```

## Verifying the build

```bash
cd ../backend && node test/zkp/run-golden-vectors.js
```

This generates and verifies real proofs (slow: real PLONK proving, ~30-90s per circuit
measured live during development) for both a true statement (must produce a proof that
verifies) and a false statement (must fail to even produce a proof — the circuit's
`=== 1` constraints genuinely enforce each predicate, not merely compute it).
