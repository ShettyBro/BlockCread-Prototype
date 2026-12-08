/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
require('@nomicfoundation/hardhat-toolbox');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

/** @type {import('hardhat/config').HardhatUserConfig} */
module.exports = {
  solidity: {
    version: '0.8.24',
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    amoy: {
      url: process.env.POLYGON_RPC_URL || '',
      accounts: process.env.POLYGON_RELAYER_PRIVATE_KEY ? [process.env.POLYGON_RELAYER_PRIVATE_KEY] : [],
      chainId: Number(process.env.POLYGON_CHAIN_ID) || 80002,
    },
    // Deploy-only network vars (SEPOLIA_*), separate from the app's POLYGON_*
    // vars since this config isn't part of the running app.
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || '',
      accounts: process.env.SEPOLIA_RELAYER_PRIVATE_KEY ? [process.env.SEPOLIA_RELAYER_PRIVATE_KEY] : [],
      chainId: 11155111,
    },
  },
};
