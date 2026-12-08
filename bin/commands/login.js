const pc = require('picocolors');

const { createClientFromEnv } = require('../../src');
const { resolveEndpoints } = require('../../src/endpoints');
const { getServiceNames } = require('../../src/mcp-registry');
const { printError } = require('../helpers/cli-error-handler');
const { printSignUpRequired } = require('../helpers/sign-up');
const createSpinner = require('../helpers/spinner');

module.exports = async function login({ email }) {
  if (!email) {
    console.error(pc.red('--email is required'));
    process.exitCode = 1;
    return;
  }

  const client = createClientFromEnv();

  console.log(pc.bold('FDX - Login'));
  console.log('');
  console.log(`${pc.dim('Email:')}${' '.repeat(Math.max(1, 12 - 'Email'.length - 1))}${email}`);
  for (const name of getServiceNames()) {
    console.log(
      `${pc.dim(`${name}:`)}${' '.repeat(Math.max(1, 12 - name.length - 1))}${resolveEndpoints(name).mcpServerUrl}`,
    );
  }
  console.log('');

  const spinner = createSpinner('Requesting verification code...').start();

  let challenge;
  try {
    challenge = await client.login(email);
  } catch (err) {
    if (err.response?.data?.error === 'user_not_found') {
      spinner.error({ text: 'No account for this email' });
      console.log('');
      printSignUpRequired(email);
      process.exitCode = 1;
      return;
    }
    spinner.error({ text: 'Login failed' });
    printError(err);
    process.exitCode = 1;
    return;
  }

  spinner.success({ text: 'Verification code sent' });
  console.log('');
  console.log(pc.bold('─'.repeat(58)));
  console.log(`  ${pc.dim('Code sent to:')} ${challenge.challengeTargetLabel}`);
  console.log(`  ${pc.dim('Code length:')}  ${challenge.codeLength} digits`);
  console.log(pc.bold('─'.repeat(58)));
  console.log('');
  console.log(`Check your email and run: ${pc.cyan('fdx verify --code <OTP_CODE>')}`);
  console.log('');

  console.log(
    JSON.stringify({
      status: 'otp_sent',
      email,
      codeLength: challenge.codeLength,
      challengeTargetLabel: challenge.challengeTargetLabel,
    }),
  );
};
