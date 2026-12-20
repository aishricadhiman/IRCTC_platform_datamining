import { Router } from 'express';
import { requireAuth } from '../../backend/src/shared/middleware/auth.js';
import { completePayment, handleGatewayWebhook, initiatePayment } from './paymentService.js';

const router = Router();

// Called by the gateway, not the browser: authenticated by its signature, not a login.
// `req.rawBody` is kept by the JSON parser (see createApp) because the signature is
// computed over the exact bytes received.
router.post('/webhook', async (req, res) => {
  res.json(await handleGatewayWebhook({ rawBody: req.rawBody, signature: req.get('X-Razorpay-Signature') }));
});

router.use(requireAuth);

router.post('/initiate', async (req, res) => {
  res.status(201).json(await initiatePayment(req.user, req.body ?? {}));
});

router.post('/:paymentId/complete', async (req, res) => {
  res.json(await completePayment(req.user, req.params.paymentId, req.body ?? {}));
});

export default router;
