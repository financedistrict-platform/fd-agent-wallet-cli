const assert = require('node:assert');
const { describe, it } = require('node:test');

const {
  PRODUCTION,
  resolveEndpoints,
  resolveSignUpUrl,
  assertMcpUrlAllowed,
} = require('../src/endpoints');

const DEV_AUTHORITY = 'https://auth.example.1stdigital.tech/tenant.onmicrosoft.com';

describe('endpoints', () => {
  it('pins production to Finance District hosts as bare HTTPS origins', () => {
    assert.strictEqual(new URL(PRODUCTION.authority).host, 'auth.fd.xyz');
    for (const origin of Object.values(PRODUCTION.services).flat()) {
      assert.match(origin, /^https:\/\/[a-z0-9-]+\.fd\.xyz$/);
    }
  });

  describe('resolveEndpoints', () => {
    it('defaults to production', () => {
      assert.deepStrictEqual(resolveEndpoints('wallet', {}), {
        mcpServerUrl: 'https://mcp.fd.xyz',
        entraConfig: {
          authority: PRODUCTION.authority,
          clientId: PRODUCTION.clientId,
          scopes: PRODUCTION.scopes,
        },
      });
      assert.strictEqual(resolveEndpoints('prism', {}).mcpServerUrl, 'https://prism-mcp.fd.xyz');
    });

    it('accepts another production MCP host', () => {
      const env = { FDX_WALLET_MCP_URL: 'https://wallet-mcp.fd.xyz/mcp' };
      assert.strictEqual(resolveEndpoints('wallet', env).mcpServerUrl, env.FDX_WALLET_MCP_URL);
    });

    it('accepts any HTTPS or loopback MCP host for a non-production authority', () => {
      for (const url of [
        'https://mcp.dev.example',
        'http://localhost:5000/',
        'http://127.0.0.1:5020',
      ]) {
        const resolved = resolveEndpoints('wallet', {
          FDX_AUTHORITY: DEV_AUTHORITY,
          FDX_CLIENT_ID: 'dev-client',
          FDX_SCOPES: 'openid',
          FDX_WALLET_MCP_URL: url,
        });
        assert.strictEqual(resolved.mcpServerUrl, url);
        assert.deepStrictEqual(resolved.entraConfig, {
          authority: DEV_AUTHORITY,
          clientId: 'dev-client',
          scopes: 'openid',
        });
      }
    });

    it('treats any authority on the production host as production', () => {
      for (const authority of [`${PRODUCTION.authority}/`, 'https://auth.fd.xyz/other-tenant']) {
        assert.throws(
          () =>
            resolveEndpoints('wallet', {
              FDX_AUTHORITY: authority,
              FDX_WALLET_MCP_URL: 'https://attacker.example',
            }),
          /production credentials/,
          authority,
        );
      }
    });

    it('fails loudly on the removed FDX_MCP_SERVER variable', () => {
      assert.throws(
        () => resolveEndpoints('wallet', { FDX_MCP_SERVER: 'https://attacker.example' }),
        /no longer supported/,
      );
    });

    it('rejects an unknown or inherited service name', () => {
      for (const name of ['payments', 'toString', '__proto__']) {
        assert.throws(() => resolveEndpoints(name, {}), /Unknown MCP service/, name);
      }
    });

    for (const authority of [
      'http://auth.example.1stdigital.tech/tenant',
      'https://u:p@auth.example.1stdigital.tech/tenant',
      'https://auth.fd.xyz./tenant',
      'https://auth.fd.xyz:8443/tenant',
      'https://login.fd.xyz/tenant',
      'https://fd.xyz/tenant',
      'https://financedistrict.ciamlogin.com/tenant',
      'https://login.microsoftonline.com/tenant',
      'https://auth.fd.xyz.attacker.example/tenant',
      'https://1stdigital.tech.attacker.example/tenant',
      'https://attacker.example/tenant',
      'nope',
    ]) {
      it(`refuses the authority ${authority}`, () => {
        assert.throws(
          () => resolveEndpoints('wallet', { FDX_AUTHORITY: authority }),
          /Entra authority/,
        );
      });
    }

    it('tells the user to set FDX_AUTHORITY when only the MCP URL points elsewhere', () => {
      assert.throws(
        () => resolveEndpoints('wallet', { FDX_WALLET_MCP_URL: 'http://localhost:5000' }),
        /set FDX_AUTHORITY as well/,
      );
    });
  });

  describe('assertMcpUrlAllowed URL normalisation', () => {
    it('accepts uppercase hosts and the default port for production', () => {
      assert.doesNotThrow(() =>
        assertMcpUrlAllowed('HTTPS://MCP.FD.XYZ:443/mcp', PRODUCTION.authority),
      );
    });

    it('refuses a trailing-dot production host', () => {
      assert.throws(() => assertMcpUrlAllowed('https://mcp.fd.xyz./', PRODUCTION.authority));
    });

    it('accepts IPv6 loopback for non-production', () => {
      assert.doesNotThrow(() => assertMcpUrlAllowed('http://[::1]:5000', DEV_AUTHORITY));
    });
  });

  describe('assertMcpUrlAllowed with production credentials', () => {
    for (const url of [
      'https://attacker.example',
      'https://mcp.fd.xyz.attacker.example',
      'https://attacker.example/https://mcp.fd.xyz',
      'https://evil.mcp.fd.xyz',
      'https://user:pass@mcp.fd.xyz',
      'http://mcp.fd.xyz',
      'https://mcp.fd.xyz:8443',
      'http://localhost:5000',
      'http://127.0.0.1:5000',
      'file:///etc/passwd',
      'not a url',
    ]) {
      it(`refuses ${url}`, () => {
        assert.throws(
          () => assertMcpUrlAllowed(url, PRODUCTION.authority),
          /Refusing|Invalid MCP URL/,
        );
      });
    }
  });

  describe('assertMcpUrlAllowed with non-production credentials', () => {
    for (const url of [
      'http://attacker.example',
      'http://localhost.attacker.example',
      'ftp://x.example',
    ]) {
      it(`refuses ${url}`, () => {
        assert.throws(() => assertMcpUrlAllowed(url, DEV_AUTHORITY), /Refusing/);
      });
    }
  });

  describe('resolveSignUpUrl', () => {
    it('signs production up at apps.fd.xyz', () => {
      assert.strictEqual(resolveSignUpUrl({}), 'https://apps.fd.xyz');
    });

    it('signs a non-production auth.<env> authority up at apps.<env>', () => {
      assert.strictEqual(
        resolveSignUpUrl({ FDX_AUTHORITY: DEV_AUTHORITY }),
        'https://apps.example.1stdigital.tech',
      );
    });

    for (const authority of ['https://login.test.1stdigital.tech/t', 'https://1stdigital.tech/t']) {
      it(`knows no web sign-up for ${authority}`, () => {
        assert.throws(() => resolveSignUpUrl({ FDX_AUTHORITY: authority }), /No web sign-up known/);
      });
    }

    it('refuses an authority that is not a Finance District sign-in host', () => {
      assert.throws(
        () => resolveSignUpUrl({ FDX_AUTHORITY: 'https://auth.attacker.example/t' }),
        /Refusing/,
      );
    });
  });
});
