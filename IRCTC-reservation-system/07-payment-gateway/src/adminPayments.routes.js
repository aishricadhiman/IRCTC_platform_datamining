import { Router } from 'express';
import { requireAuth, requireStaff } from '../../backend/src/shared/middleware/auth.js';
import { recordAudit } from '../../backend/src/staff-console/auditService.js';
import { listPayments, paymentsSummary, settleRefund } from './adminPaymentService.js';

// Staff endpoints over payments and refunds. Mounted at /api/admin.

const router = Router();
router.use('/payments', requireAuth, requireStaff);

// --- Payments and refunds ---------------------------------------------------

router.get('/payments', (req, res) => {
  res.json(listPayments(req.query));
});

router.get('/payments/summary', (req, res) => {
  res.json(paymentsSummary(req.query));
});

router.post('/payments/:id/refund', async (req, res) => {
  const { payment, amount } = await settleRefund(req.params.id, req.body ?? {});
  recordAudit(req.user, 'REFUND_SETTLED', `payment:${payment.id}`, `Settled ₹${amount} refund on PNR ${payment.pnr ?? payment.bookingId}`, {
    amount,
    note: req.body?.note ?? null,
    gatewayRef: payment.gatewayRef,
    refundReference: payment.refundReference,
  });
  res.json({ payment });
});

export default router;
