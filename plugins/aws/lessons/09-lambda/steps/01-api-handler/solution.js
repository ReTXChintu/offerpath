import { randomUUID } from 'node:crypto';

const json = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const handler = async (event, context) => {
  console.log(event.httpMethod, event.path, 'request', context.awsRequestId);
  try {
    if (event.httpMethod === 'GET' && event.pathParameters?.id) {
      const id = event.pathParameters.id;
      return json(200, { id, name: `User ${id}` });
    }

    if (event.httpMethod === 'POST') {
      let input;
      try {
        input = JSON.parse(event.body ?? '');
      } catch {
        return json(400, { message: 'The body must be valid JSON' });
      }
      if (!input?.name) return json(400, { message: 'name is required' });
      return json(201, { id: randomUUID(), name: input.name });
    }

    return json(405, { message: `Method ${event.httpMethod} not allowed` });
  } catch (err) {
    console.error(err);
    return json(500, { message: 'Internal error' });
  }
};
