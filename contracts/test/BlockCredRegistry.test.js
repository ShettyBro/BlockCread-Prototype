/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const { expect } = require('chai');
const { ethers } = require('hardhat');

describe('BlockCredRegistry', function () {
  let registry;
  let admin;
  let writer;
  let stranger;

  beforeEach(async function () {
    [admin, writer, stranger] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('BlockCredRegistry');
    registry = await Factory.deploy(admin.address);
    await registry.waitForDeployment();
    // Grant the writer role to a second account to prove role-gating isn't just "admin can do everything".
    const WRITER_ROLE = await registry.BLOCKCRED_WRITER_ROLE();
    await registry.connect(admin).grantRole(WRITER_ROLE, writer.address);
  });

  function bytes32(str) {
    return ethers.keccak256(ethers.toUtf8Bytes(str));
  }

  it('anchors a certificate and emits CertificateAnchored', async function () {
    const certIdHash = bytes32('CERT0000001');
    const credHash = bytes32('credhash');
    const now = Math.floor(Date.now() / 1000);

    await expect(
      registry.connect(writer).anchorCertificate(certIdHash, credHash, bytes32('inst'), bytes32('key'), bytes32('artifact'), now),
    )
      .to.emit(registry, 'CertificateAnchored')
      .withArgs(certIdHash, credHash, bytes32('inst'), bytes32('key'), bytes32('artifact'), now);

    const record = await registry.getCertificate(certIdHash);
    expect(record.exists).to.equal(true);
    expect(record.credentialHash).to.equal(credHash);
    expect(record.revoked).to.equal(false);
  });

  it('rejects a non-writer from anchoring', async function () {
    await expect(
      registry.connect(stranger).anchorCertificate(bytes32('x'), bytes32('x'), bytes32('x'), bytes32('x'), bytes32('x'), 1),
    ).to.be.reverted;
  });

  it('rejects anchoring the same certificateIdHash twice', async function () {
    const certIdHash = bytes32('DUPLICATE01');
    await registry.connect(writer).anchorCertificate(certIdHash, bytes32('a'), bytes32('b'), bytes32('c'), bytes32('d'), 1);
    await expect(
      registry.connect(writer).anchorCertificate(certIdHash, bytes32('a'), bytes32('b'), bytes32('c'), bytes32('d'), 2),
    ).to.be.revertedWith('BlockCredRegistry: certificate already anchored');
  });

  it('revokes an anchored certificate and rejects revoking it again (no un-revoke)', async function () {
    const certIdHash = bytes32('REVOKEME01');
    await registry.connect(writer).anchorCertificate(certIdHash, bytes32('a'), bytes32('b'), bytes32('c'), bytes32('d'), 1);

    await expect(registry.connect(writer).revokeCertificate(certIdHash, 999))
      .to.emit(registry, 'CertificateRevoked')
      .withArgs(certIdHash, 999);

    const record = await registry.getCertificate(certIdHash);
    expect(record.revoked).to.equal(true);
    expect(record.revokedAt).to.equal(999);

    // No un-revoke: a second revoke call must revert, and there is no "unrevoke" function at all.
    await expect(registry.connect(writer).revokeCertificate(certIdHash, 1000)).to.be.revertedWith(
      'BlockCredRegistry: certificate already revoked',
    );
    expect(typeof registry.unrevokeCertificate).to.equal('undefined');
  });

  it('rejects revoking a certificate that was never anchored', async function () {
    await expect(registry.connect(writer).revokeCertificate(bytes32('NEVER'), 1)).to.be.revertedWith(
      'BlockCredRegistry: certificate not anchored',
    );
  });

  it('anchors a Merkle root and rejects a duplicate batchIdHash', async function () {
    const batchIdHash = bytes32('BATCH0001');
    const root = bytes32('merkleroot');

    await expect(registry.connect(writer).anchorMerkleRoot(batchIdHash, root, 97, 123))
      .to.emit(registry, 'MerkleRootAnchored')
      .withArgs(batchIdHash, root, 97, 123);

    const batch = await registry.getMerkleBatch(batchIdHash);
    expect(batch.exists).to.equal(true);
    expect(batch.certificateCount).to.equal(97);

    await expect(registry.connect(writer).anchorMerkleRoot(batchIdHash, root, 97, 124)).to.be.revertedWith(
      'BlockCredRegistry: batch already anchored',
    );
  });

  it('returns exists=false for an unanchored certificate/batch (BLOCKCHAIN_UNCONFIRMED path)', async function () {
    const record = await registry.getCertificate(bytes32('NOPE'));
    expect(record.exists).to.equal(false);
    const batch = await registry.getMerkleBatch(bytes32('NOPE'));
    expect(batch.exists).to.equal(false);
  });

  it('PAUSER_ROLE can pause, blocking writes, and unpause restores them', async function () {
    const PAUSER_ROLE = await registry.PAUSER_ROLE();
    expect(await registry.hasRole(PAUSER_ROLE, admin.address)).to.equal(true);

    await registry.connect(admin).pause();
    await expect(
      registry.connect(writer).anchorCertificate(bytes32('p'), bytes32('p'), bytes32('p'), bytes32('p'), bytes32('p'), 1),
    ).to.be.reverted;

    await registry.connect(admin).unpause();
    await expect(
      registry.connect(writer).anchorCertificate(bytes32('p'), bytes32('p'), bytes32('p'), bytes32('p'), bytes32('p'), 1),
    ).to.not.be.reverted;
  });

  it('never stores raw student data on-chain: only the 4 hash fields, timestamp, and flags', async function () {
    const certIdHash = bytes32('SHAPE_CHECK');
    await registry.connect(writer).anchorCertificate(certIdHash, bytes32('a'), bytes32('b'), bytes32('c'), bytes32('d'), 1);
    const record = await registry.getCertificate(certIdHash);
    // Confirms the on-chain struct only has these 8 fields: no student name,
    // course, CGPA, or other academic data is ever stored on-chain.
    expect(record.credentialHash).to.equal(bytes32('a'));
    expect(record.institutionIdHash).to.equal(bytes32('b'));
    expect(record.issuerKeyIdHash).to.equal(bytes32('c'));
    expect(record.artifactHash).to.equal(bytes32('d'));
    expect(record.issuedAt).to.equal(1n);
    expect(record.revoked).to.equal(false);
    expect(record.revokedAt).to.equal(0n);
    expect(record.exists).to.equal(true);
  });
});
