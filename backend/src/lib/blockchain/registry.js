const { ethers } = require('ethers');

// SRS §92 (FROZEN ABI) — BlockCredRegistry. Replaces the temporary mock used before a
// real contract was deployed to Polygon Amoy. Return-type structs for getCertificate/
// getMerkleBatch are the minimum-necessary design, since SRS §92.4 itself specifies no
// return type.
const ABI = [
  'function anchorCertificate(bytes32 certificateIdHash, bytes32 credentialHash, bytes32 institutionIdHash, bytes32 issuerKeyIdHash, bytes32 artifactHash, uint64 issuedAt) external',
  'function revokeCertificate(bytes32 certificateIdHash, uint64 revokedAt) external',
  'function anchorMerkleRoot(bytes32 batchIdHash, bytes32 merkleRoot, uint32 certificateCount, uint64 anchoredAt) external',
  'function getCertificate(bytes32 certificateIdHash) external view returns (tuple(bytes32 credentialHash, bytes32 institutionIdHash, bytes32 issuerKeyIdHash, bytes32 artifactHash, uint64 issuedAt, bool revoked, uint64 revokedAt, bool exists))',
  'function getMerkleBatch(bytes32 batchIdHash) external view returns (tuple(bytes32 merkleRoot, uint32 certificateCount, uint64 anchoredAt, bool exists))',
  'event CertificateAnchored(bytes32 indexed certificateIdHash, bytes32 credentialHash, bytes32 institutionIdHash, bytes32 issuerKeyIdHash, bytes32 artifactHash, uint64 issuedAt)',
  'event CertificateRevoked(bytes32 indexed certificateIdHash, uint64 revokedAt)',
  'event MerkleRootAnchored(bytes32 indexed batchIdHash, bytes32 merkleRoot, uint32 certificateCount, uint64 anchoredAt)',
];

let cachedProvider;
let cachedRelayerContract;
let cachedReadOnlyContract;

// blockchain_transactions.network is a Postgres enum (POLYGON | ETHEREUM) — this project
// runs exactly one active chain at a time (configured entirely via the POLYGON_* env
// vars, whatever chain they actually point to), so the enum value to write is derived
// from POLYGON_NETWORK's label rather than hardcoded, so a future network switch is a
// config-only change, not a code change. Defaults to POLYGON to match every var/route
// name already in place; Sepolia/Ethereum is the one explicit exception.
function getNetworkEnumValue() {
  const label = (process.env.POLYGON_NETWORK || '').toLowerCase();
  if (label === 'sepolia' || label === 'ethereum' || label === 'mainnet-ethereum') return 'ETHEREUM';
  return 'POLYGON';
}

function getProvider() {
  if (!cachedProvider) {
    cachedProvider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
  }
  return cachedProvider;
}

// Relayer wallet — signs and pays gas for writes. SRS §23/MASTER_CONTEXT §8: this is a
// separate identity from any institution's ECDSA signing key.
function getRelayerContract() {
  if (!cachedRelayerContract) {
    const wallet = new ethers.Wallet(process.env.POLYGON_RELAYER_PRIVATE_KEY, getProvider());
    cachedRelayerContract = new ethers.Contract(process.env.POLYGON_CONTRACT_ADDRESS, ABI, wallet);
  }
  return cachedRelayerContract;
}

function getReadOnlyContract() {
  if (!cachedReadOnlyContract) {
    cachedReadOnlyContract = new ethers.Contract(process.env.POLYGON_CONTRACT_ADDRESS, ABI, getProvider());
  }
  return cachedReadOnlyContract;
}

async function anchorCertificate(certificateIdHash, credentialHash, institutionIdHash, issuerKeyIdHash, artifactHash, issuedAt) {
  const contract = getRelayerContract();
  const tx = await contract.anchorCertificate(certificateIdHash, credentialHash, institutionIdHash, issuerKeyIdHash, artifactHash, issuedAt);
  const receipt = await tx.wait();
  return { txHash: receipt.hash, blockNumber: BigInt(receipt.blockNumber) };
}

async function revokeCertificate(certificateIdHash, revokedAt) {
  const contract = getRelayerContract();
  const tx = await contract.revokeCertificate(certificateIdHash, revokedAt);
  const receipt = await tx.wait();
  return { txHash: receipt.hash, blockNumber: BigInt(receipt.blockNumber) };
}

async function anchorMerkleRoot(batchIdHash, merkleRoot, certificateCount, anchoredAt) {
  const contract = getRelayerContract();
  const tx = await contract.anchorMerkleRoot(batchIdHash, merkleRoot, certificateCount, anchoredAt);
  const receipt = await tx.wait();
  return { txHash: receipt.hash, blockNumber: BigInt(receipt.blockNumber) };
}

// Shaped to match mockRegistry.js's { confirmed, revoked } interface so
// VerificationService's step 9 doesn't need to change between the two.
async function getCertificate(certificateIdHash) {
  const contract = getReadOnlyContract();
  const record = await contract.getCertificate(certificateIdHash);
  return {
    confirmed: record.exists,
    revoked: record.revoked,
    credentialHash: record.credentialHash,
    institutionIdHash: record.institutionIdHash,
    issuerKeyIdHash: record.issuerKeyIdHash,
    artifactHash: record.artifactHash,
    issuedAt: record.issuedAt,
  };
}

async function getMerkleBatch(batchIdHash) {
  const contract = getReadOnlyContract();
  const record = await contract.getMerkleBatch(batchIdHash);
  return {
    exists: record.exists,
    merkleRoot: record.merkleRoot,
    certificateCount: record.certificateCount,
    anchoredAt: record.anchoredAt,
  };
}

// Lightweight RPC reachability check for the admin system-status panel — a single
// eth_blockNumber call, not a contract read, so it stays cheap and fast.
async function getChainStatus() {
  const start = Date.now();
  const blockNumber = await getProvider().getBlockNumber();
  return { reachable: true, blockNumber, latencyMs: Date.now() - start };
}

module.exports = {
  anchorCertificate,
  revokeCertificate,
  anchorMerkleRoot,
  getCertificate,
  getMerkleBatch,
  getChainStatus,
  getNetworkEnumValue,
};
