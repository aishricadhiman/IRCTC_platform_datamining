import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, CreditCard, Landmark, Lock, QrCode, Smartphone, Wallet } from 'lucide-react';
import { paymentsApi } from '../../shared/api/services';
import { formatCurrency } from '../../shared/utils/format';
import { Spinner } from '../../shared/ui/Feedback';
import Modal from '../../shared/ui/Modal';

const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Bank of Baroda', 'Punjab National Bank', 'Canara Bank'];

function FakeQr() {
  // Decorative QR-like pattern; there is nothing to scan in the demo gateway.
  const cells = [];
  for (let y = 0; y < 21; y += 1) {
    for (let x = 0; x < 21; x += 1) {
      const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      const on = finder ? !(x % 6 && y % 6) || (x > 1 && x < 5 && y > 1 && y < 5) || (x > 15 && x < 19 && y > 1 && y < 5) || (x > 1 && x < 5 && y > 15 && y < 19) : (x * 7 + y * 13 + x * y) % 3 === 0;
      if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
    }
  }
  return (
    <svg viewBox="-1 -1 23 23" width="150" height="150" className="fake-qr" aria-label="Sample UPI QR code (demo)">
      <rect x="-1" y="-1" width="23" height="23" fill="#fff" />
      <g fill="#1b2433">{cells}</g>
    </svg>
  );
}

const METHOD_ICONS = { UPI: Smartphone, CARD: CreditCard, NETBANKING: Landmark, WALLET: Wallet };

export default function MockGateway({ payment, booking, onClose, onResult }) {
  const [step, setStep] = useState('details');
  const [upiMode, setUpiMode] = useState('id');
  const [upiId, setUpiId] = useState('');
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvv: '' });
  const [bank, setBank] = useState('');
  const [walletPassword, setWalletPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [seconds, setSeconds] = useState(300);
  const Icon = METHOD_ICONS[payment.method];

  useEffect(() => {
    if (step !== 'upi-wait') return undefined;
    const timer = setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const complete = async (outcome, extra = {}) => {
    setError('');
    const previous = step;
    setStep('processing');
    try {
      const res = await paymentsApi.complete(payment.id, { outcome, ...extra });
      setResult(res);
      setStep('result');
      onResult(res);
    } catch (err) {
      if (err.code === 'INVALID_OTP' || err.code === 'INVALID_UPI') {
        setError(err.message);
        setStep(previous);
      } else {
        setResult({ error: err });
        setStep('result');
      }
    }
  };

  const proceedDetails = (event) => {
    event.preventDefault();
    setError('');
    if (payment.method === 'UPI') {
      if (upiMode === 'id' && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())) {
        setError('Enter a valid UPI ID, for example priya@okaxis');
        return;
      }
      setStep('upi-wait');
      return;
    }
    if (payment.method === 'CARD') {
      const digits = card.number.replace(/\s/g, '');
      if (!/^\d{16}$/.test(digits)) return setError('Enter a valid 16 digit card number');
      if (!card.name.trim()) return setError('Enter the name on card');
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) return setError('Enter expiry as MM/YY');
      if (!/^\d{3}$/.test(card.cvv)) return setError('Enter the 3 digit CVV');
    }
    if (payment.method === 'NETBANKING' && !bank) return setError('Select your bank');
    if (payment.method === 'WALLET' && walletPassword.length < 4) return setError('Enter your eWallet transaction password');
    setStep('otp');
    return undefined;
  };

  const success = result?.booking?.status === 'BOOKED';
  const mobileHint = booking.contact.mobile.slice(-4);

  return (
    <Modal open title="IRCTC iPay · Demo Gateway" onClose={step === 'processing' ? undefined : onClose} size="sm" closeOnOverlay={false}>
      <div className="gateway">
        <div className="gateway-amount">
          <span className="gateway-merchant">
            <Icon size={18} aria-hidden="true" /> {payment.methodLabel}
          </span>
          <strong>{formatCurrency(payment.amount, { decimals: true })}</strong>
          <span className="small muted">Ref: {payment.reference}</span>
        </div>

        {error && <p className="field-error gateway-error" role="alert">{error}</p>}

        {step === 'details' && (
          <form className="stack" onSubmit={proceedDetails} noValidate>
            {payment.method === 'UPI' && (
              <>
                <div className="segmented" role="tablist">
                  <button type="button" role="tab" aria-selected={upiMode === 'id'} onClick={() => setUpiMode('id')}>Enter UPI ID</button>
                  <button type="button" role="tab" aria-selected={upiMode === 'qr'} onClick={() => setUpiMode('qr')}>Scan QR</button>
                </div>
                {upiMode === 'id' ? (
                  <div className="field">
                    <label className="field-label" htmlFor="upi-id">UPI ID / VPA</label>
                    <input id="upi-id" className="input" placeholder="yourname@bank" value={upiId} onChange={(e) => setUpiId(e.target.value)} autoComplete="off" />
                  </div>
                ) : (
                  <div className="gateway-qr">
                    <FakeQr />
                    <span className="small muted">Scan with any UPI app (simulated)</span>
                  </div>
                )}
                <button type="submit" className="btn btn-primary btn-block">
                  {upiMode === 'id' ? 'Verify & Pay' : 'I have scanned the QR'}
                </button>
              </>
            )}

            {payment.method === 'CARD' && (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="card-number">Card Number</label>
                  <input
                    id="card-number"
                    className="input"
                    inputMode="numeric"
                    placeholder="4111 1111 1111 1111"
                    value={card.number}
                    onChange={(e) => setCard({ ...card, number: e.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ') })}
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="card-name">Name on Card</label>
                  <input id="card-name" className="input" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} autoComplete="off" />
                </div>
                <div className="form-grid two">
                  <div className="field">
                    <label className="field-label" htmlFor="card-expiry">Expiry (MM/YY)</label>
                    <input
                      id="card-expiry"
                      className="input"
                      inputMode="numeric"
                      placeholder="MM/YY"
                      value={card.expiry}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setCard({ ...card, expiry: digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits });
                      }}
                      autoComplete="off"
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="card-cvv">CVV</label>
                    <input id="card-cvv" className="input" type="password" inputMode="numeric" maxLength={3} value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} autoComplete="off" />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary btn-block">Pay Securely</button>
              </>
            )}

            {payment.method === 'NETBANKING' && (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="bank">Select Bank</label>
                  <select id="bank" className="select" value={bank} onChange={(e) => setBank(e.target.value)}>
                    <option value="">-- Select your bank --</option>
                    {BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <button type="submit" className="btn btn-primary btn-block">Proceed to Bank</button>
              </>
            )}

            {payment.method === 'WALLET' && (
              <>
                <p className="small">IRCTC eWallet balance: <strong>₹25,000.00</strong> (demo)</p>
                <div className="field">
                  <label className="field-label" htmlFor="wallet-password">Transaction Password</label>
                  <input id="wallet-password" className="input" type="password" value={walletPassword} onChange={(e) => setWalletPassword(e.target.value)} />
                </div>
                <button type="submit" className="btn btn-primary btn-block">Pay from eWallet</button>
              </>
            )}

            <p className="gateway-note">
              <Lock size={13} aria-hidden="true" /> This is a simulated gateway for the project demo. No real money is charged and card details are not stored or sent.
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => complete('FAILURE')}>
              Cancel payment
            </button>
          </form>
        )}

        {step === 'upi-wait' && (
          <div className="stack gateway-wait">
            <QrCode size={40} className="tone-available" aria-hidden="true" />
            <p>
              A payment request has been sent to <strong>{upiMode === 'id' ? upiId : 'your UPI app'}</strong>. Approve it in your UPI app to complete the booking.
            </p>
            <p className="gateway-timer">
              Request expires in {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
            </p>
            <div className="gateway-sim">
              <span className="small muted">Simulate the response from the UPI app:</span>
              <button type="button" className="btn btn-primary btn-block" onClick={() => complete('SUCCESS', { upiId: upiMode === 'id' ? upiId.trim() : undefined })}>
                Approve Payment
              </button>
              <button type="button" className="btn btn-outline btn-block" onClick={() => complete('FAILURE')}>
                Decline Payment
              </button>
            </div>
          </div>
        )}

        {step === 'otp' && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              complete('SUCCESS', { otp });
            }}
            noValidate
          >
            <p>
              {payment.method === 'NETBANKING' ? `${bank}: ` : ''}Enter the One Time Password sent to your mobile number ending with <strong>{mobileHint}</strong>.
            </p>
            <div className="field">
              <label className="field-label" htmlFor="otp">OTP</label>
              <input id="otp" className="input otp-input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} autoComplete="one-time-code" />
              <span className="field-hint">Demo: enter any 6 digits, e.g. 123456</span>
            </div>
            <button type="submit" className="btn btn-primary btn-block">Submit OTP</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => complete('FAILURE')}>Cancel payment</button>
          </form>
        )}

        {step === 'processing' && (
          <div className="gateway-processing" role="status">
            <Spinner size={42} />
            <strong>Processing your payment...</strong>
            <span className="small muted">Please do not refresh the page or press the back button.</span>
          </div>
        )}

        {step === 'result' && (
          <div className="gateway-result">
            {success ? (
              <>
                <CircleCheck size={56} className="tone-available" aria-hidden="true" />
                <strong>Payment Successful</strong>
                <span className="small muted">Redirecting to your ticket...</span>
              </>
            ) : (
              <>
                <CircleX size={56} className="tone-waitlist" aria-hidden="true" />
                <strong>{result?.booking?.status === 'FAILED' ? 'Booking Failed' : 'Payment Failed'}</strong>
                <span className="small">
                  {result?.error?.message ?? result?.booking?.failureReason ?? result?.payment?.message}
                </span>
                <button type="button" className="btn btn-primary" onClick={onClose}>
                  {result?.booking?.status === 'PAYMENT_FAILED' ? 'Retry Payment' : 'Close'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
