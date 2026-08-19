const { startProcessorLoop, stopProcessorLoop } = require('./lib/jobProcessor');

function startProcessor() {
  console.log('BlockCred async processor ready');
  startProcessorLoop();
}

function stopProcessor() {
  return stopProcessorLoop();
}

module.exports = { startProcessor, stopProcessor };
