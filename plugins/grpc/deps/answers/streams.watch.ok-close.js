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
import grpc from '@grpc/grpc-js';

export function createHandlers({ store, updates }) {
  function WatchOrder(call) {
    const { id } = call.request;
    const now = store.get(id);
    if (now === undefined) {
      const error = new Error('unknown order');
      error.code = grpc.status.NOT_FOUND;
      call.emit('error', error);
      return;
    }
    const onChange = (order) => {
      call.write(order);
      if (order.status === 'DELIVERED') {
        updates.off(id, onChange);
        call.end();
      }
    };
    call.write(now);
    if (now.status === 'DELIVERED') return call.end();
    updates.on(id, onChange);
    call.on('cancelled', () => updates.off(id, onChange));
  }
  return { WatchOrder };
}
