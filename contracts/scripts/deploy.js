/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const hre = require('hardhat');

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log('Deploying BlockCredRegistry with account:', deployer.address);
  console.log('Account balance:', hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address)), 'native token');

  const BlockCredRegistry = await hre.ethers.getContractFactory('BlockCredRegistry');
  const registry = await BlockCredRegistry.deploy(deployer.address);
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log('BlockCredRegistry deployed to:', address);
  console.log('Deployment tx:', registry.deploymentTransaction().hash);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
