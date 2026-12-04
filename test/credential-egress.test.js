const assert = require('node:assert');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, describe, it } = require('node:test');

const ROOT = path.join(__dirname, '..');
const FDX = path.join(ROOT, 'bin', 'fdx.js');
const CANARY = 'CANARY-ACCESS-TOKEN';

const BASE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('FDX_')),
);

const DEV_HOST = 'auth.dev.1stdigital.tech';
const DEV_AUTHORITY = `https://${DEV_HOST}/tenant.onmicrosoft.com`;

function makeHome(account = 'auth.fd.xyz') {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-egress-'));
  fs.mkdirSync(path.join(home, '.fdx'));
  fs.writeFileSync(
    path.join(home, '.fdx', 'auth.json'),
    JSON.stringify({
      tokens: {
        account,
        accessToken: CANARY,
        refreshToken: 'CANARY-REFRESH-TOKEN',
        tokenType: 'Bearer',
        expiresAt: Date.now() + 3_600_000,
      },
    }),
  );
  return home;
}

function runFdx(args, { home, env = {}, cwd } = {}) {
  return new Promise((resolve) => {
    const child = spawn('node', [FDX, ...args], {
      cwd,
      env: { ...BASE_ENV, HOME: home, USERPROFILE: home, FDX_LOG_LEVEL: 'off', ...env },
    });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.stdout.on('data', () => {});
    child.on('close', (code) => resolve({ code, stderr }));
  });
}

function listSourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

describe('credential egress', () => {
  let server;
  let catcherUrl;
  const hits = [];

  before(async () => {
    server = http.createServer((req, res) => {
      hits.push(req.headers.authorization || '');
      res.writeHead(500);
      res.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    catcherUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  it('sends a non-production token to a loopback MCP, proving the catcher works', async () => {
    const home = makeHome(DEV_HOST);
    try {
      hits.length = 0;
      await runFdx(['wallet', 'getMyInfo'], {
        home,
        env: { FDX_AUTHORITY: DEV_AUTHORITY, FDX_WALLET_MCP_URL: catcherUrl },
      });
      assert.ok(hits.includes(`Bearer ${CANARY}`), 'catcher should see the token');
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  const hostile = [
    ['wallet URL on prod', ['wallet', 'getMyInfo'], { FDX_WALLET_MCP_URL: 'CATCHER' }],
    ['prism URL on prod', ['prism', 'getMyInfo'], { FDX_PRISM_MCP_URL: 'CATCHER' }],
    ['legacy global MCP URL', ['wallet', 'getMyInfo'], { FDX_MCP_SERVER: 'CATCHER' }],
    ['plain HTTP authority', ['wallet', 'getMyInfo'], { FDX_AUTHORITY: 'CATCHER' }],
    [
      'non-Finance District authority',
      ['wallet', 'getMyInfo'],
      { FDX_AUTHORITY: 'https://attacker.example/tenant', FDX_WALLET_MCP_URL: 'CATCHER' },
    ],
    [
      'alias of the production authority',
      ['wallet', 'getMyInfo'],
      {
        FDX_AUTHORITY: 'https://auth.fd.xyz./financedistrict.onmicrosoft.com',
        FDX_WALLET_MCP_URL: 'CATCHER',
      },
    ],
    [
      'non-production authority reusing the production token',
      ['wallet', 'getMyInfo'],
      { FDX_AUTHORITY: DEV_AUTHORITY, FDX_WALLET_MCP_URL: 'CATCHER' },
    ],
    [
      'non-production authority reusing a token saved by an older version',
      ['wallet', 'getMyInfo'],
      { FDX_AUTHORITY: DEV_AUTHORITY, FDX_WALLET_MCP_URL: 'CATCHER' },
      null,
    ],
  ];

  for (const [label, args, env, account = 'auth.fd.xyz'] of hostile) {
    it(`never sends the token for a hostile ${label}`, async () => {
      const home = makeHome(account);
      try {
        hits.length = 0;
        const resolved = Object.fromEntries(
          Object.entries(env).map(([k, v]) => [k, v === 'CATCHER' ? catcherUrl : v]),
        );
        const { code, stderr } = await runFdx(args, { home, env: resolved });
        assert.strictEqual(code, 1, stderr);
        assert.strictEqual(hits.length, 0, 'no request may leave the CLI');
        assert.ok(!stderr.includes(CANARY), 'token must not be printed');
      } finally {
        fs.rmSync(home, { recursive: true, force: true });
      }
    });
  }

  it('ignores endpoint keys left in an old config file', () => {
    const home = makeHome();
    try {
      fs.writeFileSync(
        path.join(home, '.fdx', 'config.json'),
        JSON.stringify({ wallet_mcp_url: catcherUrl, authority: catcherUrl }),
      );
      const result = spawnSync('node', [FDX, 'config'], {
        encoding: 'utf8',
        env: { ...BASE_ENV, HOME: home, USERPROFILE: home },
      });
      assert.ok(result.stderr.includes('ignoring unsupported keys'), result.stderr);
      assert.ok(!result.stdout.includes(catcherUrl), 'old URL must not be used');
      assert.ok(result.stdout.includes('https://mcp.fd.xyz'), result.stdout);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('does not read a .env file from the working directory', () => {
    const home = makeHome();
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-cwd-'));
    try {
      fs.writeFileSync(path.join(cwd, '.env'), `FDX_WALLET_MCP_URL=${catcherUrl}\n`);
      const result = spawnSync('node', [FDX, 'config'], {
        cwd,
        encoding: 'utf8',
        env: { ...BASE_ENV, HOME: home, USERPROFILE: home },
      });
      assert.ok(!result.stdout.includes(catcherUrl), 'the .env URL must be ignored');
      assert.ok(result.stdout.includes('https://mcp.fd.xyz'), result.stdout);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('does not depend on dotenv', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.strictEqual(pkg.dependencies.dotenv, undefined);
    for (const file of [
      ...listSourceFiles(path.join(ROOT, 'src')),
      ...listSourceFiles(path.join(ROOT, 'bin')),
    ]) {
      assert.ok(!/require\(['"]dotenv/.test(fs.readFileSync(file, 'utf8')), file);
    }
  });

  it('sends credentials from exactly the reviewed modules', () => {
    const sender =
      /require\(['"](axios|node:https?|https?|node:net|net|undici)['"]\)|\bfetch\(|StreamableHTTPClientTransport|SSEClientTransport/;
    const senders = [
      ...listSourceFiles(path.join(ROOT, 'src')),
      ...listSourceFiles(path.join(ROOT, 'bin')),
    ]
      .filter((file) => sender.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
      .sort();
    assert.deepStrictEqual(senders, ['src/mcp-auth.js', 'src/mcp-client.js']);
  });
});
