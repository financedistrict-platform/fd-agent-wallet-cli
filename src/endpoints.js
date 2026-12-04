'use strict';

const PRODUCTION = Object.freeze({
  authority: 'https://auth.fd.xyz/financedistrict.onmicrosoft.com',
  clientId: '77109def-1265-40e2-93e0-20051cd9a186',
  scopes: 'api://fd-agent-wallet-mcp/mcp:tools openid offline_access',
  services: Object.freeze({
    wallet: Object.freeze(['https://mcp.fd.xyz', 'https://wallet-mcp.fd.xyz']),
    prism: Object.freeze(['https://prism-mcp.fd.xyz']),
  }),
});

const PRODUCTION_AUTHORITY_HOST = new URL(PRODUCTION.authority).host;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const REMOVED_ENV_VARS = ['FDX_MCP_SERVER'];

function parseUrl(value, label) {
  try {
    return new URL(value);
  } catch {
    throw new Error(`Invalid ${label} "${value}"`);
  }
}

function assertAuthorityAllowed(authority) {
  const url = parseUrl(authority, 'Entra authority');
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`Refusing Entra authority ${url.origin}: it must be a plain HTTPS URL`);
  }
}

function isProductionAuthority(authority) {
  return parseUrl(authority, 'Entra authority').host === PRODUCTION_AUTHORITY_HOST;
}

function assertMcpUrlAllowed(mcpServerUrl, authority) {
  const url = parseUrl(mcpServerUrl, 'MCP URL');
  if (url.username || url.password) {
    throw new Error(`Refusing MCP URL ${url.origin}: credentials in the URL are not allowed`);
  }

  if (isProductionAuthority(authority)) {
    const allowed = Object.values(PRODUCTION.services).flat();
    if (!allowed.includes(url.origin)) {
      throw new Error(
        `Refusing to send Finance District production credentials to ${url.origin}. ` +
          `Allowed: ${allowed.join(', ')}`,
      );
    }
    return;
  }

  const loopback = url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !loopback) {
    throw new Error(`Refusing MCP URL ${url.origin}: use HTTPS (HTTP only for localhost)`);
  }
}

function resolveEndpoints(serviceName, env = process.env) {
  const removed = REMOVED_ENV_VARS.filter((key) => env[key]);
  if (removed.length) {
    throw new Error(
      `${removed.join(', ')} is no longer supported. Use FDX_WALLET_MCP_URL / FDX_PRISM_MCP_URL.`,
    );
  }

  if (!Object.hasOwn(PRODUCTION.services, serviceName)) {
    throw new Error(`Unknown MCP service "${serviceName}"`);
  }

  const authority = (env.FDX_AUTHORITY || PRODUCTION.authority).replace(/\/$/, '');
  assertAuthorityAllowed(authority);

  const mcpServerUrl =
    env[`FDX_${serviceName.toUpperCase()}_MCP_URL`] || PRODUCTION.services[serviceName][0];
  assertMcpUrlAllowed(mcpServerUrl, authority);

  return {
    mcpServerUrl,
    entraConfig: {
      authority,
      clientId: env.FDX_CLIENT_ID || PRODUCTION.clientId,
      scopes: env.FDX_SCOPES || PRODUCTION.scopes,
    },
  };
}

module.exports = {
  PRODUCTION,
  resolveEndpoints,
  assertAuthorityAllowed,
  assertMcpUrlAllowed,
};
