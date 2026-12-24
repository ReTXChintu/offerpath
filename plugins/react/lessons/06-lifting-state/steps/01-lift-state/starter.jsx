import { useState } from 'react';

function SearchBox() {
  const [query, setQuery] = useState('');
  return (
    <input aria-label="Search jobs" value={query} onChange={(e) => setQuery(e.target.value)} />
  );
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
  return (
    <section>
      <SearchBox />
      <JobList jobs={jobs} />
    </section>
  );
}
