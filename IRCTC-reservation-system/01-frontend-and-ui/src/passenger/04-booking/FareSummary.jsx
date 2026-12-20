import { formatCurrency } from '../../shared/utils/format';

export default function FareSummary({ fare, detailed = false, estimated = false, title = 'Fare Summary', children }) {
  const breakup = [
    ['Base Fare', fare.baseFare],
    ['Reservation Charge', fare.reservationCharge],
    ['Superfast Charge', fare.superfastCharge],
    ['Tatkal Charge', fare.tatkalCharge],
    ['Catering Charge', fare.cateringCharge],
    ['GST', fare.gst],
  ].filter(([, value]) => value > 0);

  return (
    <aside className="fare-summary card" aria-label={title}>
      <div className="card-header">
        <h2 className="card-title">{title}</h2>
        {estimated && <span className="badge badge-amber">Estimated</span>}
      </div>
      <div className="card-body">
        <dl className="fare-rows">
          {detailed &&
            breakup.map(([label, value]) => (
              <div key={label} className="fare-row sub">
                <dt>{label}</dt>
                <dd>{formatCurrency(value)}</dd>
              </div>
            ))}
          <div className="fare-row">
            <dt>Ticket Fare</dt>
            <dd>{formatCurrency(fare.ticketFare)}</dd>
          </div>
          <div className="fare-row">
            <dt>Convenience Fee (Incl. of GST)</dt>
            <dd>{formatCurrency(fare.convenienceFee, { decimals: true })}</dd>
          </div>
          {fare.travelInsurance > 0 && (
            <div className="fare-row">
              <dt>Travel Insurance (Incl. of GST)</dt>
              <dd>{formatCurrency(fare.travelInsurance, { decimals: true })}</dd>
            </div>
          )}
          <div className="fare-row total">
            <dt>Total Fare</dt>
            <dd>{formatCurrency(fare.totalAmount, { decimals: true })}</dd>
          </div>
        </dl>
        {estimated && <p className="small muted">Final fare is calculated by the server on the next step.</p>}
        {children}
      </div>
    </aside>
  );
}
