export function cors({ origins, methods, headers }) {
  return (req, res, next) => {
    res.set('Access-Control-Allow-Origin', req.headers.origin ?? '*');
    res.set('Access-Control-Allow-Credentials', 'true');
    next();
  };
}
