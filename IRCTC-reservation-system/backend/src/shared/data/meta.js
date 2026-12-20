// Reference data shared by search, fare, availability and booking logic.
// The frontend reads the same values from GET /api/meta.

export const CLASSES = {
  '1A': { code: '1A', label: 'AC First Class (1A)', ac: true, sleeper: true, rac: false, coachPrefix: 'H', coaches: 1, perCoach: 24, layout: '1A' },
  EC: { code: 'EC', label: 'Exec. Chair Car (EC)', ac: true, sleeper: false, rac: false, coachPrefix: 'E', coaches: 2, perCoach: 56, layout: 'EC' },
  '2A': { code: '2A', label: 'AC 2 Tier (2A)', ac: true, sleeper: true, rac: true, coachPrefix: 'A', coaches: 2, perCoach: 54, layout: '2A' },
  '3A': { code: '3A', label: 'AC 3 Tier (3A)', ac: true, sleeper: true, rac: true, coachPrefix: 'B', coaches: 6, perCoach: 72, layout: '3A' },
  '3E': { code: '3E', label: 'AC 3 Economy (3E)', ac: true, sleeper: true, rac: true, coachPrefix: 'M', coaches: 2, perCoach: 80, layout: '3A' },
  CC: { code: 'CC', label: 'AC Chair car (CC)', ac: true, sleeper: false, rac: false, coachPrefix: 'C', coaches: 8, perCoach: 78, layout: 'CC' },
  SL: { code: 'SL', label: 'Sleeper (SL)', ac: false, sleeper: true, rac: true, coachPrefix: 'S', coaches: 10, perCoach: 72, layout: 'SL' },
  '2S': { code: '2S', label: 'Second Sitting (2S)', ac: false, sleeper: false, rac: false, coachPrefix: 'D', coaches: 4, perCoach: 108, layout: '2S' },
};

// Display order used by IRCTC (highest class first).
export const CLASS_ORDER = ['1A', 'EC', '2A', '3A', '3E', 'CC', 'SL', '2S'];

export const QUOTAS = {
  GN: { code: 'GN', label: 'GENERAL', maxPassengers: 6 },
  LD: { code: 'LD', label: 'LADIES', maxPassengers: 6 },
  SS: { code: 'SS', label: 'LOWER BERTH/SR.CITIZEN', maxPassengers: 2 },
  HP: { code: 'HP', label: 'PERSON WITH DISABILITY', maxPassengers: 2 },
  TQ: { code: 'TQ', label: 'TATKAL', maxPassengers: 4 },
  PT: { code: 'PT', label: 'PREMIUM TATKAL', maxPassengers: 4 },
};

export const BERTH_TYPES = {
  LB: 'LOWER',
  MB: 'MIDDLE',
  UB: 'UPPER',
  SL: 'SIDE LOWER',
  SU: 'SIDE UPPER',
  WS: 'WINDOW SIDE',
  MS: 'MIDDLE SEAT',
  AS: 'AISLE',
};

// Which berth preferences a passenger may choose for each coach layout.
export const BERTH_PREFERENCES_BY_LAYOUT = {
  SL: ['LB', 'MB', 'UB', 'SL', 'SU'],
  '3A': ['LB', 'MB', 'UB', 'SL', 'SU'],
  '2A': ['LB', 'UB', 'SL', 'SU'],
  '1A': ['LB', 'UB'],
  CC: ['WS'],
  EC: ['WS'],
  '2S': ['WS'],
};

// Berth/seat type pattern repeated through a coach, indexed by (berthNo - 1) % length.
export const LAYOUT_PATTERNS = {
  SL: ['LB', 'MB', 'UB', 'LB', 'MB', 'UB', 'SL', 'SU'],
  '3A': ['LB', 'MB', 'UB', 'LB', 'MB', 'UB', 'SL', 'SU'],
  '2A': ['LB', 'UB', 'LB', 'UB', 'SL', 'SU'],
  '1A': ['LB', 'UB'],
  CC: ['WS', 'MS', 'AS', 'AS', 'WS'],
  EC: ['WS', 'AS', 'AS', 'WS'],
  '2S': ['WS', 'MS', 'AS', 'AS', 'MS', 'WS'],
};

export const FOOD_CHOICES = {
  VEG: 'Veg',
  NON_VEG: 'Non Veg',
  JAIN: 'Jain Meal',
  VEG_DIABETIC: 'Veg (Diabetic)',
  NON_VEG_DIABETIC: 'Non Veg (Diabetic)',
  NO_FOOD: 'No Food',
};

export const TRAIN_TYPES = {
  RAJDHANI: { label: 'Rajdhani', speed: 76, catering: true, superfast: true, fareFactor: 1.2, classes: ['1A', '2A', '3A'] },
  SHATABDI: { label: 'Shatabdi', speed: 78, catering: true, superfast: true, fareFactor: 1.15, classes: ['EC', 'CC'] },
  VANDE_BHARAT: { label: 'Vande Bharat', speed: 84, catering: true, superfast: true, fareFactor: 1.3, classes: ['EC', 'CC'] },
  TEJAS: { label: 'Tejas', speed: 72, catering: true, superfast: true, fareFactor: 1.25, classes: ['EC', 'CC'] },
  DURONTO: { label: 'Duronto', speed: 72, catering: true, superfast: true, fareFactor: 1.15, classes: ['1A', '2A', '3A', 'SL'] },
  HUMSAFAR: { label: 'Humsafar', speed: 62, catering: false, superfast: true, fareFactor: 1.15, classes: ['3A', 'SL'] },
  GARIB_RATH: { label: 'Garib Rath', speed: 64, catering: false, superfast: true, fareFactor: 0.72, classes: ['3A', 'CC'] },
  JAN_SHATABDI: { label: 'Jan Shatabdi', speed: 58, catering: false, superfast: true, fareFactor: 1, classes: ['CC', '2S'] },
  SUPERFAST: { label: 'Superfast', speed: 57, catering: false, superfast: true, fareFactor: 1, classes: ['1A', '2A', '3A', 'SL', '2S'] },
  MAIL_EXPRESS: { label: 'Mail/Express', speed: 50, catering: false, superfast: false, fareFactor: 1, classes: ['2A', '3A', 'SL', '2S'] },
};

export const FARE_RULES = {
  // perKm applies to the first 500 km; longer journeys are telescoped (cheaper per km).
  '1A': { perKm: 3.55, minBase: 1100, reservation: 60, superfast: 75, tatkal: [0.3, 400, 500], catering: 450, cancelFlat: 240 },
  EC: { perKm: 2.55, minBase: 500, reservation: 60, superfast: 75, tatkal: [0.3, 400, 500], catering: 420, cancelFlat: 240 },
  '2A': { perKm: 2.1, minBase: 650, reservation: 50, superfast: 45, tatkal: [0.3, 400, 500], catering: 380, cancelFlat: 200 },
  '3A': { perKm: 1.45, minBase: 440, reservation: 40, superfast: 45, tatkal: [0.3, 300, 400], catering: 350, cancelFlat: 180 },
  '3E': { perKm: 1.3, minBase: 330, reservation: 40, superfast: 45, tatkal: [0.3, 300, 400], catering: 350, cancelFlat: 180 },
  CC: { perKm: 1.2, minBase: 250, reservation: 40, superfast: 45, tatkal: [0.3, 125, 225], catering: 320, cancelFlat: 180 },
  SL: { perKm: 0.53, minBase: 100, reservation: 20, superfast: 30, tatkal: [0.3, 100, 200], catering: 250, cancelFlat: 120 },
  '2S': { perKm: 0.34, minBase: 30, reservation: 15, superfast: 15, tatkal: [0.1, 10, 15], catering: 0, cancelFlat: 60 },
};

// Convenience fee charged once per ticket (already includes 18% GST).
export const CONVENIENCE_FEE = {
  UPI: { ac: 23.6, nonAc: 11.8 },
  OTHER: { ac: 35.4, nonAc: 17.7 },
};

export const TRAVEL_INSURANCE_PER_PASSENGER = 0.45;
export const GST_RATE_AC = 0.05;
export const ADVANCE_RESERVATION_DAYS = 60;
export const CHART_PREPARATION_HOURS = 8;
export const MAX_INFANTS = 2;

export const PAYMENT_METHODS = {
  UPI: 'BHIM / UPI',
  CARD: 'Credit / Debit Card',
  NETBANKING: 'Net Banking',
  WALLET: 'IRCTC eWallet',
};
