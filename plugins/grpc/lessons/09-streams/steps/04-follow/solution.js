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
      const followed = new Map();
      let clientDone = false;

      const endIfDone = () => {
        if (clientDone && followed.size === 0) call.end();
      };

      function unfollow(id) {
        if (!followed.has(id)) return;
        updates.off(id, followed.get(id));
        followed.delete(id);
      }

      function follow(id) {
        if (followed.has(id)) return;
        const order = store.get(id);
        if (!order) return call.write({ problem: { id, text: 'There is no such order.' } });
        const send = (current) => {
          call.write({ order: current });
          if (current.status === 'DELIVERED') unfollow(id);
          endIfDone();
        };
        followed.set(id, send);
        updates.on(id, send);
        send(order);
      }

      call.on('data', (message) => {
        if (message.action === 'follow') follow(message.follow);
        if (message.action === 'unfollow') unfollow(message.unfollow);
      });
      call.on('end', () => {
        clientDone = true;
        endIfDone();
      });
      call.on('cancelled', () => [...followed.keys()].forEach(unfollow));
    },
  };
}
