import { randomDigits } from '../../../backend/src/shared/lib/random.js';

// "IRCTC iPay" — the simulated gateway used by default.
//
// No money moves. The frontend's MockGateway screen plays the part of the bank
// and reports the outcome the user chose (approve / decline). That is exactly
// the step a real gateway replaces with a signed confirmation (see
// razorpayGateway.js), which is why this adapter must never run in production.

export const mockGateway = {
  name: 'mock',

  async createOrder({ paymentId }) {
    return { orderId: `mock_order_${randomDigits(12)}`, checkout: { gateway: 'mock', paymentId } };
  },

  async verifyPayment({ input }) {
    return { paid: input.outcome === 'SUCCESS' };
  },

  async refund({ payment, amount }) {
    return { refundId: `mock_rfnd_${randomDigits(12)}`, amount, paymentId: payment.id };
  },

  verifyWebhook() {
    return { valid: false, reason: 'The mock gateway sends no webhooks.' };
  },
};
