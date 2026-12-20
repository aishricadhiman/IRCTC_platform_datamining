import { useEffect, useRef, useState } from 'react';
import { paymentsApi } from '../../shared/api/services';
import { formatCurrency } from '../../shared/utils/format';
import { Alert, Spinner } from '../../shared/ui/Feedback';
import Modal from '../../shared/ui/Modal';

// Real gateway (the server runs with PAYMENT_GATEWAY=razorpay).
//
// Razorpay Checkout collects the payment on Razorpay's own screen. When it
// succeeds it hands back razorpay_payment_id and razorpay_signature; this
// component only forwards them. The server recomputes the signature with its
// secret key, and only a matching signature books the ticket
// (07-payment-gateway/src/gateways/razorpayGateway.js).

const loaded = new Map();

function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(
      src,
      new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => (window.Razorpay ? resolve() : reject(new Error('Razorpay Checkout did not load.')));
        script.onerror = () => {
          loaded.delete(src);
          reject(new Error('Could not reach Razorpay. Check your connection and try again.'));
        };
        document.body.appendChild(script);
      }),
    );
  }
  return loaded.get(src);
}

export default function RazorpayCheckout({ payment, checkout, booking, onResult, onClose }) {
  const [state, setState] = useState('opening'); // opening → open → verifying → done | error
  const [error, setError] = useState(null);
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;

    const finish = async (body) => {
      setState('verifying');
      try {
        const res = await paymentsApi.complete(payment.id, body);
        setState('done');
        onResult(res);
        if (res.booking?.status !== 'BOOKED') onClose();
      } catch (err) {
        setError(err.message);
        setState('error');
      }
    };

    loadScript(checkout.scriptUrl)
      .then(() => {
        const rzp = new window.Razorpay({
          key: checkout.keyId,
          order_id: checkout.orderId,
          amount: checkout.amount,
          currency: checkout.currency,
          name: 'IRCTC e-ticketing (demo)',
          description: `Train ticket · ${booking.train.number} · ${booking.transactionId}`,
          prefill: { email: booking.contact.email, contact: booking.contact.mobile },
          theme: { color: '#213d77' },
          handler: (response) => finish({ gatewayPaymentId: response.razorpay_payment_id, gatewaySignature: response.razorpay_signature }),
          modal: { ondismiss: () => onClose() },
        });
        rzp.on?.('payment.failed', () => finish({ outcome: 'FAILURE' }));
        setState('open');
        rzp.open();
      })
      .catch((err) => {
        setError(err.message);
        setState('error');
      });
  }, [checkout, payment.id, booking, onResult, onClose]);

  return (
    <Modal open title="Razorpay" onClose={state === 'verifying' ? undefined : onClose} size="sm" closeOnOverlay={false}>
      <div className="gateway razorpay-gateway" data-testid="razorpay-checkout">
        <div className="gateway-amount">
          <span className="gateway-merchant">{payment.methodLabel}</span>
          <strong>{formatCurrency(payment.amount, { decimals: true })}</strong>
          <span className="small muted">Order {checkout.orderId}</span>
        </div>
        {state === 'opening' && <Spinner label="Opening Razorpay Checkout…" />}
        {state === 'open' && <p className="small muted">Complete the payment in the Razorpay window.</p>}
        {state === 'verifying' && <Spinner label="Verifying the payment with Razorpay…" />}
        {state === 'done' && <p className="small">Payment verified.</p>}
        {state === 'error' && <Alert tone="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
