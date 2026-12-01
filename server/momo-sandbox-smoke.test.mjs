import assert from 'node:assert/strict';
import test from 'node:test';
import { runSandboxCheckout } from './momo-sandbox-smoke.mjs';

test('sandbox command starts a test checkout and verifies the same payment', async () => {
  let checkout;
  const options = {
    secretKey: 'sk_test_fixture',
    fetcher: async (url, request) => {
      if (request.method === 'POST') {
        checkout = JSON.parse(request.body);
        assert.deepEqual(checkout.channels, ['mobile_money']);
        return Response.json({status:true,data:{
          reference:checkout.reference, authorization_url:'https://checkout.paystack.com/sandbox'
        }});
      }
      assert.ok(url.endsWith('/transaction/verify/'+checkout.reference));
      return Response.json({status:true,data:{...checkout,channel:'mobile_money',domain:'test',status:'success'}});
    }
  };
  const started = await runSandboxCheckout(['start','sample@example.test','500'],options);
  assert.equal(started.mode,'sandbox');
  assert.equal(started.amount,500);
  assert.deepEqual(await runSandboxCheckout(['verify',started.reference,'500'],options),{
    reference:started.reference,amount:500,currency:'GHS',paid:true
  });
  await assert.rejects(runSandboxCheckout(['verify',started.reference,'501'],options),/did not match/);
});

test('sandbox command refuses malformed amounts and live keys before calling Paystack', async () => {
  const fetcher = () => assert.fail('Provider should not be called');
  await assert.rejects(runSandboxCheckout(['start','sample@example.test','5.0'],{fetcher}),/amount-in-pesewas/);
  await assert.rejects(runSandboxCheckout(['start','sample@example.test','500'],{secretKey:'sk_live_fixture',fetcher}),/test secret key/);
});
