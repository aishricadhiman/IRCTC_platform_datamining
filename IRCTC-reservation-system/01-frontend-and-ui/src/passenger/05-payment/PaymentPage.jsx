import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { CreditCard, Landmark, Smartphone, Timer, Wallet } from 'lucide-react';
import { bookingsApi, paymentsApi } from '../../shared/api/services';
import FareSummary from '../04-booking/FareSummary';
import JourneySummary from '../04-booking/JourneySummary';
import MockGateway from './MockGateway';
import RazorpayCheckout from './RazorpayCheckout';
import { Alert, EmptyState, LoadingBlock, PageLoader } from '../../shared/ui/Feedback';
import Stepper from '../04-booking/Stepper';
import { useBooking } from '../04-booking/BookingContext';
import { useMeta } from '../../shared/context/MetaContext';
import { useToast } from '../../shared/context/ToastContext';
import { useDocumentTitle, useNow } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import { convenienceFeeFor, journeyFromBooking } from '../../shared/utils/booking';
import { formatCurrency } from '../../shared/utils/format';

const METHODS = [
  { code: 'UPI', title: 'BHIM / UPI', text: 'Pay using BHIM, PhonePe, Google Pay, Paytm or any UPI app.', icon: Smartphone, badge: 'Lowest fee' },
  { code: 'CARD', title: 'Credit / Debit Cards', text: 'Visa, MasterCard, RuPay and American Express cards.', icon: CreditCard },
  { code: 'NETBANKING', title: 'Net Banking', text: 'All major Indian banks — SBI, HDFC, ICICI, Axis and more.', icon: Landmark },
  { code: 'WALLET', title: 'IRCTC eWallet', text: 'Pay instantly from your IRCTC eWallet balance.', icon: Wallet },
];

export default function PaymentPage() {
  useDocumentTitle('Payment');
  const { bookingId } = useParams();
  const { data, error, loading, reload, setData } = useApi(() => bookingsApi.get(bookingId), [bookingId]);
  const booking = data?.booking;

  if (loading && !booking) return <LoadingBlock label="Loading booking..." />;
  if (error) {
    return (
      <div className="container page">
        <Alert tone="error" title="Could not load booking" onRetry={reload}>{error.message}</Alert>
      </div>
    );
  }
  if (!booking) return null;
  if (booking.status === 'BOOKED') return <Navigate to={`/booking/confirmation/${booking.id}`} replace />;
  if (!['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(booking.status)) {
    return (
      <div className="container page">
        <div className="card">
          <EmptyState icon={Timer} title={booking.statusLabel} action={<Link className="btn btn-primary" to="/">Search Trains Again</Link>}>
            {booking.failureReason ?? 'This booking can no longer be paid for.'}
          </EmptyState>
        </div>
      </div>
    );
  }
  return <PaymentForm booking={booking} onBookingChange={(next) => setData({ booking: next })} onRefresh={reload} />;
}

function PaymentForm({ booking, onBookingChange, onRefresh }) {
  const navigate = useNavigate();
  const toast = useToast();
  const meta = useMeta();
  const { clearDraft } = useBooking();
  const now = useNow(1000);
  const [method, setMethod] = useState(booking.paymentMethod === 'UPI' ? 'UPI' : 'CARD');
  const [payment, setPayment] = useState(null);
  const [checkout, setCheckout] = useState(null);
  const [initiating, setInitiating] = useState(false);
  const [error, setError] = useState(null);

  const remaining = Math.max(0, Math.floor((Date.parse(booking.expiresAt) - now) / 1000));
  useEffect(() => {
    if (remaining === 0 && !payment) onRefresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining === 0]);

  const isAc = meta.classInfo(booking.classCode)?.ac;
  const fee = convenienceFeeFor(isAc, method);
  const fare = {
    ...booking.fare,
    convenienceFee: fee,
    totalAmount: Math.round((booking.fare.ticketFare + fee + booking.fare.travelInsurance) * 100) / 100,
  };

  const pay = async () => {
    setError(null);
    setInitiating(true);
    try {
      const res = await paymentsApi.initiate({ bookingId: booking.id, method });
      onBookingChange(res.booking);
      setCheckout(res.checkout ?? null);
      setPayment(res.payment);
    } catch (err) {
      setError(err);
      if (err.code === 'BOOKING_EXPIRED') onRefresh();
    } finally {
      setInitiating(false);
    }
  };

  const handleResult = (res) => {
    if (res.booking?.status === 'BOOKED') {
      // Let the gateway show its success screen briefly before moving to the ticket.
      toast.success(`Ticket booked successfully. PNR: ${res.booking.pnr}`);
      clearDraft();
      setTimeout(() => navigate(`/booking/confirmation/${res.booking.id}`), 1200);
      return;
    }
    if (res.booking) onBookingChange(res.booking);
    if (res.booking?.status === 'FAILED') toast.error('Booking failed. The amount will be refunded.');
    if (res.booking?.status === 'PAYMENT_FAILED') toast.error('Payment failed. You can retry the payment.');
  };

  const minutes = String(Math.floor(remaining / 60)).padStart(2, '0');
  const secs = String(remaining % 60).padStart(2, '0');

  return (
    <div className="container page booking-page">
      {initiating && <PageLoader label="Connecting to payment gateway..." />}
      <Stepper current={2} />
      <JourneySummary journey={journeyFromBooking(booking)} />

      <div className="booking-layout">
        <div className="booking-main">
          <div className={`payment-timer ${remaining < 120 ? 'urgent' : ''}`} role="timer" aria-live="off">
            <Timer size={18} aria-hidden="true" />
            Complete your payment within <strong>{minutes}:{secs}</strong> to confirm this booking.
            <span className="spacer" />
            <span className="small">Transaction ID: {booking.transactionId}</span>
          </div>

          {booking.status === 'PAYMENT_FAILED' && (
            <Alert tone="warning" title="Previous payment attempt failed">
              {booking.failureReason} You can try again with the same or a different payment method.
            </Alert>
          )}
          {error && <Alert tone="error">{error.message}</Alert>}

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Payment Methods</h2>
            </div>
            <div className="card-body payment-methods" role="radiogroup" aria-label="Payment methods">
              {METHODS.map(({ code, title, text, icon: Icon, badge }) => (
                <label key={code} className={`payment-method ${method === code ? 'selected' : ''}`}>
                  <input type="radio" name="method" value={code} checked={method === code} onChange={() => setMethod(code)} />
                  <span className="payment-method-icon"><Icon size={24} aria-hidden="true" /></span>
                  <span className="payment-method-text">
                    <strong>
                      {title} {badge && <span className="badge badge-green">{badge}</span>}
                    </strong>
                    <span className="small muted">{text}</span>
                    <span className="small">Convenience fee: {formatCurrency(convenienceFeeFor(isAc, code), { decimals: true })}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <div className="booking-actions">
            <button type="button" className="btn btn-outline" onClick={() => navigate('/booking/review')}>
              Back
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={pay} disabled={initiating || remaining === 0}>
              Pay &amp; Book {formatCurrency(fare.totalAmount, { decimals: true })}
            </button>
          </div>
        </div>

        <div className="booking-side">
          <FareSummary fare={fare} detailed />
          <div className="card passenger-mini">
            <div className="card-body">
              <strong className="small">Passengers ({booking.passengers.length})</strong>
              <ul>
                {booking.passengers.map((p) => (
                  <li key={p.no}>
                    {p.no}. {p.name} ({p.age}, {p.gender})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* The server says which gateway the payment runs on: Razorpay Checkout, or the simulated IRCTC iPay. */}
      {payment && checkout?.gateway === 'razorpay' && (
        <RazorpayCheckout
          key={payment.id}
          payment={payment}
          checkout={checkout}
          booking={booking}
          onResult={handleResult}
          onClose={() => {
            setPayment(null);
            onRefresh();
          }}
        />
      )}
      {payment && checkout?.gateway !== 'razorpay' && (
        <MockGateway
          key={payment.id}
          payment={payment}
          booking={booking}
          onResult={handleResult}
          onClose={() => {
            setPayment(null);
            onRefresh();
          }}
        />
      )}
    </div>
  );
}
