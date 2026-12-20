import { apiRequest } from './client';

// One function per backend endpoint. Request/response shapes are documented in
// docs/API_CONTRACT.md. If the backend team's API differs, adapt it here and
// the rest of the frontend keeps working unchanged.

export const metaApi = {
  get: () => apiRequest('/meta', { auth: false }),
};

export const authApi = {
  captcha: () => apiRequest('/auth/captcha', { auth: false }),
  login: ({ username, password, captchaId, captchaText }) =>
    apiRequest('/auth/login', { method: 'POST', auth: false, body: { username, password, captchaId, captchaText } }),
  register: (payload) => apiRequest('/auth/register', { method: 'POST', auth: false, body: payload }),
  checkUsername: (username, signal) => apiRequest('/auth/check-username', { auth: false, query: { username }, signal }),
  me: () => apiRequest('/auth/me'),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  forgotPassword: ({ username, email }) => apiRequest('/auth/forgot-password', { method: 'POST', auth: false, body: { username, email } }),
};

export const stationsApi = {
  search: (q, signal) => apiRequest('/stations', { auth: false, query: { q, limit: 10 }, signal }),
};

export const trainsApi = {
  search: ({ from, to, date, classCode, quota, flexible }, signal) =>
    apiRequest('/trains/search', { auth: false, query: { from, to, date, classCode, quota, flexible }, signal }),
  availability: (trainNumber, { from, to, date, classCode, quota, days = 6 }, signal) =>
    apiRequest(`/trains/${trainNumber}/availability`, { auth: false, query: { from, to, date, classCode, quota, days }, signal }),
  schedule: (trainNumber, signal) => apiRequest(`/trains/${trainNumber}/schedule`, { auth: false, signal }),
  find: (q, signal) => apiRequest('/trains', { auth: false, query: { q }, signal }),
  runningStatus: (trainNumber, date, signal) =>
    apiRequest(`/trains/${trainNumber}/running-status`, { auth: false, query: { date }, signal }),
  runningNow: (signal) => apiRequest('/trains/running-now', { auth: false, signal }),
};

export const bookingsApi = {
  quote: (payload) => apiRequest('/bookings/quote', { method: 'POST', body: payload }),
  create: (payload) => apiRequest('/bookings', { method: 'POST', body: payload }),
  list: () => apiRequest('/bookings'),
  get: (idOrPnr) => apiRequest(`/bookings/${idOrPnr}`),
  cancellationQuote: (idOrPnr, passengerNos) => apiRequest(`/bookings/${idOrPnr}/cancel/quote`, { method: 'POST', body: { passengerNos } }),
  cancel: (idOrPnr, passengerNos) => apiRequest(`/bookings/${idOrPnr}/cancel`, { method: 'POST', body: { passengerNos } }),
};

export const paymentsApi = {
  initiate: ({ bookingId, method }) => apiRequest('/payments/initiate', { method: 'POST', body: { bookingId, method } }),
  // Mock gateway: { outcome, otp, upiId }. Razorpay: { gatewayPaymentId, gatewaySignature } (verified by the server).
  complete: (paymentId, { outcome, otp, upiId, gatewayPaymentId, gatewaySignature }) =>
    apiRequest(`/payments/${paymentId}/complete`, { method: 'POST', body: { outcome, otp, upiId, gatewayPaymentId, gatewaySignature } }),
};

export const pnrApi = {
  status: (pnr) => apiRequest(`/pnr/${pnr}`, { auth: false }),
};

export const usersApi = {
  me: () => apiRequest('/users/me'),
  update: (payload) => apiRequest('/users/me', { method: 'PATCH', body: payload }),
  changePassword: (payload) => apiRequest('/users/me/password', { method: 'POST', body: payload }),
  masterPassengers: () => apiRequest('/users/me/master-passengers'),
  addMasterPassenger: (payload) => apiRequest('/users/me/master-passengers', { method: 'POST', body: payload }),
  updateMasterPassenger: (id, payload) => apiRequest(`/users/me/master-passengers/${id}`, { method: 'PUT', body: payload }),
  deleteMasterPassenger: (id) => apiRequest(`/users/me/master-passengers/${id}`, { method: 'DELETE' }),
};

export const announcementsApi = {
  // Public service notices shown in the strip under the header. Managed by staff
  // in the console (see docs/ADMIN_API.md).
  list: () => apiRequest('/announcements', { auth: false }),
};
