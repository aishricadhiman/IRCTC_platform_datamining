// Client-side checks that mirror the backend rules, so users see mistakes
// before submitting. The server remains the source of truth.

export const patterns = {
  username: /^[A-Za-z0-9_]{3,35}$/,
  personName: /^[A-Za-z .]+$/,
  mobile: /^[6-9]\d{9}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  pincode: /^[1-9]\d{5}$/,
  pnr: /^\d{10}$/,
};

export function passwordProblem(password) {
  if (!password) return 'Enter password';
  if (password.length < 8 || password.length > 15) return 'Password must be 8 to 15 characters long';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter';
  if (!/[a-z]/.test(password)) return 'Password must contain at least one lowercase letter';
  if (!/\d/.test(password)) return 'Password must contain at least one digit';
  return '';
}

export function nameProblem(name, { min = 3, max = 16, label = 'Name' } = {}) {
  const value = (name ?? '').trim();
  if (!value) return `Enter ${label.toLowerCase()}`;
  if (value.length < min) return `${label} must be at least ${min} characters`;
  if (value.length > max) return `${label} can be at most ${max} characters`;
  if (!patterns.personName.test(value)) return `${label} can contain only letters, spaces and dots`;
  return '';
}

export function validatePassenger(passenger, { catering, quota }) {
  const errors = {};
  const nameError = nameProblem(passenger.name, { label: 'Name' });
  if (nameError) errors.name = nameError;

  const age = Number(passenger.age);
  if (passenger.age === '' || passenger.age == null) errors.age = 'Enter age';
  else if (!Number.isInteger(age) || age > 125) errors.age = 'Enter a valid age';
  else if (age < 5) errors.age = 'Below 5 years: add as infant';

  if (!passenger.gender) errors.gender = 'Select gender';
  if (catering && !passenger.foodChoice) errors.foodChoice = 'Select food choice';
  if (quota === 'LD' && passenger.gender && passenger.gender !== 'F') errors.gender = 'Ladies quota: female only';
  if (quota === 'SS' && passenger.gender && !errors.age) {
    const senior = passenger.gender === 'F' ? age >= 45 : age >= 60;
    if (!senior) errors.age = passenger.gender === 'F' ? 'Must be 45+ for this quota' : 'Must be 60+ for this quota';
  }
  return errors;
}

export function validateInfant(infant) {
  const errors = {};
  const nameError = nameProblem(infant.name);
  if (nameError) errors.name = nameError;
  const age = Number(infant.age);
  if (infant.age === '' || !Number.isInteger(age) || age < 0 || age > 4) errors.age = 'Age 0-4';
  if (!infant.gender) errors.gender = 'Select gender';
  return errors;
}
