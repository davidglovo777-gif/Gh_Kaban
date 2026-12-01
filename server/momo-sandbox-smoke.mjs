import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createPaystackSandbox } from './paystack-sandbox.mjs';

const usage = 'Use: node server/momo-sandbox-smoke.mjs start <test-email> <amount-in-pesewas>\n'
  + '     node server/momo-sandbox-smoke.mjs verify <reference> <amount-in-pesewas>';

export async function runSandboxCheckout(args, { secretKey, fetcher } = {}) {
  const [operation, value, rawAmount] = args;
  if (args.length !== 3 || !['start', 'verify'].includes(operation) || !/^[1-9]\d*$/.test(rawAmount || '')) {
    throw new Error(usage);
  }
  const amount = Number(rawAmount);
  const client = createPaystackSandbox({ secretKey, fetcher });
  if (operation === 'verify') {
    return client.verify({ reference: value, amount });
  }
  const payment = await client.initialize({ reference: 'fixam-sandbox-' + randomUUID(), email: value, amount });
  return { ...payment, amount, currency: 'GHS', mode: 'sandbox' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runSandboxCheckout(process.argv.slice(2), { secretKey: process.env.FIXAM_PAYSTACK_TEST_SECRET });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
