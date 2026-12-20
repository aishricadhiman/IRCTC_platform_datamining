import { CONVENIENCE_FEE, INSURANCE_PER_PASSENGER } from './constants';

let keySeed = 0;
export const newKey = () => `row-${Date.now().toString(36)}-${(keySeed += 1)}`;

export const emptyPassenger = () => ({ key: newKey(), name: '', age: '', gender: '', nationality: 'India', berthPreference: '', foodChoice: '' });
export const emptyInfant = () => ({ key: newKey(), name: '', age: '', gender: '' });

export function initialPassengerForm(draft, user) {
  return {
    passengers: [emptyPassenger()],
    infants: [],
    contact: { mobile: user?.mobile ?? '', email: user?.email ?? '' },
    boardingStation: draft.train.from.code,
    preferences: { autoUpgrade: true, confirmBerthsOnly: false, lowerBerthOnly: false },
    travelInsurance: null,
    paymentMethod: 'UPI',
  };
}

// Converts the draft + form into the body expected by POST /bookings and /bookings/quote.
export function toBookingPayload(draft, form = draft.form) {
  return {
    trainNumber: draft.train.trainNumber,
    from: draft.train.from.code,
    to: draft.train.to.code,
    date: draft.date,
    classCode: draft.classCode,
    quota: draft.quota,
    boardingStation: form.boardingStation || draft.train.from.code,
    passengers: form.passengers.map(({ key, ...p }) => ({
      ...p,
      name: p.name.trim(),
      age: Number(p.age),
      berthPreference: p.berthPreference || null,
      foodChoice: p.foodChoice || null,
    })),
    infants: form.infants.map(({ key, ...infant }) => ({ ...infant, name: infant.name.trim(), age: Number(infant.age) })),
    contact: { mobile: form.contact.mobile.trim(), email: form.contact.email.trim() },
    preferences: form.preferences,
    travelInsurance: Boolean(form.travelInsurance),
    paymentMethod: form.paymentMethod,
  };
}

// Rough fare shown before the server quote is available.
export function estimateFare({ farePerAdult, passengers, isAc, paymentMethod, travelInsurance }) {
  const ticketFare = farePerAdult * passengers;
  const slab = CONVENIENCE_FEE[paymentMethod === 'UPI' ? 'UPI' : 'OTHER'];
  const convenienceFee = isAc ? slab.ac : slab.nonAc;
  const insurance = travelInsurance ? Math.round(INSURANCE_PER_PASSENGER * passengers * 100) / 100 : 0;
  return {
    ticketFare,
    convenienceFee,
    travelInsurance: insurance,
    totalAmount: Math.round((ticketFare + convenienceFee + insurance) * 100) / 100,
  };
}

export function convenienceFeeFor(isAc, method) {
  const slab = CONVENIENCE_FEE[method === 'UPI' ? 'UPI' : 'OTHER'];
  return isAc ? slab.ac : slab.nonAc;
}

// Normalises a booking (from the API) or a draft (from search) for JourneySummary.
export function journeyFromDraft(draft) {
  const t = draft.train;
  return {
    trainNumber: t.trainNumber,
    trainName: t.trainName,
    trainTypeLabel: t.trainTypeLabel,
    from: t.from,
    to: t.to,
    departureDate: draft.date,
    departureTime: t.departureTime,
    arrivalDate: t.arrivalDate,
    arrivalTime: t.arrivalTime,
    duration: t.duration,
    distance: t.distance,
    classLabel: draft.classLabel,
    quotaLabel: draft.quotaLabel,
  };
}

export function journeyFromBooking(booking) {
  const j = booking.journey;
  return {
    trainNumber: booking.train.number,
    trainName: booking.train.name,
    trainTypeLabel: booking.train.typeLabel,
    from: j.from,
    to: j.to,
    boarding: j.boarding,
    departureDate: j.departureDate,
    departureTime: j.departureTime,
    arrivalDate: j.arrivalDate,
    arrivalTime: j.arrivalTime,
    duration: j.duration,
    distance: j.distance,
    classLabel: booking.classLabel,
    quotaLabel: booking.quotaLabel,
  };
}

// Server validation details use paths like "passengers.0.name"; so do client errors.
export function detailsToErrors(details = []) {
  return Object.fromEntries(details.filter((d) => d.field).map((d) => [d.field, d.message]));
}
