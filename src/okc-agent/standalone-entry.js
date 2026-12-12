'use strict';

const { OkcAgentRunner, OKC_AGENT_VERSION } = require('./okc-runner');
const { createOkcClient, SUPPORTED, PAVO_SPLIT_FLOW_REV } = require('./client-factory');

// Electron gm-pavo-sale hot-update: require(okc-agent.cjs).createOkcClient(...)
module.exports = {
  createOkcClient,
  SUPPORTED,
  PAVO_SPLIT_FLOW_REV,
  OKC_AGENT_VERSION,
  OkcAgentRunner,
};

function isDirectRun() {
  if (typeof require !== 'undefined' && require.main === module) return true;
  // esbuild CJS bundle: require.main === module her zaman tutmayabilir
  const entry = process.argv[1] ? String(process.argv[1]) : '';
  return /okc-agent\.cjs$/i.test(entry) || process.env.GM_OKC_PANEL_BUNDLE === '1';
}

if (!isDirectRun()) {
  // Modul olarak yuklendi (Electron createOkcClient)
} else {
  const configPath = process.argv[2];
  if (!configPath) {
    console.error('Kullanim: node okc-agent.cjs <config.yaml>');
    process.exit(1);
  }

  let runner = null;

  function shutdown() {
    if (runner) runner.stop();
    setTimeout(() => process.exit(0), 300);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('message', (msg) => {
    if (msg === 'stop') shutdown();
  });

  console.error(`[okc-agent] panel bundle baslatiliyor v${OKC_AGENT_VERSION}`);
  runner = new OkcAgentRunner(configPath);
  runner.run().catch((e) => {
    console.error('[okc-agent] fatal:', e.message || e);
    process.exit(1);
  });
}
