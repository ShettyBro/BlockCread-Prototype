const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { leaf, buildTree, generateProof } = require('../lib/crypto/merkle');
const { certIdHashBytes } = require('../lib/crypto/hash');
const registry = require('../lib/blockchain/registry');

function sha256hexOf(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

// SRS §21/§72.12/§74/§93 (FROZEN) + roadmap M7: after a bulk batch's individual
// certificates have each already gone through the full single-certificate pipeline
// (ArtifactService.processCertificateArtifacts, including its own individual on-chain
// anchor — SRS §83.1 step 10 is unconditional for every certificate, bulk or not), this
// builds one additional Merkle tree over the successfully-issued certificates in the
// batch and anchors a single root on the configured EVM network (Ethereum Sepolia at
// present; originally Polygon Amoy) (SRS §83.1 step 11, "if bulk, verify
// Merkle proof/root" — additive to, not a replacement for, step 10).
//
// batchIdHash formula is not specified anywhere in the SRS (same class of gap as the
// getCertificate/getMerkleBatch return shape) — SHA-256(UTF-8(batch_id)) was chosen to
// match every other *_id_hash formula already frozen elsewhere (certificateIdHash,
// institutionIdHash, issuerKeyIdHash all follow this exact pattern).
//
// `bulkIssuanceBatchId` is used to derive a deterministic `merkle_batches.batch_id`
// (`bulk-<bulkIssuanceBatchId>`) so a retried BULK_CERTIFICATE_ISSUANCE job reuses the
// same Merkle batch row instead of re-anchoring (and re-spending gas on) an already-
// CONFIRMED root.
async function buildAndAnchorMerkleBatch(institutionId, bulkIssuanceBatchId, certificateVersionIds) {
  if (!certificateVersionIds.length) {
    return null;
  }

  const derivedBatchId = `bulk-${bulkIssuanceBatchId}`;

  const existing = await prisma.merkle_batches.findUnique({ where: { batch_id: derivedBatchId } });
  if (existing && existing.status === 'CONFIRMED') {
    return existing;
  }

  const versions = await prisma.certificate_versions.findMany({ where: { id: { in: certificateVersionIds } } });
  const certificates = await prisma.certificates.findMany({
    where: { id: { in: versions.map((v) => v.certificate_id) } },
  });
  const certificateById = new Map(certificates.map((c) => [c.id, c]));

  // SRS §93.2: sort lexicographically by the 10-char certificate_id BEFORE leaf construction.
  const entries = versions
    .map((version) => ({ version, certificate: certificateById.get(version.certificate_id) }))
    .sort((a, b) => a.certificate.certificate_id.localeCompare(b.certificate.certificate_id));

  const leaves = entries.map(({ version, certificate }) =>
    leaf(Buffer.from(version.credential_hash, 'hex'), certIdHashBytes(certificate.certificate_id)),
  );
  const { root, levels } = buildTree(leaves);
  const rootHex = root.toString('hex');

  const batch =
    existing ||
    (await prisma.merkle_batches.create({
      data: {
        institution_id: institutionId,
        batch_id: derivedBatchId,
        certificate_count: entries.length,
        merkle_root: rootHex,
        status: 'PENDING',
      },
    }));

  let txRow = await prisma.blockchain_transactions.findFirst({
    where: { merkle_batch_id: batch.id, transaction_type: 'MERKLE_ROOT_ANCHOR', status: 'CONFIRMED' },
  });

  if (!txRow) {
    txRow = await prisma.blockchain_transactions.create({
      data: {
        institution_id: institutionId,
        merkle_batch_id: batch.id,
        network: registry.getNetworkEnumValue(),
        contract_address: process.env.POLYGON_CONTRACT_ADDRESS,
        transaction_type: 'MERKLE_ROOT_ANCHOR',
        status: 'PENDING',
        merkle_root: rootHex,
        submitted_at: new Date(),
      },
    });

    const anchoredAtDate = new Date();
    const batchIdHashHex = `0x${sha256hexOf(derivedBatchId)}`;
    let anchorResult;
    try {
      anchorResult = await registry.anchorMerkleRoot(
        batchIdHashHex,
        `0x${rootHex}`,
        entries.length,
        Math.floor(anchoredAtDate.getTime() / 1000),
      );
    } catch (err) {
      await prisma.blockchain_transactions.update({
        where: { id: txRow.id },
        data: { status: 'FAILED', error_message: String(err.message || err).slice(0, 2000) },
      });
      await prisma.merkle_batches.update({ where: { id: batch.id }, data: { status: 'FAILED' } });
      throw err; // retryable by the job processor — a chain/network failure is transient
    }

    txRow = await prisma.blockchain_transactions.update({
      where: { id: txRow.id },
      data: {
        status: 'CONFIRMED',
        transaction_hash: anchorResult.txHash,
        block_number: anchorResult.blockNumber,
        confirmed_at: new Date(),
        confirmations: 1,
      },
    });

    // trg_assert_merkle_batch_proof_count (deferred) requires exactly certificate_count
    // VERIFIED merkle_proofs rows to already exist the moment merkle_batches.status
    // becomes CONFIRMED — both must commit atomically in one transaction.
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < entries.length; i += 1) {
        const { version, certificate } = entries[i];
        await tx.merkle_proofs.create({
          data: {
            batch_id: batch.id,
            certificate_version_id: version.id,
            credential_hash_snapshot: version.credential_hash,
            certificate_id_hash: certIdHashBytes(certificate.certificate_id).toString('hex'),
            leaf_hash: leaves[i].toString('hex'),
            leaf_index: i,
            proof: generateProof(levels, i).map((p) => p.toString('hex')),
            proof_verification_status: 'VERIFIED',
            proof_verified_at: new Date(),
          },
        });
      }

      await tx.merkle_batches.update({
        where: { id: batch.id },
        data: { status: 'CONFIRMED', blockchain_transaction_id: txRow.id, anchored_at: anchoredAtDate },
      });
    });
  }

  return prisma.merkle_batches.findUnique({ where: { id: batch.id } });
}

module.exports = { buildAndAnchorMerkleBatch };
