const assert = require('node:assert');
const { describe, it } = require('node:test');

const { getService, getServiceNames, SERVICES } = require('../src/mcp-registry');

describe('mcp-registry', () => {
  it('returns wallet MCP config', () => {
    const mcp = getService('wallet');
    assert.strictEqual(mcp.name, 'Finance District Agent Wallet');
  });

  it('returns prism MCP config', () => {
    const mcp = getService('prism');
    assert.strictEqual(mcp.name, 'Finance District Prism Payment Gateway');
  });

  it('throws on unknown MCP service', () => {
    assert.throws(() => getService('unknown'), /Unknown MCP service "unknown"/);
  });

  it('error message lists available services', () => {
    assert.throws(() => getService('bad'), /Available: wallet, prism/);
  });

  it('lists all MCP service names', () => {
    const names = getServiceNames();
    assert.deepStrictEqual(names, ['wallet', 'prism']);
  });

  it('SERVICES object has expected keys', () => {
    assert.ok(SERVICES.wallet);
    assert.ok(SERVICES.prism);
    assert.strictEqual(Object.keys(SERVICES).length, 2);
  });
});
