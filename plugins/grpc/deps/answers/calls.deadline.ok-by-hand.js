// ==== file: shop.proto ====
syntax = "proto3";

package shop.v1;

service Shop {
  rpc GetPage (PageRequest) returns (Page);
}

service Orders {
  rpc GetOrder (PageRequest) returns (Order);
}

service Stock {
  rpc GetStock (PageRequest) returns (StockLevel);
}

message PageRequest {
  string id = 1;
}

message Order {
  string status = 1;
}

message StockLevel {
  int32 in_stock = 1;
}

message Page {
  string status = 1;
  int32 in_stock = 2;
  bool stock_known = 3;
}

// ==== file: gateway.js ====
import grpc from '@grpc/grpc-js';

export function call(client, method, request, { timeoutMs, parent }) {
  return new Promise((resolve, reject) => {
    const own = Date.now() + timeoutMs;
    const theirs = parent ? Number(parent.getDeadline()) : Infinity;
    const running = client[method](
      request,
      new grpc.Metadata(),
      { deadline: Math.min(own, theirs) },
      (error, reply) => (error ? reject(error) : resolve(reply)),
    );
    parent?.on('cancelled', () => running.cancel());
  });
}

export const createHandlers = ({ orders, stock }) => ({
  async GetPage(parent, callback) {
    const [order, level] = await Promise.allSettled([
      call(orders, 'GetOrder', parent.request, { timeoutMs: 2000, parent }),
      call(stock, 'GetStock', parent.request, { timeoutMs: 300, parent }),
    ]);
    if (order.status === 'rejected') return callback(order.reason);
    const stockKnown = level.status === 'fulfilled';
    callback(null, { status: order.value.status, inStock: stockKnown ? level.value.inStock : 0, stockKnown });
  },
});
