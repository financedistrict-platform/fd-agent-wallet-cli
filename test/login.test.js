const assert = require('node:assert');
const { describe, it, beforeEach, afterEach, mock } = require('node:test');

describe('login', () => {
  let srcModule;
  let originalCreateClientFromEnv;
  let originalExitCode;
  let stdout;

  beforeEach(() => {
    stdout = [];
    mock.method(console, 'log', (...args) => stdout.push(args.join(' ')));
    mock.method(console, 'error', () => {});
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
    srcModule = require('../src');
    originalCreateClientFromEnv = srcModule.createClientFromEnv;
  });

  afterEach(() => {
    srcModule.createClientFromEnv = originalCreateClientFromEnv;
    process.exitCode = originalExitCode;
    mock.restoreAll();
    delete require.cache[require.resolve('../bin/commands/login')];
  });

  function loginFailingWith(data) {
    srcModule.createClientFromEnv = () => ({
      login: async () => {
        const err = new Error('Request failed with status code 400');
        err.response = { data };
        throw err;
      },
    });
    return require('../bin/commands/login');
  }

  it('sends an email with no account to the web sign-up', async () => {
    await loginFailingWith({ error: 'user_not_found' })({ email: 'new@example.com' });

    assert.strictEqual(process.exitCode, 1);
    assert.deepStrictEqual(JSON.parse(stdout.at(-1)), {
      status: 'signup_required',
      email: 'new@example.com',
      signUpUrl: 'https://apps.fd.xyz',
    });
  });

  it('reports any other sign-in error as a failure without sign-up guidance', async () => {
    await loginFailingWith({ error: 'invalid_request' })({ email: 'a@example.com' });

    assert.strictEqual(process.exitCode, 1);
    assert.ok(!stdout.some((line) => line.includes('signup_required')));
  });
});
