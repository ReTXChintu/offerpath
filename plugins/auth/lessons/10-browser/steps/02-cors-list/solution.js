export function cors({ origins, methods, headers }) {
  const allowed = new Set(origins);

  return (req, res, next) => {
    res.vary('Origin');
    const { origin } = req.headers;
    if (!allowed.has(origin)) return next();

    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');

    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      res.set('Access-Control-Allow-Methods', methods.join(', '));
      res.set('Access-Control-Allow-Headers', headers.join(', '));
      return res.status(204).end();
    }
    next();
  };
}
