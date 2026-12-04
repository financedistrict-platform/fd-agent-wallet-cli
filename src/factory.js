const os = require('os');
const path = require('path');

const { resolveEndpoints } = require('./endpoints');
const { FdxClient } = require('./fdx-client');
const { getService } = require('./mcp-registry');

function createClientFromEnv(serviceName = 'wallet') {
  getService(serviceName);
  const { mcpServerUrl, entraConfig } = resolveEndpoints(serviceName);

  return new FdxClient({
    mcpServerUrl,
    entraConfig,
    storePath: process.env.FDX_STORE_PATH || path.join(os.homedir(), '.fdx', 'auth.json'),
  });
}

module.exports = { createClientFromEnv };
