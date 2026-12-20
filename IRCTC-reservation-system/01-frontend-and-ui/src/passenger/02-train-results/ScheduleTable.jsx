import { useApi } from '../../shared/hooks/useApi';
import { trainsApi } from '../../shared/api/services';
import { Alert, LoadingBlock } from '../../shared/ui/Feedback';
import Modal from '../../shared/ui/Modal';
import RunsOn from './RunsOn';

export function ScheduleTable({ schedule, highlight = [] }) {
  return (
    <div className="table-wrap">
      <table className="table schedule-table">
        <thead>
          <tr>
            <th>S.No.</th>
            <th>Station Code</th>
            <th>Station Name</th>
            <th>Arrival Time</th>
            <th>Departure Time</th>
            <th>Halt Time</th>
            <th>Distance (km)</th>
            <th>Day</th>
          </tr>
        </thead>
        <tbody>
          {schedule.stops.map((stop) => (
            <tr key={stop.seq} className={highlight.includes(stop.code) ? 'highlight' : ''}>
              <td>{stop.seq}</td>
              <td><strong>{stop.code}</strong></td>
              <td>{stop.name}</td>
              <td>{stop.arrival ?? 'Source'}</td>
              <td>{stop.departure ?? 'Destination'}</td>
              <td>{stop.haltMinutes != null ? `${stop.haltMinutes} min` : '--'}</td>
              <td>{stop.distance}</td>
              <td>{stop.day}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScheduleSummary({ schedule }) {
  return (
    <div className="schedule-summary">
      <div>
        <h3>
          {schedule.trainName} ({schedule.trainNumber})
        </h3>
        <p className="muted small">
          {schedule.source.name} ({schedule.source.code}) → {schedule.destination.name} ({schedule.destination.code})
        </p>
      </div>
      <div className="schedule-summary-meta">
        <span className="badge badge-blue">{schedule.trainTypeLabel}</span>
        <RunsOn runsOn={schedule.runsOn} />
        <span className="small muted">Classes: {schedule.classes.join(', ')}</span>
      </div>
    </div>
  );
}

export default function ScheduleModal({ trainNumber, highlight, onClose }) {
  const { data, error, loading, reload } = useApi((signal) => trainsApi.schedule(trainNumber, signal), [trainNumber]);
  return (
    <Modal open title="TRAIN SCHEDULE" onClose={onClose} size="xl">
      {loading && <LoadingBlock label="Loading schedule..." />}
      {error && <Alert tone="error" onRetry={reload}>{error.message}</Alert>}
      {data && (
        <div className="stack">
          <ScheduleSummary schedule={data} />
          <ScheduleTable schedule={data} highlight={highlight} />
        </div>
      )}
    </Modal>
  );
}
