import { Check } from 'lucide-react';

const STEPS = ['Passenger Details', 'Review Journey', 'Payment', 'Booking Confirmation'];

export default function Stepper({ current }) {
  return (
    <ol className="stepper" aria-label="Booking progress">
      {STEPS.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : '';
        return (
          <li key={step} className={state} aria-current={index === current ? 'step' : undefined}>
            <span className="step-number">{index < current ? <Check size={15} strokeWidth={3} /> : index + 1}</span>
            {step}
          </li>
        );
      })}
    </ol>
  );
}
