const pc = require('picocolors');

const { resolveSignUpUrl } = require('../../src/endpoints');

function printSignUpRequired(email) {
  let signUpUrl;
  try {
    signUpUrl = resolveSignUpUrl();
  } catch (err) {
    console.error(pc.red(err.message));
    process.exitCode = 1;
    return;
  }
  console.log(`Create your account in the browser: ${pc.cyan(signUpUrl)}`);
  console.log(`Then sign in here: ${pc.cyan(`fdx login --email ${email || '<email>'}`)}`);
  console.log('');
  console.log(JSON.stringify({ status: 'signup_required', email, signUpUrl }));
}

module.exports = { printSignUpRequired };
