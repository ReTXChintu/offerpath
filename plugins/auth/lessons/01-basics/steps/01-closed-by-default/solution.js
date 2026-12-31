import express from 'express';

export function createApp({ routes, findUser }) {
  const app = express();

  const allow = (route) => async (req, res, next) => {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const user = token ? await findUser(token) : null;
    if (!user) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'not signed in' });
    if (route.role && user.role !== route.role) return res.status(403).json({ error: 'not allowed' });
    req.user = user;
    next();
  };

  for (const route of routes) {
    if (route.public === true) app[route.method](route.path, route.handler);
    else app[route.method](route.path, allow(route), route.handler);
  }
  return app;
}
