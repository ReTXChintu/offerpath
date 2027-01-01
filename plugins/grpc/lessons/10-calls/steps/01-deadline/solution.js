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
  const deadline = new Date(Date.now() + timeoutMs);
  return new Promise((resolve, reject) => {
    client[method](request, { deadline, parent }, (error, reply) => {
      if (error) reject(error);
      else resolve(reply);
    });
  });
}

export function createHandlers({ orders, stock }) {
  return {
    async GetPage(parent, callback) {
      const { id } = parent.request;
      const level = call(stock, 'GetStock', { id }, { timeoutMs: 300, parent }).catch((error) => {
        console.warn('No stock level:', error.message);
        return null;
      });
      try {
        const order = await call(orders, 'GetOrder', { id }, { timeoutMs: 2000, parent });
        const known = await level;
        callback(null, {
          status: order.status,
          inStock: known?.inStock ?? 0,
          stockKnown: known !== null,
        });
      } catch ({ code, details }) {
        callback({ code, details });
      }
    },
  };
}
