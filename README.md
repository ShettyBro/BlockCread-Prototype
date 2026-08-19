<div align="center">

<img src="frontend/public/logo.png" alt="BlockCred logo" width="96" height="96" />

# BlockCred

**Certificates people can actually trust.**

[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14+-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Ethereum](https://img.shields.io/badge/Ethereum-Sepolia-3C3C3D?logo=ethereum&logoColor=white)](https://ethereum.org)
[![Solidity](https://img.shields.io/badge/Solidity-0.8-363636?logo=solidity&logoColor=white)](https://soliditylang.org)

</div>

---

## What is BlockCred

BlockCred is a decentralized academic credential platform. Institutions issue
cryptographically signed certificates that are anchored on an Ethereum-compatible
blockchain (currently the Sepolia testnet; originally piloted on Polygon Amoy),
stored on IPFS, and independently verifiable by anyone in seconds — without a phone
call to the issuing institution and without trusting a single database that any admin
could quietly edit.

Students keep every certificate they've earned in one place and decide exactly what to
share. Recruiters can request specific details or a zero-knowledge proof of a fact (for
example, "CGPA is above 7.5") without ever seeing the underlying record.

## Status

Backend and frontend are fully implemented and integrated: real PostgreSQL database, real
ECDSA signing, real blockchain anchoring, real IPFS/object storage, real zero-knowledge
proofs, real multi-tenant role-based access control. This is a live-tested prototype, not
a production-hardened, audited, enterprise-scale system — it currently runs on a testnet
blockchain, has no automated test suite, and hasn't had an independent security audit. A
browser extension is planned but not yet started.

## Features

- **Tamper-evident issuance** — every certificate is hashed, signed with the issuing
  institution's own ECDSA key, and anchored to a public blockchain record the moment
  it's issued. Nothing about a valid certificate can be silently altered afterward.
- **Instant public verification** — anyone can check a certificate by ID or QR code and
  get a straight answer, backed by a live re-check of the signature and the on-chain
  record, not a cached result.
- **Zero-knowledge proofs** — a student can prove a specific claim (a minimum CGPA, a
  qualification match, an eligibility threshold) without revealing the full academic
  record, using real Circom/PLONK circuits.
- **W3C Verifiable Credentials & Presentations** — standards-compliant VC/VP issuance
  for interoperability with external verifier tooling.
- **Consent-based sharing** — recruiters request specific fields or proofs; students
  approve, reduce, or reject each request individually. Nothing is shared automatically.
- **Four dedicated portals** — Institution, Student, Recruiter, and Platform Admin, each
  scoped to exactly what that role needs and nothing more.

## Architecture

```
┌───────────────────────┐        ┌────────────────────────────┐
│   React frontend      │  HTTPS │   Express API              │
│  (institution /       │◄──────►│  + internal async job      │
│  student / recruiter  │        │  processor (same process)  │
│  / admin / public)    │        └─────────────┬──────────────┘
└───────────────────────┘                      │
                                                ▼
                        ┌───────────────────────────────────────┐
                        │  PostgreSQL                            │
                        │  Filebase/IPFS (canonical PDF)         │
                        │  Cloudflare R2 (WebP/QR/keys/proofs)   │
                        │  EVM smart contract (anchoring)        │
                        └───────────────────────────────────────┘
```

The backend runs as a single containerized process — the Express API and its
background job processor share one runtime, with no separate worker service or message
queue.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, React Router, Motion |
| Backend | Node.js, Express, Prisma ORM |
| Database | PostgreSQL |
| Blockchain | Solidity smart contract on Ethereum Sepolia (EVM-compatible; originally Polygon Amoy), ethers.js |
| Zero-knowledge proofs | Circom 2, snarkjs (PLONK) |
| Storage | Filebase/IPFS (canonical certificate PDFs), Cloudflare R2 (everything else — S3-compatible API) |
| Auth | JWT access tokens with rotating refresh tokens, role-based access control |

## Project structure

```
├── backend/       Express API + async job processor
├── frontend/      React + Vite web application
├── contracts/     Solidity smart contract + deployment tooling
├── circuits/      Circom zero-knowledge circuits
├── database/      SQL schema
└── docs/          Product and architecture specification
```

## Getting started

### Prerequisites

- Node.js 24+
- A PostgreSQL database
- A Filebase (IPFS) account, for canonical certificate PDF storage
- An S3-compatible object storage bucket (e.g. Cloudflare R2), for everything else
- Access to an Ethereum-compatible (EVM) RPC endpoint for the configured network

### Backend

```bash
cd backend
npm install
cp .env.example .env   # fill in the required values
npm start
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env   # set VITE_API_BASE_URL to your backend
npm run dev
```

### Smart contract

```bash
cd contracts
npm install
npx hardhat compile
```

## Security

- Certificates are signed with ECDSA (P-256), never stored or transmitted with a
  plaintext private key.
- Tenant isolation is enforced at the authorization layer, not left to the UI.
- Zero-knowledge proofs never expose the underlying private witness to any party.
- Revocation is permanent and publicly reflected in verification results.

## License

This project does not currently declare a license. All rights reserved unless
otherwise agreed with the project owner.
