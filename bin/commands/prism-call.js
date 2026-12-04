const pc = require('picocolors');

const { createClientFromEnv } = require('../../src');
const { parseArgs } = require('../../src/utils/args');
const { isReadOnly, rejectUnlessReadOnly } = require('../helpers/read-only');
const createSpinner = require('../helpers/spinner');
const { coerceArgsBySchema } = require('../helpers/wallet-method-registry');

function commandFor(readOnly) {
  return readOnly ? 'fdx read prism' : 'fdx prism';
}

async function showToolsList(command, readOnly) {
  const client = createClientFromEnv('prism');
  const spinner = createSpinner('Fetching Prism tools...').start();

  try {
    const all = await client.listTools({ fresh: readOnly });
    const tools = readOnly ? all.filter(isReadOnly) : all;
    spinner.success({ text: `${tools.length} tools available` });

    console.log('');
    console.log(`Usage: ${command} ${pc.cyan('<method>')} [--param value ...]`);
    console.log('');

    for (const tool of tools) {
      console.log(`  ${pc.cyan(tool.name.padEnd(35))} ${pc.dim(tool.description || '')}`);
    }

    console.log('');
    console.log(pc.dim(`Run ${command} <method> --help for parameter details.`));
  } catch (error) {
    spinner.error({ text: 'Failed to fetch tools' });
    console.error(pc.red(error.message));
    if (error.message.includes('access token') || error.message.includes('login')) {
      console.error(pc.dim('Run fdx login --email <email> to authenticate first.'));
    }
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
}

async function showToolHelp(method, command) {
  const client = createClientFromEnv('prism');
  const spinner = createSpinner(`Fetching ${method} schema...`).start();

  try {
    const tools = await client.listTools();
    const tool = tools.find((t) => t.name === method);

    if (!tool) {
      spinner.error({ text: `Unknown tool: ${method}` });
      const match = tools.find((t) => t.name.toLowerCase().includes(method.toLowerCase()));
      if (match) console.log(pc.yellow(`Did you mean ${pc.cyan(match.name)}?`));
      process.exitCode = 1;
      return;
    }

    spinner.success({ text: method });
    console.log('');
    console.log(`${pc.bold(tool.name)} — ${tool.description || '(no description)'}`);
    console.log('');

    const schema = tool.inputSchema;
    if (!schema?.properties || Object.keys(schema.properties).length === 0) {
      console.log(pc.dim('  No parameters required.'));
      return;
    }

    const required = new Set(schema.required || []);
    const reqParams = Object.entries(schema.properties).filter(([k]) => required.has(k));
    const optParams = Object.entries(schema.properties).filter(([k]) => !required.has(k));

    if (reqParams.length > 0) {
      console.log(pc.underline('Required:'));
      for (const [name, prop] of reqParams) {
        const type = prop.type || 'string';
        console.log(`  --${name.padEnd(24)} ${pc.dim(`<${type}>`)}  ${prop.description || ''}`);
      }
      console.log('');
    }

    if (optParams.length > 0) {
      console.log(pc.underline('Optional:'));
      for (const [name, prop] of optParams) {
        const type = prop.type || 'string';
        console.log(`  --${name.padEnd(24)} ${pc.dim(`<${type}>`)}  ${prop.description || ''}`);
      }
      console.log('');
    }

    const exampleArgs = reqParams.map(([name]) => `--${name} "..."`).join(' ');
    console.log(pc.dim('Example:'));
    console.log(`  ${command} ${method} ${exampleArgs}`);
  } catch (error) {
    spinner.error({ text: 'Failed to fetch schema' });
    console.error(pc.red(error.message));
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
}

module.exports = async function prismCall(argv, { readOnly = false } = {}) {
  const method = argv[0];
  const command = commandFor(readOnly);

  if (!method) {
    await showToolsList(command, readOnly);
    return;
  }

  if (argv.slice(1).includes('--help')) {
    await showToolHelp(method, command);
    return;
  }

  const args = parseArgs(argv.slice(1));
  const client = createClientFromEnv('prism');
  const spinner = createSpinner(`Calling ${pc.cyan(method)}...`).start();
  let exitCode = 0;

  try {
    const tools = await client.listTools({ fresh: readOnly });
    const tool = tools.find((t) => t.name === method);

    if (readOnly && rejectUnlessReadOnly(tool, { serviceName: 'prism', method, spinner })) {
      exitCode = 1;
      return;
    }

    let coercedArgs;
    try {
      coercedArgs = coerceArgsBySchema(args, tool?.inputSchema);
    } catch (coercionError) {
      spinner.error({ text: `${method} failed` });
      console.error(pc.red(coercionError.message));
      console.error(pc.dim(`  Run ${command} ${method} --help for usage details.`));
      exitCode = 1;
      return;
    }

    const result = await client.callMcpTool(method, coercedArgs);

    if (result.error) {
      spinner.error({ text: `${method} failed` });
      console.error(JSON.stringify({ error: result.error }, null, 2));
      exitCode = 1;
      return;
    }

    spinner.success({ text: method });
    console.log(JSON.stringify(result.data, null, 2));
  } catch (error) {
    spinner.error({ text: `${method} failed` });
    console.error(pc.red(error.message));
    exitCode = 1;
  } finally {
    await client.close().catch(() => {});
    if (exitCode) process.exitCode = exitCode;
  }
};
