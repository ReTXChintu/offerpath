// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc GetOrder (OrderRequest) returns (Order);
  rpc CancelOrder (OrderRequest) returns (Order);
}

message OrderRequest {
  string id = 1;
}

message Order {
  string id = 1;
  string status = 2;
}

// ==== file: handlers.js ====
import grpc from '@grpc/grpc-js';

const OURS = Symbol('made for the caller');
const fail = (code, details) => {
  throw { [OURS]: true, code, details };
};

function unary(fn) {
  return (call, callback) => {
    fn(call.request)
      .then((reply) => callback(null, reply))
      .catch((error) => {
        if (error[OURS]) return callback(error);
        console.error(error.stack);
        const isDown = error.name === 'ConnectionError';
        callback({
          code: isDown ? grpc.status.UNAVAILABLE : grpc.status.INTERNAL,
          details: isDown ? 'The order store is not reachable.' : 'Something went wrong.',
        });
      });
  };
}

export const createHandlers = (store) => ({
  GetOrder: unary(async ({ id }) => {
    if (id === '') fail(grpc.status.INVALID_ARGUMENT, 'Which order?');
    return (await store.get(id)) ?? fail(grpc.status.NOT_FOUND, 'No such order');
  }),
  CancelOrder: unary(async ({ id }) => {
    if (id === '') fail(grpc.status.INVALID_ARGUMENT, 'Which order?');
    const order = (await store.get(id)) ?? fail(grpc.status.NOT_FOUND, 'No such order');
    if (order.status === 'DELIVERED') fail(grpc.status.FAILED_PRECONDITION, 'Too late');
    return store.cancel(id);
  }),
});
