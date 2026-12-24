import express from 'express';

const app = express();
app.use(express.json());
app.set('etag', false); // we make our own ETags from the version

const documents = [{ id: 1, title: 'Team handbook', content: 'Welcome!', version: 1 }];
const findDoc = (id) => documents.find((d) => d.id === Number(id));

app.get('/documents/:id', (req, res) => {
  const doc = findDoc(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  // TODO: set the ETag header: "<version>" (with double quotes)
  res.json(doc);
});

app.put('/documents/:id', (req, res) => {
  const doc = findDoc(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  // TODO: no If-Match -> 428
  // TODO: If-Match does not match the current ETag -> 412
  doc.title = req.body.title;
  doc.content = req.body.content;
  // TODO: version + 1 and send the new ETag
  res.json(doc);
});

export default app;
