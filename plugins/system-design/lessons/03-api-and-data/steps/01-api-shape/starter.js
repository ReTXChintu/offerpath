export const api = {
  create: { method: 'GET', path: '/createComment', status: 200 },
  list: { method: 'GET', path: '/getComments', pagination: 'offset' },
  edit: { method: 'POST', path: '/comments/:commentId/edit' },
  remove: { method: 'POST', path: '/comments/:commentId/delete', status: 200 },
};
