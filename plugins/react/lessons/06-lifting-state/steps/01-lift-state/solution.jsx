import { useState } from 'react';

function SearchBox({ value, onChange }) {
  return <input aria-label="Search jobs" value={value} onChange={(e) => onChange(e.target.value)} />;
}

function JobList({ jobs }) {
  return (
    <div>
      <p>{jobs.length} jobs</p>
      <ul>
        {jobs.map((job) => (
          <li key={job.id}>{job.title}</li>
        ))}
      </ul>
    </div>
  );
}

export default function JobSearch({ jobs }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = jobs.filter((job) => job.title.toLowerCase().includes(q));
  return (
    <section>
      <SearchBox value={query} onChange={setQuery} />
      <JobList jobs={shown} />
    </section>
  );
}
