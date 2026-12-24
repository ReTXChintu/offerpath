import { useEffect, useMemo, useReducer, useState } from 'react';

const COLUMNS = [
  { status: 'applied', title: 'Applied' },
  { status: 'interview', title: 'Interview' },
  { status: 'offer', title: 'Offer' },
];
const ORDER = COLUMNS.map((c) => c.status);

function boardReducer(jobs, action) {
  switch (action.type) {
    case 'added':
      return [...jobs, action.job];
    case 'moved':
      return jobs.map((job) =>
        job.id === action.id
          ? { ...job, status: ORDER[Math.min(ORDER.indexOf(job.status) + 1, ORDER.length - 1)] }
          : job,
      );
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export default function JobBoard({ initialJobs }) {
  const [jobs, dispatch] = useReducer(boardReducer, initialJobs);
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);

  const visible = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (job) => job.title.toLowerCase().includes(q) || job.company.toLowerCase().includes(q),
    );
  }, [jobs, debouncedQuery]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim() || !company.trim()) {
      setError('Title and company are required');
      return;
    }
    setError(null);
    dispatch({
      type: 'added',
      job: { id: crypto.randomUUID(), title: title.trim(), company: company.trim(), status: 'applied' },
    });
    setTitle('');
    setCompany('');
  }

  return (
    <main>
      <form onSubmit={handleSubmit}>
        <label>
          Title <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Company <input value={company} onChange={(e) => setCompany(e.target.value)} />
        </label>
        <button>Add</button>
        {error && <p role="alert">{error}</p>}
      </form>
      <input aria-label="Search jobs" value={query} onChange={(e) => setQuery(e.target.value)} />
      <p>
        Showing {visible.length} of {jobs.length} jobs
      </p>
      {COLUMNS.map((col) => (
        <section key={col.status}>
          <h2>{col.title}</h2>
          <ul>
            {visible
              .filter((job) => job.status === col.status)
              .map((job) => (
                <li key={job.id}>
                  {job.title} at {job.company}{' '}
                  {col.status !== 'offer' && (
                    <button onClick={() => dispatch({ type: 'moved', id: job.id })}>
                      Move {job.title}
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
