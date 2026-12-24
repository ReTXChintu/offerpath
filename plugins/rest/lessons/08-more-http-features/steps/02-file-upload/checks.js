import { status, equal, json } from './assert.js';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

export default {
  demo: [
    { method: 'POST', path: '/avatars', attach: { field: 'avatar', content: 'pretend image bytes', filename: 'me.png', contentType: 'image/png' } },
    { method: 'POST', path: '/avatars', attach: { field: 'avatar', content: 'hello', filename: 'notes.txt', contentType: 'text/plain' } },
    { method: 'POST', path: '/avatars', headers: { 'Content-Type': 'application/json' }, body: '{}' },
  ],
  checks: [
    {
      name: 'A small PNG upload returns 201 with its details',
      async run({ api }) {
        const res = await api.post('/avatars').attach('avatar', png, { filename: 'me.png', contentType: 'image/png' });
        status(res, 201);
        equal(json(res), { originalName: 'me.png', size: png.length, mimetype: 'image/png' }, 'Response body');
      },
    },
    {
      name: 'No file returns 400',
      async run({ api }) {
        const res = await api.post('/avatars').field('name', 'no file here');
        status(res, 400, 'req.file is undefined when no file was sent.');
        equal(json(res).error, 'File is required', 'The "error" field');
      },
    },
    {
      name: 'A text file returns 415',
      async run({ api }) {
        const res = await api.post('/avatars').attach('avatar', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' });
        status(res, 415, 'Reject the type in multer\'s fileFilter and map err.status in your error middleware.');
        equal(json(res).error, 'Only PNG or JPEG images are allowed', 'The "error" field');
      },
    },
    {
      name: 'A file over 1 MB returns 413',
      timeout: 3000,
      async run({ api }) {
        const big = Buffer.alloc(1024 * 1024 + 10, 1);
        const res = await api.post('/avatars').attach('avatar', big, { filename: 'big.png', contentType: 'image/png' });
        status(res, 413, 'Set limits: { fileSize: 1024 * 1024 } and handle the MulterError LIMIT_FILE_SIZE.');
        equal(json(res).error, 'File is too large (max 1 MB)', 'The "error" field');
      },
    },
  ],
};
