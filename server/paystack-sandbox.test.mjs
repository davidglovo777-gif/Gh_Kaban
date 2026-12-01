import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { createPaystackSandbox } from './paystack-sandbox.mjs';

const secretKey = 'sk_test_fixture';
const expected = { reference: 'fixam-test-1', amount: 50000 };
const charge = { ...expected, currency: 'GHS', domain: 'test', status: 'success', channel: 'mobile_money' };
const sdk = data => createPaystackSandbox({
  secretKey, fetcher: async () => Response.json({ status: true, data })
});

test('sandbox rejects live credentials', () => {
  assert.throws(() => createPaystackSandbox({ secretKey: 'sk_live_fixture' }), /test secret key/);
});

test('initializes GHS checkout with Mobile Money only', async () => {
  const client = createPaystackSandbox({ secretKey, fetcher: async (url, options) => {
    assert.equal(url, 'https://api.paystack.co/transaction/initialize');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), {
      ...expected, currency: 'GHS', email: 'sample@example.test', channels: ['mobile_money']
    });
    return Response.json({ status: true, data: { reference: expected.reference, authorization_url: 'https://checkout.paystack.com/sample' } });
  } });
  assert.equal((await client.initialize({ ...expected, email: 'sample@example.test' })).checkoutUrl, 'https://checkout.paystack.com/sample');
  await assert.rejects(() => sdk({ reference: expected.reference, authorization_url: 'https://checkout.paystack.com.example.test/' })
    .initialize({ ...expected, email: 'sample@example.test' }), /unexpected checkout/);
});

test('only records matching GHS sandbox payments as paid', async () => {
  assert.equal((await sdk(charge).verify(expected)).paid, true);
  assert.equal((await sdk({ ...charge, status: 'pending', channel: null }).verify(expected)).paid, false);
  for (const change of [{ amount: 49999 }, { currency: 'USD' }, { domain: 'live' }, { reference: 'other' }, { channel: 'card' }]) {
    await assert.rejects(() => sdk({ ...charge, ...change }).verify(expected), /did not match/);
  }
  await assert.rejects(() => sdk(charge).verify({ ...expected, amount: 0.5 }), /integer/);
});

test('authenticates webhook bytes and extracts only test charge references', () => {
  const client = sdk(charge);
  const encode = data => Buffer.from(JSON.stringify({ event: 'charge.success', data }));
  const sign = raw => createHmac('sha512', secretKey).update(raw).digest('hex');
  const raw = encode(charge);
  assert.equal(client.readSuccessfulCharge(raw, sign(raw)), expected.reference);
  const changed = encode({ ...charge, reference: 'other' });
  assert.equal(client.readSuccessfulCharge(changed, sign(raw)), null);
  const live = encode({ ...charge, domain: 'live' });
  assert.equal(client.readSuccessfulCharge(live, sign(live)), null);
  const card = encode({ ...charge, channel: 'card' });
  assert.equal(client.readSuccessfulCharge(card, sign(card)), null);
  assert.equal(client.readSuccessfulCharge(raw, ''), null);
});
