const os = require('os');
const path = require('path');

const pc = require('picocolors');

const { readConfig, writeConfig, KNOWN_KEYS, CONFIG_PATH } = require('../../src/config');
const { resolveEndpoints } = require('../../src/endpoints');
const { SERVICES } = require('../../src/mcp-registry');

function sourceLabel(envKey, configKey, cfg) {
  const envValue = process.env[envKey];
  if (envValue === undefined) return pc.dim('(default)');
  if (configKey && cfg[configKey] === envValue) return pc.green('(config)');
  return pc.cyan('(env)');
}

function isKnownKey(key) {
  if (Object.hasOwn(KNOWN_KEYS, key)) return true;
  const available = Object.keys(KNOWN_KEYS).join(', ');
  console.error(pc.red(`Unknown key "${key}". Available: ${available}`));
  process.exitCode = 1;
  return false;
}

function loadOrReport() {
  try {
    return { cfg: readConfig() };
  } catch (err) {
    console.error(pc.red(`Cannot read ${CONFIG_PATH}: ${err.message}`));
    console.error(pc.dim('  Delete or repair that file, then run the command again.'));
    process.exitCode = 1;
    return { failed: true };
  }
}

function show() {
  const { cfg, failed } = loadOrReport();
  if (failed) return;

  const storePath = process.env.FDX_STORE_PATH || path.join(os.homedir(), '.fdx', 'auth.json');
  const logPath = process.env.FDX_LOG_PATH || path.join(os.homedir(), '.fdx', 'fdx.log');
  const logLevel = process.env.FDX_LOG_LEVEL || 'info';

  const resolved = {};
  for (const name of Object.keys(SERVICES)) {
    try {
      resolved[name] = resolveEndpoints(name);
    } catch (err) {
      console.error(pc.red(err.message));
      process.exitCode = 1;
      return;
    }
  }
  const entra = resolved.wallet.entraConfig;

  console.log('');
  console.log(pc.bold('FDX Configuration'));
  console.log(pc.dim(`Config file: ${CONFIG_PATH}`));
  console.log('');

  console.log(pc.underline('Entra Auth'));
  console.log(
    `  Authority          ${entra.authority}  ${sourceLabel('FDX_AUTHORITY', null, cfg)}`,
  );
  console.log(`  Client ID          ${entra.clientId}  ${sourceLabel('FDX_CLIENT_ID', null, cfg)}`);
  console.log(`  Scopes             ${entra.scopes}  ${sourceLabel('FDX_SCOPES', null, cfg)}`);
  console.log('');

  console.log(pc.underline('MCP Services'));
  for (const name of Object.keys(SERVICES)) {
    const envKey = `FDX_${name.toUpperCase()}_MCP_URL`;
    console.log(
      `  ${name.padEnd(17)}${resolved[name].mcpServerUrl}  ${sourceLabel(envKey, null, cfg)}`,
    );
  }
  console.log('');

  console.log(pc.underline('Storage & Logging'));
  console.log(`  Store path         ${storePath}  ${sourceLabel('FDX_STORE_PATH', null, cfg)}`);
  console.log(`  Log path           ${logPath}  ${sourceLabel('FDX_LOG_PATH', null, cfg)}`);
  console.log(
    `  Log level          ${logLevel}  ${sourceLabel('FDX_LOG_LEVEL', 'log_level', cfg)}`,
  );
  console.log('');

  console.log(pc.dim('Endpoints can only be changed with environment variables (see fdx --help).'));
  console.log(pc.dim('Priority: env var > config file > default'));
  console.log('');
}

function set(key, value) {
  if (!isKnownKey(key)) return;
  const { cfg, failed } = loadOrReport();
  if (failed) return;

  cfg[key] = value;
  writeConfig(cfg);
  console.log(pc.green(`Set ${key} = ${value}`));
}

function get(key) {
  if (!isKnownKey(key)) return;
  const { cfg, failed } = loadOrReport();
  if (failed) return;

  console.log(cfg[key] === undefined ? pc.dim('(not set)') : cfg[key]);
}

function unset(key) {
  let cfg;
  try {
    cfg = readConfig();
  } catch {
    console.error(pc.yellow(`Discarding unreadable ${CONFIG_PATH}`));
    cfg = {};
  }

  delete cfg[key];
  writeConfig(cfg);
  console.log(pc.green(`Unset ${key}`));
}

module.exports = { show, set, get, unset };
