import {
  CLASSES,
  CONVENIENCE_FEE,
  FARE_RULES,
  GST_RATE_AC,
  TRAIN_TYPES,
  TRAVEL_INSURANCE_PER_PASSENGER,
} from '../../backend/src/shared/data/meta.js';

const roundTo5 = (n) => Math.ceil(n / 5) * 5;
const round2 = (n) => Math.round(n * 100) / 100;

// Indian Railways fares taper for long journeys.
function telescopedKm(distance) {
  const d = Math.max(distance, 1);
  return Math.min(d, 500) + Math.min(Math.max(d - 500, 0), 1000) * 0.85 + Math.max(d - 1500, 0) * 0.7;
}

export function passengerFare({ trainType, classCode, quota, distance, duration, foodChoice }) {
  const rule = FARE_RULES[classCode];
  const type = TRAIN_TYPES[trainType];

  const baseFare = roundTo5(Math.max(rule.minBase, telescopedKm(distance) * rule.perKm * type.fareFactor));
  const reservationCharge = rule.reservation;
  const superfastCharge = type.superfast ? rule.superfast : 0;

  let tatkalCharge = 0;
  if (quota === 'TQ' || quota === 'PT') {
    const [share, min, max] = rule.tatkal;
    tatkalCharge = Math.round(Math.min(max, Math.max(min, baseFare * share)));
    if (quota === 'PT') tatkalCharge = roundTo5(tatkalCharge * 1.6);
  }

  let cateringCharge = 0;
  if (type.catering && rule.catering > 0 && foodChoice !== 'NO_FOOD') {
    const factor = duration < 360 ? 0.6 : duration > 1200 ? 1.4 : 1;
    cateringCharge = roundTo5(rule.catering * factor);
  }

  const taxable = baseFare + reservationCharge + superfastCharge + tatkalCharge + cateringCharge;
  const gst = CLASSES[classCode].ac ? Math.round(taxable * GST_RATE_AC) : 0;

  return { baseFare, reservationCharge, superfastCharge, tatkalCharge, cateringCharge, gst, total: taxable + gst };
}

export function convenienceFee(classCode, paymentMethod) {
  const slab = CONVENIENCE_FEE[paymentMethod === 'UPI' ? 'UPI' : 'OTHER'];
  return CLASSES[classCode].ac ? slab.ac : slab.nonAc;
}

export function ticketFare({ trainType, classCode, quota, distance, duration, passengers, travelInsurance, paymentMethod }) {
  const perPassenger = passengers.map((p) =>
    passengerFare({ trainType, classCode, quota, distance, duration, foodChoice: p.foodChoice }),
  );
  const sum = (key) => perPassenger.reduce((acc, fare) => acc + fare[key], 0);

  const ticketTotal = sum('total');
  const fee = convenienceFee(classCode, paymentMethod);
  const insurance = travelInsurance ? round2(TRAVEL_INSURANCE_PER_PASSENGER * passengers.length) : 0;

  return {
    perPassenger,
    baseFare: sum('baseFare'),
    reservationCharge: sum('reservationCharge'),
    superfastCharge: sum('superfastCharge'),
    tatkalCharge: sum('tatkalCharge'),
    cateringCharge: sum('cateringCharge'),
    gst: sum('gst'),
    ticketFare: ticketTotal,
    convenienceFee: fee,
    travelInsurance: insurance,
    totalAmount: round2(ticketTotal + fee + insurance),
    currency: 'INR',
  };
}

// Refund rules modelled on IRCTC's e-ticket cancellation policy.
export function cancellationTerms({ classCode, quota, status, fare, hoursToDeparture }) {
  const rule = FARE_RULES[classCode];
  const gstFactor = CLASSES[classCode].ac ? 1 + GST_RATE_AC : 1;

  if (status === 'CNF') {
    if (hoursToDeparture <= 4) {
      return { allowed: false, reason: 'Confirmed tickets cannot be cancelled within 4 hours of departure. Please file a TDR.' };
    }
    if (quota === 'TQ' || quota === 'PT') {
      return { allowed: true, charge: fare, refund: 0, rule: 'No refund on cancellation of confirmed Tatkal tickets' };
    }
    const flat = round2(rule.cancelFlat * gstFactor);
    let charge = flat;
    let ruleText = `Flat cancellation charge of ₹${flat} (more than 48 hours before departure)`;
    if (hoursToDeparture <= 12) {
      charge = Math.max(flat, round2(fare * 0.5));
      ruleText = '50% of fare deducted (between 12 and 4 hours before departure)';
    } else if (hoursToDeparture <= 48) {
      charge = Math.max(flat, round2(fare * 0.25));
      ruleText = '25% of fare deducted (between 48 and 12 hours before departure)';
    }
    charge = Math.min(charge, fare);
    return { allowed: true, charge, refund: round2(fare - charge), rule: ruleText };
  }

  // RAC and waitlisted tickets: clerkage charge until 30 minutes before departure.
  if (hoursToDeparture <= 0.5) {
    return { allowed: false, reason: 'RAC/Waitlisted tickets cannot be cancelled within 30 minutes of departure.' };
  }
  const clerkage = round2(60 * gstFactor);
  const charge = Math.min(clerkage, fare);
  return { allowed: true, charge, refund: round2(fare - charge), rule: `Clerkage charge of ₹${clerkage} for RAC/Waitlisted ticket` };
}
