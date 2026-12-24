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

const SORTABLE = ['name', 'salary', 'hiredAt'];

app.get('/employees', (req, res) => {
  let list = employees;
  // TODO: filter by req.query.department (exact match)
  // TODO: filter by req.query.minSalary (number! "abc" -> 400)
  // TODO: parse req.query.sort like "-salary,name"; only SORTABLE fields, else 400
  // TODO: sort a COPY, support several keys and "-" for descending
  // TODO: remove passwordHash from every item
  res.json({ data: list });
});

export default app;
