import { mockGateway } from './mockGateway.js';
import { razorpayGateway } from './razorpayGateway.js';

// Every gateway implements the same four calls:
//   createOrder({ paymentId, amount, method, bookingId }) → { orderId, checkout }
//   verifyPayment({ payment, input })                     → { paid, gatewayPaymentId? }
//   refund({ payment, amount })                           → { refundId, amount }
//   verifyWebhook({ rawBody, signature })                 → { valid, event? }

const adapters = { mock: mockGateway, razorpay: razorpayGateway };

function select() {
  const name = (process.env.PAYMENT_GATEWAY || 'mock').toLowerCase();
  const adapter = adapters[name];
  if (!adapter) throw new Error(`Unknown PAYMENT_GATEWAY "${name}". Use one of: ${Object.keys(adapters).join(', ')}`);
  if (name === 'razorpay' && !(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)) {
    throw new Error('PAYMENT_GATEWAY=razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET');
  }
  return adapter;
}

export const gateway = select();

// The adapter a payment was made through: a refund must go back the same way,
// even if the configured gateway has changed since (seeded payments are 'mock').
export const gatewayFor = (name) => adapters[name] ?? mockGateway;
