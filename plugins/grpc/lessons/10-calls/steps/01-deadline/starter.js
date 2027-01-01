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
export function call(client, method, request, { timeoutMs, parent }) {
  return new Promise((resolve) => {
    // No deadline: this waits for ever if the other side does.
    client[method](request, (error, reply) => resolve(reply));
  });
}

export function createHandlers({ orders, stock }) {
  return {
    async GetPage(parent, callback) {
      const { id } = parent.request;
      const order = await call(orders, 'GetOrder', { id }, {});
      const level = await call(stock, 'GetStock', { id }, {});
      callback(null, { status: order.status, inStock: level.inStock, stockKnown: true });
    },
  };
}
