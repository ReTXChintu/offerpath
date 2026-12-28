export const handler = async (event, context) => {
  console.log(event.httpMethod, event.path, 'request', context.awsRequestId);

  if (event.httpMethod === 'GET') {
    const id = event.pathParameters.id;
    // TODO: add the Content-Type header; the body must be a STRING
    return { statusCode: 200, body: { id, name: `User ${id}` } };
  }

  // TODO: POST → parse event.body (a string!) → 201, or 400 for bad JSON
  // TODO: any other method → 405
};
