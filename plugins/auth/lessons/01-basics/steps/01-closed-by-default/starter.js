import express from 'express';

export function createApp({ routes, findUser }) {
  const app = express();

  const requireUser = async (req, res, next) => {
    const token = req.headers.authorization?.replace('Bearer ', '');
    req.user = await findUser(token);
    if (!req.user) return res.status(403).json({ error: 'not allowed' });
    next();
  };

  for (const route of routes) {
    if (route.protected) app[route.method](route.path, requireUser, route.handler);
    else app[route.method](route.path, route.handler);
  }
  return app;
}
