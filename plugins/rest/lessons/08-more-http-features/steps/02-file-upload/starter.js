import express from 'express';
import multer from 'multer';

const app = express();

// TODO: add limits (max 1 MB) and a fileFilter (only image/png and image/jpeg)
const upload = multer({
  storage: multer.memoryStorage(),
});

app.post('/avatars', upload.single('avatar'), (req, res) => {
  // TODO: if there is no file -> 400 { error: 'File is required' }
  // TODO: answer 201 with { originalName, size, mimetype }
  res.json({ ok: true });
});

// TODO: error middleware (4 arguments):
//   MulterError LIMIT_FILE_SIZE -> 413 { error: 'File is too large (max 1 MB)' }
//   errors with err.status (like 415 from fileFilter) -> that status + { error: err.message }

export default app;
