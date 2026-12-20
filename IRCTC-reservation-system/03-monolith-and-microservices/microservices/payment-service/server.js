import './env.js';
import adminPaymentsRouter from '../../../07-payment-gateway/src/adminPayments.routes.js';
import paymentsRouter from '../../../07-payment-gateway/src/payments.routes.js';
import { registerPaymentSubscriptions } from '../../../07-payment-gateway/src/paymentService.js';
import { startService } from '../createService.js';

// Payment service: payments and refunds. Asks the reservation service to change
// bookings over HTTP (RESERVATION_URL); learns about refunds owed from events.
await startService('payment-service', {
  routes: [
    ['/api/payments', paymentsRouter],
    ['/api/admin', adminPaymentsRouter],
  ],
  subscriptions: [registerPaymentSubscriptions],
});
