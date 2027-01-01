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
  function FollowOrders(call) {
    const stops = {};
    let over = false;
    const check = () => over && !Object.keys(stops).length && call.end();
    const stop = (id) => {
      stops[id]?.();
      delete stops[id];
    };
    call.on('data', ({ follow, unfollow }) => {
      if (unfollow !== undefined) return stop(unfollow);
      if (stops[follow]) return;
      const order = store.get(follow);
      if (!order) return void call.write({ problem: { id: follow, text: '?' } });
      call.write({ order });
      if (order.status === 'DELIVERED') return;
      const tell = (current) => {
        call.write({ order: current });
        if (current.status === 'DELIVERED') {
          stop(follow);
          check();
        }
      };
      updates.on(follow, tell);
      stops[follow] = () => updates.off(follow, tell);
    });
    call.on('end', () => {
      over = true;
      check();
    });
    call.on('cancelled', () => Object.keys(stops).forEach(stop));
  }
  return { FollowOrders };
}
