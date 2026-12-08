/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const { startProcessorLoop, stopProcessorLoop } = require('./lib/jobProcessor');

function startProcessor() {
  console.log('BlockCred async processor ready');
  startProcessorLoop();
}

function stopProcessor() {
  return stopProcessorLoop();
}

module.exports = { startProcessor, stopProcessor };
