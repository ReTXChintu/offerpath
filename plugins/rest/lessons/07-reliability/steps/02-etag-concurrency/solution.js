import express from 'express';

const app = express();
app.use(express.json());
app.set('etag', false); // we make our own ETags from the version

const documents = [{ id: 1, title: 'Team handbook', content: 'Welcome!', version: 1 }];
const findDoc = (id) => documents.find((d) => d.id === Number(id));
const etagOf = (doc) => `"${doc.version}"`; // ETags are quoted strings

app.get('/documents/:id', (req, res) => {
  const doc = findDoc(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  res.set('ETag', etagOf(doc)).json(doc);
});

app.put('/documents/:id', (req, res) => {
  const doc = findDoc(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });

  const ifMatch = req.get('If-Match');
  if (!ifMatch) {
    return res.status(428).json({ error: 'If-Match header is required' });
  }
  if (ifMatch !== etagOf(doc)) {
    // Someone saved a newer version since this client read it.
    return res.status(412).json({ error: 'Document was changed by someone else' });
  }

  doc.title = req.body.title;
  doc.content = req.body.content;
  doc.version += 1;
  res.set('ETag', etagOf(doc)).json(doc);
});

export default app;
