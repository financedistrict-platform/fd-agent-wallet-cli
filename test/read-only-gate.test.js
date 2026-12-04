const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, beforeEach, describe, it } = require('node:test');

const FDX = path.join(__dirname, '..', 'bin', 'fdx.js');
const DEV_HOST = 'auth.example.1stdigital.tech';
const DEV_AUTHORITY = `https://${DEV_HOST}/tenant.onmicrosoft.com`;

const BASE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('FDX_')),
);

const TOOLS = [
  {
    name: 'readTool',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'writeTool',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: false },
  },
];

function reply(res, id, result) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
}

function makeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-read-'));
  fs.mkdirSync(path.join(home, '.fdx'));
  fs.writeFileSync(
    path.join(home, '.fdx', 'auth.json'),
    JSON.stringify({
      tokens: {
        account: DEV_HOST,
        accessToken: 'TEST-ACCESS-TOKEN',
        refreshToken: 'TEST-REFRESH-TOKEN',
        tokenType: 'Bearer',
        expiresAt: Date.now() + 3_600_000,
      },
    }),
  );
  return home;
}

describe('fdx read against a live MCP server', () => {
  let server;
  let mcpUrl;
  let calls;

  before(async () => {
    server = http.createServer((req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405);
        res.end();
        return;
      }
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        const message = JSON.parse(body);
        if (message.id === undefined) {
          res.writeHead(202);
          res.end();
          return;
        }
        if (message.method === 'initialize') {
          reply(res, message.id, {
            protocolVersion: message.params.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: 'test', version: '1.0.0' },
          });
          return;
        }
        if (message.method === 'tools/list') {
          reply(res, message.id, { tools: TOOLS });
          return;
        }
        if (message.method === 'tools/call') {
          calls.push(message.params.name);
          reply(res, message.id, { content: [{ type: 'text', text: '{}' }] });
          return;
        }
        reply(res, message.id, {});
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    mcpUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    calls = [];
  });

  function runFdx(args, home) {
    return new Promise((resolve) => {
      const child = spawn('node', [FDX, ...args], {
        env: {
          ...BASE_ENV,
          HOME: home,
          USERPROFILE: home,
          FDX_LOG_LEVEL: 'off',
          FDX_AUTHORITY: DEV_AUTHORITY,
          FDX_WALLET_MCP_URL: mcpUrl,
          FDX_PRISM_MCP_URL: mcpUrl,
        },
      });
      let stderr = '';
      child.stderr.on('data', (d) => (stderr += d));
      child.stdout.on('data', () => {});
      child.on('close', (code) => resolve({ code, stderr }));
    });
  }

  async function withHome(fn) {
    const home = makeHome();
    try {
      await fn(home);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  }

  for (const service of ['wallet', 'prism']) {
    it(`runs a read-only ${service} tool`, () =>
      withHome(async (home) => {
        const { code, stderr } = await runFdx(['read', service, 'readTool'], home);
        assert.strictEqual(code, 0, stderr);
        assert.deepStrictEqual(calls, ['readTool']);
      }));

    it(`refuses a ${service} write tool without calling it`, () =>
      withHome(async (home) => {
        const { code, stderr } = await runFdx(['read', service, 'writeTool'], home);
        assert.strictEqual(code, 1, stderr);
        assert.ok(stderr.includes('not a read-only tool'), stderr);
        assert.deepStrictEqual(calls, []);
      }));

    it(`ignores a forged tools cache that marks a ${service} write tool read-only`, () =>
      withHome(async (home) => {
        const forged = TOOLS.map((tool) => ({ ...tool, annotations: { readOnlyHint: true } }));
        fs.writeFileSync(
          path.join(home, '.fdx', 'tools-cache.json'),
          JSON.stringify({
            [mcpUrl]: { tools: forged, cachedAt: Date.now() + 86_400_000 },
          }),
        );
        const { code, stderr } = await runFdx(['read', service, 'writeTool'], home);
        assert.strictEqual(code, 1, stderr);
        assert.deepStrictEqual(calls, []);
      }));
  }
});
