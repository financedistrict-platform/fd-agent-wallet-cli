'use strict';

const PRODUCTION = Object.freeze({
  authority: 'https://auth.fd.xyz/financedistrict.onmicrosoft.com',
  clientId: '77109def-1265-40e2-93e0-20051cd9a186',
  scopes: 'api://fd-agent-wallet-mcp/mcp:tools openid offline_access',
  signUpUrl: 'https://apps.fd.xyz',
  services: Object.freeze({
    wallet: Object.freeze(['https://mcp.fd.xyz', 'https://wallet-mcp.fd.xyz']),
    prism: Object.freeze(['https://prism-mcp.fd.xyz']),
  }),
});

const PRODUCTION_AUTHORITY_HOST = new URL(PRODUCTION.authority).hostname;
const NON_PRODUCTION_DOMAIN = '1stdigital.tech';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseUrl(value, label) {
  try {
    return new URL(value);
  } catch {
    throw new Error(`Invalid ${label} "${value}"`);
  }
}

function isUnder(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isProductionAuthority(authority) {
  const url = parseUrl(authority, 'Entra authority');
  const plainHttps = url.protocol === 'https:' && !url.username && !url.password && !url.port;
  if (plainHttps && url.hostname === PRODUCTION_AUTHORITY_HOST) return true;
  if (plainHttps && isUnder(url.hostname, NON_PRODUCTION_DOMAIN)) return false;
  throw new Error(
    `Refusing Entra authority ${url.origin}: it must be a Finance District sign-in host over HTTPS`,
  );
}

function assertAuthorityAllowed(authority) {
  isProductionAuthority(authority);
}

function assertMcpUrlAllowed(mcpServerUrl, authority) {
  const production = isProductionAuthority(authority);
  const url = parseUrl(mcpServerUrl, 'MCP URL');
  if (url.username || url.password) {
    throw new Error(`Refusing MCP URL ${url.origin}: credentials in the URL are not allowed`);
  }

  if (production) {
    const allowed = Object.values(PRODUCTION.services).flat();
    if (!allowed.includes(url.origin)) {
      throw new Error(
        `Refusing to send Finance District production credentials to ${url.origin}. ` +
          `Allowed: ${allowed.join(', ')}. ` +
          `To use a non-production environment, set FDX_AUTHORITY as well.`,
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
  if (env.FDX_MCP_SERVER) {
    throw new Error(
      'FDX_MCP_SERVER is no longer supported. Use FDX_WALLET_MCP_URL / FDX_PRISM_MCP_URL, ' +
        'and FDX_AUTHORITY for a non-production environment.',
    );
  }

  if (!Object.hasOwn(PRODUCTION.services, serviceName)) {
    throw new Error(`Unknown MCP service "${serviceName}"`);
  }

  const authority = (env.FDX_AUTHORITY || PRODUCTION.authority).replace(/\/$/, '');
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

// Where accounts are created. A non-production auth.<env> host signs up at apps.<env>.
function resolveSignUpUrl(env = process.env) {
  const authority = env.FDX_AUTHORITY || PRODUCTION.authority;
  if (isProductionAuthority(authority)) return PRODUCTION.signUpUrl;
  const host = new URL(authority).hostname;
  if (!host.startsWith('auth.')) {
    throw new Error(
      `No web sign-up known for ${host}: a non-production authority must be auth.<env>`,
    );
  }
  return `https://apps.${host.slice('auth.'.length)}`;
}

module.exports = {
  PRODUCTION,
  resolveEndpoints,
  resolveSignUpUrl,
  assertAuthorityAllowed,
  assertMcpUrlAllowed,
};
