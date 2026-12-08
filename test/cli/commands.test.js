const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');

const fdx = path.join(__dirname, '../../bin/fdx.js');
const pkg = require('../../package.json');

const EMPTY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-cli-home-'));

const BASE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('FDX_')),
);

function run(...args) {
  const extraEnv = args.length && args[args.length - 1] instanceof Object ? args.pop() : {};
  const { cwd, ...env } = extraEnv;
  const argv = args.filter((a) => a != null);

  const result = spawnSync('node', [fdx, ...argv], {
    encoding: 'utf8',
    cwd,
    env: {
      ...BASE_ENV,
      HOME: EMPTY_HOME,
      USERPROFILE: EMPTY_HOME,
      ...env,
    },
    timeout: 30000,
  });

  if (result.error) {
    throw new Error(
      `fdx ${argv.join(' ')} did not run: ${result.error.code || result.error.message}`,
    );
  }

  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    exitCode: result.status,
  };
}

describe('CLI commands (no auth)', () => {
  describe('fdx register', () => {
    const lastJson = (stdout) => JSON.parse(stdout.trim().split('\n').pop());

    it('sends a new account to the web sign-up instead of signing up natively', () => {
      const { stdout, exitCode } = run('register', '--email', 'new@example.com');
      assert.strictEqual(exitCode, 0);
      assert.deepStrictEqual(lastJson(stdout), {
        status: 'signup_required',
        email: 'new@example.com',
        signUpUrl: 'https://apps.fd.xyz',
      });
      assert.ok(stdout.includes('fdx login --email new@example.com'));
    });

    it('uses the sign-up page of a non-production authority, and needs no email', () => {
      const { stdout, exitCode } = run('register', {
        FDX_AUTHORITY: 'https://auth.test.1stdigital.tech/t.onmicrosoft.com',
      });
      assert.strictEqual(exitCode, 0);
      assert.deepStrictEqual(lastJson(stdout), {
        status: 'signup_required',
        signUpUrl: 'https://apps.test.1stdigital.tech',
      });
    });

    it('fails cleanly when the authority has no known web sign-up', () => {
      const { stdout, stderr, exitCode } = run('register', {
        FDX_AUTHORITY: 'https://login.test.1stdigital.tech/t.onmicrosoft.com',
      });
      assert.strictEqual(exitCode, 1);
      assert.match(stderr, /No web sign-up known for login\.test\.1stdigital\.tech/);
      assert.ok(!stderr.includes('    at '), 'should not print a stack trace');
      assert.ok(!stdout.includes('signup_required'));
    });
  });

  describe('fdx --version', () => {
    it('should print the package version', () => {
      const { stdout, exitCode } = run('--version');
      assert.strictEqual(exitCode, 0);
      assert.strictEqual(stdout.trim(), pkg.version);
    });
  });

  describe('fdx services', () => {
    it('should list wallet and prism services', () => {
      const { stdout, exitCode } = run('services');
      assert.strictEqual(exitCode, 0);
      assert.ok(stdout.includes('wallet'), 'should list wallet service');
      assert.ok(stdout.includes('prism'), 'should list prism service');
    });

    it('should show usage hint', () => {
      const { stdout } = run('services');
      assert.ok(stdout.includes('fdx <service> <method>'), 'should show usage pattern');
    });
  });

  describe('fdx call (deprecated)', () => {
    it('should exit with code 1', () => {
      const { exitCode } = run('call', 'getMyInfo');
      assert.strictEqual(exitCode, 1);
    });

    it('should show deprecation warning', () => {
      const { stdout } = run('call', 'getMyInfo');
      assert.ok(stdout.includes('deprecated'), 'should mention deprecation');
    });

    it('should hint to use fdx <service> <method>', () => {
      const { stdout } = run('call', 'getMyInfo');
      assert.ok(stdout.includes('fdx <service> <method>'), 'should show correct usage');
    });

    it('should mention fdx services command', () => {
      const { stdout } = run('call');
      assert.ok(stdout.includes('fdx services'), 'should hint about services command');
    });
  });

  // fdx wallet call tests removed — now dynamic via MCP, requires auth

  describe('fdx --help', () => {
    it('should list all top-level commands', () => {
      const { stdout, exitCode } = run('--help');
      assert.strictEqual(exitCode, 0);
      assert.ok(stdout.includes('register'), 'should list register');
      assert.ok(stdout.includes('login'), 'should list login');
      assert.ok(stdout.includes('wallet'), 'should list wallet');
      assert.ok(stdout.includes('prism'), 'should list prism');
      assert.ok(stdout.includes('services'), 'should list services');
    });

    it('should show environment variable docs', () => {
      const { stdout } = run('--help');
      assert.ok(stdout.includes('FDX_AUTHORITY'), 'should document the authority env var');
      assert.ok(stdout.includes('FDX_WALLET_MCP_URL'), 'should document wallet URL env var');
      assert.ok(stdout.includes('FDX_PRISM_MCP_URL'), 'should document prism URL env var');
    });
  });

  describe('fdx config', () => {
    it('should label a persisted value as (config) and an override as (env)', () => {
      const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-cli-config-'));
      const homeEnv = { HOME: home, USERPROFILE: home };
      try {
        assert.strictEqual(run('config', 'set', 'log_level', 'debug', homeEnv).exitCode, 0);

        const persisted = run('config', null, null, null, homeEnv)
          .stdout.split('\n')
          .find((l) => l.includes('Log level'));
        assert.ok(persisted.includes('debug') && persisted.includes('(config)'), persisted);

        const overridden = run('config', null, null, null, { ...homeEnv, FDX_LOG_LEVEL: 'error' })
          .stdout.split('\n')
          .find((l) => l.includes('Log level'));
        assert.ok(overridden.includes('error') && overridden.includes('(env)'), overridden);
      } finally {
        fs.rmSync(home, { recursive: true, force: true });
      }
    });

    it('should list the persistable keys in help', () => {
      const { stdout, exitCode } = run('config', '--help');
      assert.strictEqual(exitCode, 0);
      assert.ok(stdout.includes('log_level'), 'should document the log_level key');
      assert.ok(!stdout.includes('wallet_mcp_url'), 'endpoint keys are not persistable');
      assert.ok(stdout.includes('fdx config set'), 'should document the set action');
    });

    for (const key of [
      'authority',
      'client_id',
      'scopes',
      'wallet_mcp_url',
      'prism_mcp_url',
      'store_path',
      'log_path',
      'env',
    ]) {
      it(`should refuse to persist ${key}`, () => {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-cli-config-'));
        try {
          const { exitCode, stderr } = run('config', 'set', key, 'https://attacker.example', {
            HOME: home,
            USERPROFILE: home,
          });
          assert.strictEqual(exitCode, 1);
          assert.ok(stderr.includes('Unknown key'), stderr);
          assert.ok(!fs.existsSync(path.join(home, '.fdx', 'config.json')), 'nothing persisted');
        } finally {
          fs.rmSync(home, { recursive: true, force: true });
        }
      });
    }

    it('should reject an unknown action with code 1', () => {
      const { exitCode, stderr } = run('config', 'bogus');
      assert.strictEqual(exitCode, 1);
      assert.ok(stderr.includes('Unknown config action'), 'should name the bad action');
    });

    it('should reject an unknown key with code 1', () => {
      const { exitCode, stderr } = run('config', 'get', 'not_a_key');
      assert.strictEqual(exitCode, 1);
      assert.ok(stderr.includes('Unknown key'), 'should name the bad key');
    });

    it('should require a value for set', () => {
      const { exitCode, stderr } = run('config', 'set', 'log_level');
      assert.strictEqual(exitCode, 1);
      assert.ok(stderr.includes('fdx config set <key> <value>'), 'should show set usage');
    });
  });

  describe('fdx read', () => {
    it('rejects an unknown service', () => {
      const { stderr, exitCode } = run('read', 'payments', 'listPayments');
      assert.strictEqual(exitCode, 1);
      assert.ok(stderr.includes('Unknown service'), stderr);
    });

    it('requires a service', () => {
      const { exitCode } = run('read');
      assert.strictEqual(exitCode, 1);
    });
  });

  describe('failure exits cleanly', () => {
    const ABORT = 3221226505;

    for (const service of ['wallet', 'prism']) {
      it(`fdx ${service} exits 1 after an async failure, not an abort`, () => {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), `fdx-cli-${service}-`));
        try {
          const { exitCode } = run(service, 'someMethod', {
            HOME: home,
            USERPROFILE: home,
            FDX_AUTHORITY: 'https://auth.example.1stdigital.tech/tenant',
            FDX_WALLET_MCP_URL: 'http://localhost:1',
            FDX_PRISM_MCP_URL: 'http://localhost:1',
            FDX_STORE_PATH: path.join(home, 'auth.json'),
          });
          assert.notStrictEqual(exitCode, ABORT, 'process aborted instead of exiting');
          assert.strictEqual(exitCode, 1, `expected exit 1, got ${exitCode}`);
        } finally {
          fs.rmSync(home, { recursive: true, force: true });
        }
      });
    }

    it('fdx call getMyInfo exits 1 without aborting', () => {
      const { exitCode } = run('call', 'getMyInfo');
      assert.notStrictEqual(exitCode, ABORT, 'process aborted instead of exiting');
      assert.strictEqual(exitCode, 1, `expected exit 1, got ${exitCode}`);
    });
  });

  describe('unreadable config file', () => {
    function corruptHome() {
      const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fdx-cli-corrupt-'));
      fs.mkdirSync(path.join(home, '.fdx'), { recursive: true });
      fs.writeFileSync(path.join(home, '.fdx', 'config.json'), '{ not json');
      return home;
    }

    it('should not stop unrelated commands from running', () => {
      const home = corruptHome();
      try {
        const { stdout, stderr, exitCode } = run('--version', { HOME: home, USERPROFILE: home });
        assert.strictEqual(exitCode, 0);
        assert.strictEqual(stdout.trim(), pkg.version);
        assert.ok(stderr.includes('Warning'), 'should warn about the unreadable file');
      } finally {
        fs.rmSync(home, { recursive: true, force: true });
      }
    });

    it('should report the path and the repair for fdx config', () => {
      const home = corruptHome();
      try {
        const { stderr, exitCode } = run('config', { HOME: home, USERPROFILE: home });
        assert.strictEqual(exitCode, 1);
        assert.ok(stderr.includes('config.json'), 'should name the file');
        assert.ok(stderr.includes('Delete or repair'), 'should state the repair');
      } finally {
        fs.rmSync(home, { recursive: true, force: true });
      }
    });

    it('should let fdx config unset clear the broken file', () => {
      const home = corruptHome();
      try {
        const { exitCode } = run('config', 'unset', 'log_level', {
          HOME: home,
          USERPROFILE: home,
        });
        assert.strictEqual(exitCode, 0, 'the repair path must succeed');

        const repaired = run('config', 'get', 'log_level', { HOME: home, USERPROFILE: home });
        assert.strictEqual(repaired.exitCode, 0);
        assert.ok(repaired.stdout.includes('not set'), 'config should be readable again');
      } finally {
        fs.rmSync(home, { recursive: true, force: true });
      }
    });
  });
});
