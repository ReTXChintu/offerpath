import express from 'express';

const app = express();

const employees = [
  { id: 1, name: 'Asha', department: 'eng', salary: 90000, hiredAt: '2021-03-01', passwordHash: '$2b$10$a1' },
  { id: 2, name: 'Ravi', department: 'sales', salary: 50000, hiredAt: '2020-01-15', passwordHash: '$2b$10$b2' },
  { id: 3, name: 'Meera', department: 'eng', salary: 120000, hiredAt: '2019-07-10', passwordHash: '$2b$10$c3' },
  { id: 4, name: 'John', department: 'hr', salary: 45000, hiredAt: '2022-02-01', passwordHash: '$2b$10$d4' },
  { id: 5, name: 'Lena', department: 'eng', salary: 90000, hiredAt: '2023-05-20', passwordHash: '$2b$10$e5' },
  { id: 6, name: 'Omar', department: 'sales', salary: 70000, hiredAt: '2018-11-30', passwordHash: '$2b$10$f6' },
];

const SORTABLE = ['name', 'salary', 'hiredAt']; // the whitelist

function parseSort(sort) {
  return sort.split(',').map((part) =>
    part.startsWith('-') ? { field: part.slice(1), dir: -1 } : { field: part, dir: 1 },
  );
}

app.get('/employees', (req, res) => {
  const { department, minSalary, sort } = req.query;
  let list = [...employees]; // work on a copy

  if (department !== undefined) {
    list = list.filter((e) => e.department === department);
  }

  if (minSalary !== undefined) {
    const min = Number(minSalary);
    if (Number.isNaN(min)) return res.status(400).json({ error: 'minSalary must be a number' });
    list = list.filter((e) => e.salary >= min);
  }

  if (sort !== undefined) {
    const keys = parseSort(String(sort));
    const bad = keys.find((k) => !SORTABLE.includes(k.field));
    if (bad) return res.status(400).json({ error: `Cannot sort by "${bad.field}"` });
    list.sort((a, b) => {
      for (const { field, dir } of keys) {
        if (a[field] < b[field]) return -1 * dir;
        if (a[field] > b[field]) return 1 * dir;
      }
      return 0;
    });
  }

  // never send the secret field
  res.json({ data: list.map(({ passwordHash, ...rest }) => rest) });
});

export default app;
