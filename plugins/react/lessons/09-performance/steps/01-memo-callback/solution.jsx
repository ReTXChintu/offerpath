import { memo, useCallback, useState } from 'react';
import { countRender } from './track.js';

const Row = memo(function Row({ job, onPick }) {
  countRender('Row');
  return (
    <li>
      {job.title} <button onClick={() => onPick(job.title)}>Pick {job.title}</button>
    </li>
  );
});

export default function JobPicker({ jobs }) {
  const [notes, setNotes] = useState('');
  const [picked, setPicked] = useState(null);
  const handlePick = useCallback((title) => setPicked(title), []);

  return (
    <div>
      <textarea aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <p>Picked: {picked ?? 'nothing'}</p>
      <ul>
        {jobs.map((job) => (
          <Row key={job.id} job={job} onPick={handlePick} />
        ))}
      </ul>
    </div>
  );
}
