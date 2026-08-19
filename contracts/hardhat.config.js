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
    // Deploy-tool-only network vars (SEPOLIA_*), kept distinct from the runtime app's
    // frozen POLYGON_* env-var list — this config file is a one-time developer deploy
    // tool, not the running application, so it doesn't need to reuse those names.
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || '',
      accounts: process.env.SEPOLIA_RELAYER_PRIVATE_KEY ? [process.env.SEPOLIA_RELAYER_PRIVATE_KEY] : [],
      chainId: 11155111,
    },
  },
};
