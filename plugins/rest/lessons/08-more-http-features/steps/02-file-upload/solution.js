import express from 'express';
import multer from 'multer';

const app = express();

const ALLOWED_TYPES = ['image/png', 'image/jpeg'];

const upload = multer({
  storage: multer.memoryStorage(), // file is in req.file.buffer
  limits: { fileSize: 1 * 1024 * 1024 }, // 1 MB
  fileFilter(req, file, cb) {
    if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
    const err = new Error('Only PNG or JPEG images are allowed');
    err.status = 415;
    cb(err);
  },
});

app.post('/avatars', upload.single('avatar'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'File is required' });
  }
  // Real life: check magic bytes, then upload req.file.buffer to S3
  // with a generated name, and save only the key in the database.
  res.status(201).json({
    originalName: req.file.originalname,
    size: req.file.size,
    mimetype: req.file.mimetype,
  });
});

// Error middleware: must have 4 arguments and come after the routes.
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File is too large (max 1 MB)' });
  }
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal Server Error' });
});

export default app;
