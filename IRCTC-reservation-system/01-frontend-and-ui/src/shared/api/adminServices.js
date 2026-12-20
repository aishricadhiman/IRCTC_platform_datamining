import { apiRequest, tokenStore } from './client';

// Junction Console (staff) API. One function per endpoint in docs/ADMIN_API.md.
// Everything lives under /api/admin and requires a staff or admin session; the
// shapes here are the only place the console knows about the wire format.

export const adminOverviewApi = {
  get: (date, signal) => apiRequest('/admin/overview', { query: { date }, signal }),
};

// The booking detail endpoint answers with the passenger-API booking shape.
// Flattening the journey and payment here keeps every console screen on one
// vocabulary (the list-item vocabulary) instead of two.
function normaliseBooking(booking) {
  if (!booking) return booking;
  const journey = booking.journey ?? {};
  const payment = booking.payments?.[0] ?? booking.payment ?? null;
  return {
    ...booking,
    trainNumber: booking.train?.number ?? booking.trainNumber,
    trainName: booking.train?.name ?? booking.trainName,
    from: journey.from?.code ?? booking.from,
    to: journey.to?.code ?? booking.to,
    fromName: journey.from?.name ?? booking.fromName,
    toName: journey.to?.name ?? booking.toName,
    journeyDate: journey.departureDate ?? booking.journeyDate,
    amount: booking.fare?.totalAmount ?? booking.amount ?? payment?.amount,
    paymentStatus: payment?.status ?? booking.paymentStatus,
    paymentMethod: booking.paymentMethod ?? payment?.method,
    paxList: booking.passengers ?? [],
    payments: (booking.payments ?? (payment ? [payment] : [])).map((p) => ({
      ...p,
      gatewayRef: p.gatewayRef ?? p.reference,
    })),
    refunds:
      booking.refunds?.length
        ? booking.refunds
        : (booking.cancellations ?? []).map((c) => ({
            id: c.id,
            amount: c.refundAmount,
            status: c.refundStatus === 'REFUND PROCESSED' ? 'SETTLED' : 'PENDING',
            settledAt: c.cancelledAt,
            requestedAt: c.cancelledAt,
          })),
  };
}

const EVENT_LABELS = {
  BOOKED: 'Booking created',
  PAYMENT_PAID: 'Payment captured',
  PAYMENT_FAILED: 'Payment failed',
  PAYMENT_INITIATED: 'Payment started',
  CANCELLED: 'Cancelled',
  PARTIALLY_CANCELLED: 'Passengers cancelled',
  CHART_PREPARED: 'Chart prepared',
  EXPIRED: 'Hold expired',
};

export const adminBookingsApi = {
  list: (params, signal) => apiRequest('/admin/bookings', { query: params, signal }),
  get: async (idOrPnr, signal) => {
    const data = await apiRequest(`/admin/bookings/${idOrPnr}`, { signal });
    const booking = normaliseBooking(data.booking ?? data);
    return {
      ...booking,
      timeline: (booking.timeline ?? []).map((event) => ({
        ...event,
        label: event.label ?? EVENT_LABELS[event.event] ?? event.event,
      })),
    };
  },
  // The refund preview the passenger API returns, mapped to the totals the
  // confirmation dialog shows before anything is cancelled.
  cancelQuote: async (idOrPnr, passengerNos) => {
    const quote = await apiRequest(`/admin/bookings/${idOrPnr}/cancel/quote`, { method: 'POST', body: { passengerNos } });
    return {
      passengerNos,
      rows: quote.passengers ?? [],
      fareCharged: quote.totalFare ?? quote.fareCharged ?? 0,
      cancellationCharge: quote.totalCharges ?? quote.cancellationCharge ?? 0,
      gstOnCharge: quote.gstOnCharge ?? 0,
      refundAmount: quote.totalRefund ?? quote.refundAmount ?? 0,
      hoursToDeparture: quote.hoursToDeparture,
      note: quote.note ?? quote.rule ?? quote.passengers?.[0]?.rule,
    };
  },
  cancel: async (idOrPnr, { passengerNos, reason }) => {
    const result = await apiRequest(`/admin/bookings/${idOrPnr}/cancel`, { method: 'POST', body: { passengerNos, reason } });
    return { ...result, booking: normaliseBooking(result.booking) };
  },
  resend: (idOrPnr, channel) => apiRequest(`/admin/bookings/${idOrPnr}/resend`, { method: 'POST', body: { channel } }),
};

export const adminTrainsApi = {
  list: (params, signal) => apiRequest('/admin/trains', { query: params, signal }),
  get: (number, signal) => apiRequest(`/admin/trains/${number}`, { signal }),
  update: async (number, payload) => (await apiRequest(`/admin/trains/${number}`, { method: 'PATCH', body: payload })).train,
  // Answers with { before, after, limits }; the grid wants one row, so the saved
  // limits and the recomputed counts are merged back into the row shape.
  updateInventory: async (number, payload) => {
    const result = await apiRequest(`/admin/trains/${number}/inventory`, { method: 'PATCH', body: payload });
    const after = result.after ?? {};
    const limits = result.limits ?? {};
    const total = limits.total ?? after.total ?? payload.total;
    return {
      date: result.date,
      classCode: result.classCode,
      quota: result.quota,
      ...after,
      total,
      racTotal: limits.racSeats ?? after.racTotal,
      wlLimit: limits.wlLimit ?? after.wlLimit,
      available: Math.max(0, (total ?? 0) - (after.booked ?? 0)),
    };
  },
  prepareChart: (number, date) => apiRequest(`/admin/trains/${number}/chart`, { method: 'POST', body: { date } }),
};

export const adminUsersApi = {
  list: (params, signal) => apiRequest('/admin/users', { query: params, signal }),
  get: (id, signal) => apiRequest(`/admin/users/${id}`, { signal }),
  update: async (id, payload) => (await apiRequest(`/admin/users/${id}`, { method: 'PATCH', body: payload })).user,
};

export const adminPaymentsApi = {
  list: (params, signal) => apiRequest('/admin/payments', { query: params, signal }),
  summary: (params, signal) => apiRequest('/admin/payments/summary', { query: params, signal }),
  refund: async (id, { amount, note }) =>
    (await apiRequest(`/admin/payments/${id}/refund`, { method: 'POST', body: { amount, note } })).payment,
};

export const adminReportsApi = {
  revenue: (params, signal) => apiRequest('/admin/reports/revenue', { query: params, signal }),
  occupancy: (params, signal) => apiRequest('/admin/reports/occupancy', { query: params, signal }),
  // The export endpoint answers with text/csv, so it bypasses apiRequest (which
  // parses JSON) and streams into a blob the browser downloads.
  exportCsv: async ({ type, from, to }) => {
    const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
    const url = new URL(`${base}/admin/reports/export`, window.location.origin);
    Object.entries({ type, from, to }).forEach(([k, v]) => {
      if (v) url.searchParams.set(k, v);
    });
    const token = tokenStore.get();
    const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) throw new Error(`Export failed with status ${response.status}`);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = match?.[1] ?? `report-${type}-${from}-to-${to}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(href);
    return link.download;
  },
};

export const adminAnnouncementsApi = {
  list: async (signal) => {
    const data = await apiRequest('/admin/announcements', { signal });
    return Array.isArray(data) ? data : (data.announcements ?? data.items ?? []);
  },
  create: async (payload) => (await apiRequest('/admin/announcements', { method: 'POST', body: payload })).announcement,
  update: async (id, payload) =>
    (await apiRequest(`/admin/announcements/${id}`, { method: 'PATCH', body: payload })).announcement,
  remove: (id) => apiRequest(`/admin/announcements/${id}`, { method: 'DELETE' }),
};

export const adminAuditApi = {
  list: (params, signal) => apiRequest('/admin/audit', { query: params, signal }),
};

// What staff and passengers just did, newest first; `since` is the last seq seen.
export const adminLiveApi = {
  activity: ({ since, limit } = {}, signal) => apiRequest('/admin/live/activity', { query: { since, limit }, signal }),
};
