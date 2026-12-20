import { WEEK_DISPLAY } from '../../shared/utils/constants';

// runsOn is an array of 7 booleans indexed by JS weekday (0 = Sunday).
export default function RunsOn({ runsOn, label = 'Runs On:' }) {
  const daily = runsOn.every(Boolean);
  const names = WEEK_DISPLAY.filter((d) => runsOn[d.index]).map((d) => d.name);
  return (
    <span className="runs-on" aria-label={`Runs on ${daily ? 'all days' : names.join(', ')}`}>
      <span aria-hidden="true">{label}</span>
      {WEEK_DISPLAY.map((day) => (
        <span key={day.index} className={`runs-on-day ${runsOn[day.index] ? 'on' : ''}`} aria-hidden="true">
          {day.letter}
        </span>
      ))}
    </span>
  );
}
