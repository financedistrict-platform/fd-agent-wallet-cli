const SERVICES = {
  wallet: {
    name: 'Finance District Agent Wallet',
  },
  prism: {
    name: 'Finance District Prism Payment Gateway',
  },
};

function getService(name) {
  const mcp = SERVICES[name];
  if (!mcp) {
    const available = Object.keys(SERVICES).join(', ');
    throw new Error(`Unknown MCP service "${name}". Available: ${available}`);
  }
  return mcp;
}

function getServiceNames() {
  return Object.keys(SERVICES);
}

module.exports = { getService, getServiceNames, SERVICES };
