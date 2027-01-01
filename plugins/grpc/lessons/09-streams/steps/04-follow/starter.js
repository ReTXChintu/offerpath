// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc FollowOrders (stream FollowRequest) returns (stream FollowReply);
}

message FollowRequest {
  oneof action {
    string follow = 1;
    string unfollow = 2;
  }
}

message FollowReply {
  oneof content {
    Order order = 1;
    Problem problem = 2;
  }
}

message Problem {
  string id = 1;
  string text = 2;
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
export function createHandlers({ store, updates }) {
  return {
    FollowOrders(call) {
      call.on('data', (message) => {
        const id = message.follow;
        const order = store.get(id);
        if (!order) return call.emit('error', new Error('There is no such order.'));
        call.write({ order });
        updates.on(id, (current) => call.write({ order: current }));
      });
      call.on('end', () => call.end());
    },
  };
}
