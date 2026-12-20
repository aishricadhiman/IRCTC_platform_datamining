// Default reference data. MetaContext replaces these with GET /api/meta when the
// backend provides it, so dropdowns always match what the server accepts.

export const CLASSES = [
  { code: '1A', label: 'AC First Class (1A)', ac: true, sleeper: true, berthPreferences: ['LB', 'UB'] },
  { code: 'EC', label: 'Exec. Chair Car (EC)', ac: true, sleeper: false, berthPreferences: ['WS'] },
  { code: '2A', label: 'AC 2 Tier (2A)', ac: true, sleeper: true, berthPreferences: ['LB', 'UB', 'SL', 'SU'] },
  { code: '3A', label: 'AC 3 Tier (3A)', ac: true, sleeper: true, berthPreferences: ['LB', 'MB', 'UB', 'SL', 'SU'] },
  { code: '3E', label: 'AC 3 Economy (3E)', ac: true, sleeper: true, berthPreferences: ['LB', 'MB', 'UB', 'SL', 'SU'] },
  { code: 'CC', label: 'AC Chair car (CC)', ac: true, sleeper: false, berthPreferences: ['WS'] },
  { code: 'SL', label: 'Sleeper (SL)', ac: false, sleeper: true, berthPreferences: ['LB', 'MB', 'UB', 'SL', 'SU'] },
  { code: '2S', label: 'Second Sitting (2S)', ac: false, sleeper: false, berthPreferences: ['WS'] },
];

export const QUOTAS = [
  { code: 'GN', label: 'GENERAL', maxPassengers: 6 },
  { code: 'LD', label: 'LADIES', maxPassengers: 6 },
  { code: 'SS', label: 'LOWER BERTH/SR.CITIZEN', maxPassengers: 2 },
  { code: 'HP', label: 'PERSON WITH DISABILITY', maxPassengers: 2 },
  { code: 'TQ', label: 'TATKAL', maxPassengers: 4 },
  { code: 'PT', label: 'PREMIUM TATKAL', maxPassengers: 4 },
];

export const BERTH_TYPES = {
  LB: 'LOWER',
  MB: 'MIDDLE',
  UB: 'UPPER',
  SL: 'SIDE LOWER',
  SU: 'SIDE UPPER',
  WS: 'WINDOW SIDE',
};

export const FOOD_CHOICES = [
  { code: 'VEG', label: 'Veg' },
  { code: 'NON_VEG', label: 'Non Veg' },
  { code: 'JAIN', label: 'Jain Meal' },
  { code: 'VEG_DIABETIC', label: 'Veg (Diabetic)' },
  { code: 'NON_VEG_DIABETIC', label: 'Non Veg (Diabetic)' },
  { code: 'NO_FOOD', label: 'No Food' },
];

export const PAYMENT_METHODS = [
  { code: 'UPI', label: 'BHIM / UPI' },
  { code: 'CARD', label: 'Credit / Debit Card' },
  { code: 'NETBANKING', label: 'Net Banking' },
  { code: 'WALLET', label: 'IRCTC eWallet' },
];

export const TRAIN_TYPES = [
  { code: 'RAJDHANI', label: 'Rajdhani', catering: true },
  { code: 'SHATABDI', label: 'Shatabdi', catering: true },
  { code: 'VANDE_BHARAT', label: 'Vande Bharat', catering: true },
  { code: 'TEJAS', label: 'Tejas', catering: true },
  { code: 'DURONTO', label: 'Duronto', catering: true },
  { code: 'HUMSAFAR', label: 'Humsafar', catering: false },
  { code: 'GARIB_RATH', label: 'Garib Rath', catering: false },
  { code: 'JAN_SHATABDI', label: 'Jan Shatabdi', catering: false },
  { code: 'SUPERFAST', label: 'Superfast', catering: false },
  { code: 'MAIL_EXPRESS', label: 'Mail/Express', catering: false },
];

export const RULES = { advanceReservationDays: 60, chartPreparationHours: 8, maxInfants: 2 };

export const GENDERS = [
  { code: 'M', label: 'Male' },
  { code: 'F', label: 'Female' },
  { code: 'T', label: 'Transgender' },
];

// Convenience fee per ticket, used only for the estimate before the server quote arrives.
export const CONVENIENCE_FEE = { UPI: { ac: 23.6, nonAc: 11.8 }, OTHER: { ac: 35.4, nonAc: 17.7 } };
export const INSURANCE_PER_PASSENGER = 0.45;

export const TIME_SLOTS = [
  { id: 'night', label: '00:00 - 06:00', from: 0, to: 360 },
  { id: 'morning', label: '06:00 - 12:00', from: 360, to: 720 },
  { id: 'afternoon', label: '12:00 - 18:00', from: 720, to: 1080 },
  { id: 'evening', label: '18:00 - 24:00', from: 1080, to: 1440 },
];

// Runs-on strip starts on Monday like IRCTC; values are JS day indexes (0 = Sunday).
export const WEEK_DISPLAY = [
  { index: 1, letter: 'M', name: 'Monday' },
  { index: 2, letter: 'T', name: 'Tuesday' },
  { index: 3, letter: 'W', name: 'Wednesday' },
  { index: 4, letter: 'T', name: 'Thursday' },
  { index: 5, letter: 'F', name: 'Friday' },
  { index: 6, letter: 'S', name: 'Saturday' },
  { index: 0, letter: 'S', name: 'Sunday' },
];

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

export const OCCUPATIONS = ['Government', 'Public Sector', 'Private Sector', 'Professional', 'Self Employed', 'Student', 'Homemaker', 'Retired', 'Other'];

// Premium train types carry a coloured corner flag on the train list, and the
// same swatch in the TRAIN TYPE filter; other types have none.
export const TRAIN_TYPE_COLORS = {
  RAJDHANI: '#cf7cf2',
  DURONTO: '#cf7cf2',
  SHATABDI: '#5bc0de',
  JAN_SHATABDI: '#5bc0de',
  VANDE_BHARAT: '#f0a24e',
  TEJAS: '#f0a24e',
  GARIB_RATH: '#8bc34a',
};
