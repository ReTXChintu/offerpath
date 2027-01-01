// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc WatchOrder (WatchOrderRequest) returns (stream Order);
}

message WatchOrderRequest {
  string id = 1;
}

enum OrderStatus {
  UNKNOWN = 0;
  COOKING = 1;
  ON_THE_WAY = 2;
  DELIVERED = 3;
}

message Order {
  string id = 1;
  OrderStatus status = 2;
}

// ==== file: handlers.js ====
import { status } from '@grpc/grpc-js';

export function createHandlers({ store, updates }) {
  return {
    WatchOrder(call) {
      const { id } = call.request;
      call.write(store.get(id));
      updates.on(id, (order) => call.write(order));
    },
  };
}
