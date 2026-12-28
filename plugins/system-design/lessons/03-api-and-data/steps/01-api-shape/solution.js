export const api = {
  create: { method: 'POST', path: '/posts/:postId/comments', status: 201 },
  list: { method: 'GET', path: '/posts/:postId/comments', pagination: 'cursor' },
  edit: { method: 'PATCH', path: '/comments/:commentId' },
  remove: { method: 'DELETE', path: '/comments/:commentId', status: 204 },
};
