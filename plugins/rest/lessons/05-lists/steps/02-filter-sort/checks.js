import { status, equal, json, ok } from './assert.js';

const ids = (res) => (Array.isArray(res.body?.data) ? res.body.data.map((e) => e.id) : res.body?.data);

export default {
  demo: [
    { method: 'GET', path: '/employees?department=eng&sort=-salary,name' },
    { method: 'GET', path: '/employees?minSalary=60000&sort=hiredAt' },
    { method: 'GET', path: '/employees?sort=passwordHash' },
  ],
  checks: [
    {
      name: 'Filter by department',
      async run({ api }) {
        const res = await api.get('/employees?department=eng');
        status(res, 200);
        ok(Array.isArray(json(res).data), 'Return { data: [...] }.');
        equal(ids(res).sort(), [1, 3, 5], 'ids for department=eng');
      },
    },
    {
      name: 'Filter by minSalary (and 400 for a non-number)',
      async run({ api }) {
        const res = await api.get('/employees?minSalary=70000');
        status(res, 200);
        equal(ids(res).sort(), [1, 3, 5, 6], 'ids with salary >= 70000 (remember: query values are strings)');
        const bad = await api.get('/employees?minSalary=abc');
        status(bad, 400, '"abc" is not a number.');
      },
    },
    {
      name: 'Sort by several keys: sort=-salary,name',
      async run({ api }) {
        const res = await api.get('/employees?department=eng&sort=-salary,name');
        status(res, 200);
        equal(ids(res), [3, 1, 5], 'order (Meera 120000, then Asha and Lena both 90000 sorted by name)');
        const asc = await api.get('/employees?sort=hiredAt');
        equal(ids(asc), [6, 3, 2, 1, 4, 5], 'order for sort=hiredAt (oldest first)');
      },
    },
    {
      name: 'Unknown sort field gives 400 (whitelist)',
      async run({ api }) {
        const res = await api.get('/employees?sort=passwordHash');
        status(res, 400, 'Only name, salary and hiredAt may be used for sorting.');
        equal(json(res).error, 'Cannot sort by "passwordHash"', 'error');
        const mixed = await api.get('/employees?sort=name,-ssn');
        status(mixed, 400, 'Check EVERY field in the sort list, not only the first.');
      },
    },
    {
      name: 'No passwordHash in the response, and the original order is kept',
      async run({ api }) {
        const sorted = await api.get('/employees?sort=-salary');
        status(sorted, 200);
        ok(sorted.body.data.every((e) => !('passwordHash' in e)), 'Items still contain "passwordHash". Remove it before sending.');
        const plain = await api.get('/employees');
        equal(ids(plain), [1, 2, 3, 4, 5, 6], 'order with no sort (did you sort the original array instead of a copy?)');
      },
    },
  ],
};
