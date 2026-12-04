const { PRODUCTION, resolveEndpoints } = require('./endpoints');
const { createClientFromEnv } = require('./factory');
const { FdxClient } = require('./fdx-client');
const { MCPAuthClient } = require('./mcp-auth');
const { MCPClient } = require('./mcp-client');
const { getService, getServiceNames, SERVICES } = require('./mcp-registry');

module.exports = {
  FdxClient,
  MCPAuthClient,
  MCPClient,
  createClientFromEnv,
  resolveEndpoints,
  PRODUCTION,
  getService,
  getServiceNames,
  SERVICES,
};
