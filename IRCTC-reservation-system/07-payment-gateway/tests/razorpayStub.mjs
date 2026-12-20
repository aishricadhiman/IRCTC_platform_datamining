// A local stand-in for Razorpay, so the real-gateway path can be tested
// without keys or network:
//   POST /v1/orders                 create an order (checks Basic auth)
//   POST /v1/payments/:id/refund    refund
//   GET  /checkout.js               a fake Razorpay Checkout for the browser
//   POST /test/pay                  what Checkout's "Pay" does: returns payment id + signature
// Signatures are computed exactly as Razorpay documents them, with the test secrets.
import crypto from 'node:crypto';
import http from 'node:http';

export const TEST_KEYS = {
  RAZORPAY_KEY_ID: 'rzp_test_localstub',
  RAZORPAY_KEY_SECRET: 'local_stub_key_secret',
  RAZORPAY_WEBHOOK_SECRET: 'local_stub_webhook_secret',
};

const hmac = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

export function signCheckout(orderId, paymentId, secret = TEST_KEYS.RAZORPAY_KEY_SECRET) {
  return hmac(secret, `${orderId}|${paymentId}`);
}

export function signWebhook(rawBody, secret = TEST_KEYS.RAZORPAY_WEBHOOK_SECRET) {
  return hmac(secret, rawBody);
}

const checkoutScript = (base) => `
  // Fake Razorpay Checkout: "pays" at once and calls the handler like the real one.
  window.Razorpay = function Razorpay(options) {
    this.options = options;
    this.handlers = {};
    this.on = (event, fn) => { this.handlers[event] = fn; };
    this.open = () => {
      fetch('${base}/test/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: options.order_id, key: options.key }) })
        .then((r) => r.json())
        .then((response) => options.handler(response));
    };
  };
`;

export function startRazorpayStub(port = 0) {
  const orders = new Map();
  const refunds = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const send = (status, data, type = 'application/json') => {
        res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' });
        res.end(type === 'application/json' ? JSON.stringify(data) : data);
      };
      if (req.method === 'OPTIONS') return send(204, '', 'text/plain');
      const base = `http://127.0.0.1:${server.address().port}`;
      const auth = Buffer.from(`${TEST_KEYS.RAZORPAY_KEY_ID}:${TEST_KEYS.RAZORPAY_KEY_SECRET}`).toString('base64');
      const authed = req.headers.authorization === `Basic ${auth}`;

      if (req.method === 'POST' && req.url === '/v1/orders') {
        if (!authed) return send(401, { error: { description: 'Authentication failed' } });
        const input = JSON.parse(body);
        const order = { id: `order_${crypto.randomBytes(7).toString('hex')}`, amount: input.amount, currency: input.currency, receipt: input.receipt, status: 'created' };
        orders.set(order.id, order);
        return send(200, order);
      }
      const refund = req.url.match(/^\/v1\/payments\/([^/]+)\/refund$/);
      if (req.method === 'POST' && refund) {
        if (!authed) return send(401, { error: { description: 'Authentication failed' } });
        const r = { id: `rfnd_${crypto.randomBytes(7).toString('hex')}`, payment_id: refund[1], amount: JSON.parse(body).amount };
        refunds.push(r);
        return send(200, r);
      }
      if (req.method === 'GET' && req.url === '/checkout.js') return send(200, checkoutScript(base), 'application/javascript');
      if (req.method === 'POST' && req.url === '/test/pay') {
        const { order_id: orderId } = JSON.parse(body);
        if (!orders.has(orderId)) return send(404, { error: { description: 'Unknown order' } });
        const paymentId = `pay_${crypto.randomBytes(7).toString('hex')}`;
        return send(200, { razorpay_payment_id: paymentId, razorpay_order_id: orderId, razorpay_signature: signCheckout(orderId, paymentId) });
      }
      return send(404, { error: { description: 'Not found' } });
    });
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      resolve({ url, apiUrl: `${url}/v1`, checkoutUrl: `${url}/checkout.js`, orders, refunds, close: () => new Promise((r) => server.close(r)) });
    });
  });
}
