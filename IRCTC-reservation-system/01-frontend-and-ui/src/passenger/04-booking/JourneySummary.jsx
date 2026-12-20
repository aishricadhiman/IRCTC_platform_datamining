import { ArrowRight, Clock } from 'lucide-react';
import { formatDate, formatDuration } from '../../shared/utils/format';
import { AvailabilityText } from '../../shared/ui/Feedback';

export default function JourneySummary({ journey, availability, children }) {
  return (
    <section className="journey-summary card" aria-label="Journey details">
      <div className="journey-summary-head">
        <h2>
          {journey.trainName} ({journey.trainNumber})
        </h2>
        {journey.trainTypeLabel && <span className="badge badge-blue">{journey.trainTypeLabel}</span>}
        <span className="spacer" />
        <span className="badge badge-gray">{journey.classLabel}</span>
        <span className="badge badge-orange">{journey.quotaLabel}</span>
        {availability && (
          <span className="journey-availability">
            Availability: <AvailabilityText availability={availability} />
          </span>
        )}
      </div>
      <div className="journey-summary-body">
        <div className="journey-end">
          <strong className="journey-time">{journey.departureTime}</strong>
          <span className="journey-station">
            {journey.from.name} ({journey.from.code})
          </span>
          <span className="muted small">{formatDate(journey.departureDate, 'long')}</span>
        </div>
        <div className="journey-mid">
          <Clock size={15} aria-hidden="true" />
          <span>{formatDuration(journey.duration)} hrs</span>
          <ArrowRight size={18} aria-hidden="true" />
          {journey.distance != null && <span className="muted small">{journey.distance} km</span>}
        </div>
        <div className="journey-end end">
          <strong className="journey-time">{journey.arrivalTime}</strong>
          <span className="journey-station">
            {journey.to.name} ({journey.to.code})
          </span>
          <span className="muted small">{formatDate(journey.arrivalDate, 'long')}</span>
        </div>
      </div>
      {journey.boarding && journey.boarding.code !== journey.from.code && (
        <p className="journey-boarding small">
          Boarding at <strong>{journey.boarding.name} ({journey.boarding.code})</strong> on {formatDate(journey.boarding.date, 'long')} at{' '}
          {journey.boarding.time}
        </p>
      )}
      {children}
    </section>
  );
}
