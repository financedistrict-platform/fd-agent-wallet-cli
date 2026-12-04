const pc = require('picocolors');

function rejectUnlessReadOnly(tool, { serviceName, method, spinner }) {
  if (tool?.annotations?.readOnlyHint === true) return false;
  spinner.error({ text: `${method} is not a read-only tool` });
  console.error(
    pc.red(`fdx read only runs tools that the ${serviceName} server marks as read-only.`),
  );
  console.error(pc.dim(`  Run fdx ${serviceName} ${method} instead.`));
  process.exitCode = 1;
  return true;
}

module.exports = { rejectUnlessReadOnly };
