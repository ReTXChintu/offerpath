import { useReducer, useState } from 'react';

const COLUMNS = [
  { status: 'applied', title: 'Applied' },
  { status: 'interview', title: 'Interview' },
  { status: 'offer', title: 'Offer' },
];

function boardReducer(jobs, action) {
  // added, moved
  return jobs;
}

export default function JobBoard({ initialJobs }) {
  return <main>Your board</main>;
}
