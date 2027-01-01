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

// An error in fn is a rejected promise, and the client waits for an answer.
const unary = (fn) => async (call, callback) => {
  callback(null, await fn(call.request));
};

export function createHandlers(store) {
  return {
    GetOrder: unary(({ id }) => store.get(id)),
    CancelOrder: unary(({ id }) => store.cancel(id)),
  };
}
