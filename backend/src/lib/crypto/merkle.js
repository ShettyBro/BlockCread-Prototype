/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const { ethers } = require('ethers');

// OpenZeppelin MerkleProof-compatible sorted-pair tree.
// For two bytes32 static arguments, Solidity's ABI.encode and ABI.encodePacked
// produce identical output (plain 32+32 byte concatenation, no dynamic-type offset
// table needed for static types): verified against ethers.js before relying on it.

function toBuffer32(value) {
  const buf = Buffer.isBuffer(value) ? value : Buffer.from(ethers.getBytes(value));
  if (buf.length !== 32) {
    throw new Error(`Expected exactly 32 bytes, got ${buf.length}.`);
  }
  return buf;
}

// leaf = Keccak-256(ABI.encode(bytes32(credential_hash), bytes32(certificate_id_hash)))
// credentialHash: 32-byte Buffer or 0x-hex string. certificateIdHash: 32-byte Buffer
// (raw SHA-256(UTF-8(certificate_id)); see lib/crypto/hash.js certIdHashBytes).
function leaf(credentialHash, certificateIdHash) {
  const credHashBuf = toBuffer32(credentialHash);
  const certIdHashBuf = toBuffer32(certificateIdHash);
  const packed = ethers.solidityPacked(['bytes32', 'bytes32'], [credHashBuf, certIdHashBuf]);
  return Buffer.from(ethers.getBytes(ethers.keccak256(packed)));
}

// parent = Keccak-256(ABI.encodePacked(min(left,right), max(left,right))): sorted,
// commutative. Odd node is promoted unchanged, never duplicated.
function parent(left, right) {
  const l = toBuffer32(left);
  const r = toBuffer32(right);
  const [lo, hi] = Buffer.compare(l, r) <= 0 ? [l, r] : [r, l];
  const packed = ethers.solidityPacked(['bytes32', 'bytes32'], [lo, hi]);
  return Buffer.from(ethers.getBytes(ethers.keccak256(packed)));
}

// Builds the full tree level-by-level from already-sorted leaves. Certificates must be
// sorted lexicographically by 10-char certificate ID by the caller before leaf
// construction: this function does not re-sort, it only hashes.
// Returns { root, levels } where levels[0] is the leaf array and levels[last] is [root].
function buildTree(sortedLeaves) {
  if (sortedLeaves.length === 0) {
    throw new Error('buildTree requires at least one leaf.');
  }
  const levels = [sortedLeaves.map(toBuffer32)];
  let current = levels[0];
  while (current.length > 1) {
    const next = [];
    for (let i = 0; i < current.length; i += 2) {
      if (i + 1 < current.length) {
        next.push(parent(current[i], current[i + 1]));
      } else {
        next.push(current[i]); // odd node promoted unchanged, not duplicated
      }
    }
    levels.push(next);
    current = next;
  }
  return { root: current[0], levels };
}

// Generates a proof (array of sibling hashes, no position needed since parent is
// commutative/sorted) for the leaf at index in levels (as returned by buildTree).
function generateProof(levels, index) {
  const proof = [];
  let idx = index;
  for (let level = 0; level < levels.length - 1; level += 1) {
    const nodes = levels[level];
    const isRightPair = idx % 2 === 1;
    const siblingIndex = isRightPair ? idx - 1 : idx + 1;
    if (siblingIndex < nodes.length) {
      proof.push(nodes[siblingIndex]);
    }
    // If there's no sibling (odd node promoted unchanged), no proof element is added
    // for this level: the node itself carries forward unchanged.
    idx = Math.floor(idx / 2);
  }
  return proof;
}

// OpenZeppelin MerkleProof.verify-compatible: repeatedly combine with each proof
// element using the same sorted-pair parent function, and compare to root.
function verifyProof(leafHash, proof, root) {
  let computed = toBuffer32(leafHash);
  for (const sibling of proof) {
    computed = parent(computed, sibling);
  }
  return computed.equals(toBuffer32(root));
}

module.exports = { leaf, parent, buildTree, generateProof, verifyProof };
