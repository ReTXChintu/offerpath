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
import { status } from '@grpc/grpc-js';

class StatusError extends Error {
  constructor(code, details) {
    super(details);
    this.code = code;
    this.details = details;
  }
}

function toStatus(error) {
  if (error instanceof StatusError) return error;
  console.error(error);
  if (error?.name === 'ConnectionError') {
    return new StatusError(status.UNAVAILABLE, 'The order store is not reachable.');
  }
  return new StatusError(status.INTERNAL, 'Something went wrong.');
}

const unary = (fn) => async (call, callback) => {
  let reply;
  try {
    reply = await fn(call.request);
  } catch (error) {
    return callback(toStatus(error));
  }
  callback(null, reply);
};

export function createHandlers(store) {
  async function find(id) {
    if (!id) throw new StatusError(status.INVALID_ARGUMENT, 'id is required.');
    const order = await store.get(id);
    if (!order) throw new StatusError(status.NOT_FOUND, `There is no order ${id}.`);
    return order;
  }

  return {
    GetOrder: unary(({ id }) => find(id)),
    CancelOrder: unary(async ({ id }) => {
      const order = await find(id);
      if (order.status === 'DELIVERED') {
        throw new StatusError(status.FAILED_PRECONDITION, 'A delivered order can’t be cancelled.');
      }
      return store.cancel(id);
    }),
  };
}
