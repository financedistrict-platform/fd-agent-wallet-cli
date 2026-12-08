const pc = require('picocolors');

const { printSignUpRequired } = require('../helpers/sign-up');

module.exports = function register({ email }) {
  console.log(pc.bold('FDX - Register'));
  console.log('');
  printSignUpRequired(email);
};
