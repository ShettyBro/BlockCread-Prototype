// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// SRS §92 (Normative Solidity Contract Interface, FROZEN) + §9 (MASTER_CONTEXT).
/// Stores hashes/context only — no student academic data, PDF, WebP, R2 URL, or full
/// IPFS content is ever written on-chain. Records are never mutated or deleted; there
/// is no un-revoke operation (D-015, D-045).
///
/// getCertificate/getMerkleBatch return types are not specified in SRS §92.4 (the
/// document itself uses `returns (...)`) — the structs below are the minimum-necessary
/// design filling that gap.
contract BlockCredRegistry is AccessControl, Pausable {
    bytes32 public constant BLOCKCRED_WRITER_ROLE = keccak256("BLOCKCRED_WRITER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    struct CertificateRecord {
        bytes32 credentialHash;
        bytes32 institutionIdHash;
        bytes32 issuerKeyIdHash;
        bytes32 artifactHash;
        uint64 issuedAt;
        bool revoked;
        uint64 revokedAt;
        bool exists;
    }

    struct MerkleBatchRecord {
        bytes32 merkleRoot;
        uint32 certificateCount;
        uint64 anchoredAt;
        bool exists;
    }

    mapping(bytes32 => CertificateRecord) private _certificates;
    mapping(bytes32 => MerkleBatchRecord) private _merkleBatches;

    event CertificateAnchored(
        bytes32 indexed certificateIdHash,
        bytes32 credentialHash,
        bytes32 institutionIdHash,
        bytes32 issuerKeyIdHash,
        bytes32 artifactHash,
        uint64 issuedAt
    );
    event CertificateRevoked(bytes32 indexed certificateIdHash, uint64 revokedAt);
    event MerkleRootAnchored(
        bytes32 indexed batchIdHash,
        bytes32 merkleRoot,
        uint32 certificateCount,
        uint64 anchoredAt
    );

    constructor(address admin) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(BLOCKCRED_WRITER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
    }

    /// SRS §92.1. Reverts if this certificateIdHash was already anchored — anchors are
    /// immutable and never overwritten.
    function anchorCertificate(
        bytes32 certificateIdHash,
        bytes32 credentialHash,
        bytes32 institutionIdHash,
        bytes32 issuerKeyIdHash,
        bytes32 artifactHash,
        uint64 issuedAt
    ) external onlyRole(BLOCKCRED_WRITER_ROLE) whenNotPaused {
        require(!_certificates[certificateIdHash].exists, "BlockCredRegistry: certificate already anchored");

        _certificates[certificateIdHash] = CertificateRecord({
            credentialHash: credentialHash,
            institutionIdHash: institutionIdHash,
            issuerKeyIdHash: issuerKeyIdHash,
            artifactHash: artifactHash,
            issuedAt: issuedAt,
            revoked: false,
            revokedAt: 0,
            exists: true
        });

        emit CertificateAnchored(certificateIdHash, credentialHash, institutionIdHash, issuerKeyIdHash, artifactHash, issuedAt);
    }

    /// SRS §92.2. "There is no un-revoke operation" — reverts if already revoked or
    /// never anchored.
    function revokeCertificate(bytes32 certificateIdHash, uint64 revokedAt)
        external
        onlyRole(BLOCKCRED_WRITER_ROLE)
        whenNotPaused
    {
        CertificateRecord storage record = _certificates[certificateIdHash];
        require(record.exists, "BlockCredRegistry: certificate not anchored");
        require(!record.revoked, "BlockCredRegistry: certificate already revoked");

        record.revoked = true;
        record.revokedAt = revokedAt;

        emit CertificateRevoked(certificateIdHash, revokedAt);
    }

    /// SRS §92.3. Reverts if this batchIdHash was already anchored.
    function anchorMerkleRoot(
        bytes32 batchIdHash,
        bytes32 merkleRoot,
        uint32 certificateCount,
        uint64 anchoredAt
    ) external onlyRole(BLOCKCRED_WRITER_ROLE) whenNotPaused {
        require(!_merkleBatches[batchIdHash].exists, "BlockCredRegistry: batch already anchored");

        _merkleBatches[batchIdHash] = MerkleBatchRecord({
            merkleRoot: merkleRoot,
            certificateCount: certificateCount,
            anchoredAt: anchoredAt,
            exists: true
        });

        emit MerkleRootAnchored(batchIdHash, merkleRoot, certificateCount, anchoredAt);
    }

    /// SRS §92.4. `exists = false` for an unanchored certificateIdHash (the caller —
    /// VerificationService step 9 — treats this as BLOCKCHAIN_UNCONFIRMED).
    function getCertificate(bytes32 certificateIdHash) external view returns (CertificateRecord memory) {
        return _certificates[certificateIdHash];
    }

    /// SRS §92.4. `exists = false` for an unanchored batchIdHash.
    function getMerkleBatch(bytes32 batchIdHash) external view returns (MerkleBatchRecord memory) {
        return _merkleBatches[batchIdHash];
    }

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }
}
