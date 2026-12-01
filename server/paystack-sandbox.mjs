import { createHmac, timingSafeEqual } from 'node:crypto';

const api = 'https://api.paystack.co';
const currency = 'GHS';
const channel = 'mobile_money';
const paymentReference = /^[A-Za-z0-9][A-Za-z0-9.=-]{0,99}$/;

function checkPayment({ reference, amount }) {
  if (typeof reference !== 'string' || !paymentReference.test(reference)) {
    throw new TypeError('A valid payment reference is required');
  }
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new TypeError('Amount must be a positive integer in pesewas');
  }
}

export function createPaystackSandbox({ secretKey, fetcher = fetch }) {
  if (typeof secretKey !== 'string' || !secretKey.startsWith('sk_test_') || secretKey.length <= 8) {
    throw new TypeError('A Paystack test secret key is required');
  }

  async function request(path, body) {
    const response = await fetcher(api + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + secretKey, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000),
      redirect: 'error'
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.status !== true || !result.data) {
      throw new Error('Paystack sandbox request failed');
    }
    return result.data;
  }

  return {
    async initialize({ reference, amount, email }) {
      checkPayment({ reference, amount });
      if (typeof email !== 'string' || !email.trim()) throw new TypeError('A checkout email address is required');
      const data = await request('/transaction/initialize', {
        reference, amount, currency, email: email.trim(), channels: [channel]
      });
      const url = new URL(data.authorization_url);
      if (url.origin !== 'https://checkout.paystack.com' || url.username || url.password || data.reference !== reference) {
        throw new Error('Paystack returned an unexpected checkout session');
      }
      return { reference, checkoutUrl: url.href };
    },

    async verify(expected) {
      checkPayment(expected);
      const { reference, amount } = expected;
      const data = await request('/transaction/verify/' + encodeURIComponent(reference));
      if (data.domain !== 'test' || data.currency !== currency || data.amount !== amount || data.reference !== reference
        || (data.status === 'success' && data.channel !== channel)) {
        throw new Error('Paystack verification did not match the expected test payment');
      }
      return { reference, amount, currency, paid: data.status === 'success' };
    },

    readSuccessfulCharge(rawBody, signature) {
      if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[0-9a-f]{128}$/i.test(signature)) return null;
      const digest = createHmac('sha512', secretKey).update(rawBody).digest();
      if (!timingSafeEqual(digest, Buffer.from(signature, 'hex'))) return null;
      let event;
      try { event = JSON.parse(rawBody.toString('utf8')); } catch { return null; }
      if (event?.event !== 'charge.success' || event.data?.domain !== 'test' || event.data.channel !== channel) return null;
      // A valid event is a signal to verify against the stored amount, never proof that a booking is paid.
      const { reference } = event.data;
      return typeof reference === 'string' && paymentReference.test(reference) ? reference : null;
    }
  };
}
