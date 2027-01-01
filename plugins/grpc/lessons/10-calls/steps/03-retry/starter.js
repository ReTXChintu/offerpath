// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;
service Orders {
  rpc GetOrder (OrderRequest) returns (Order);
  rpc ListOrders (OrderRequest) returns (Order);
  rpc CreateOrder (OrderRequest) returns (Order);
  rpc CancelOrder (OrderRequest) returns (Order);
}

message OrderRequest {
  string id = 1;
}

message Order {
  string id = 1;
}

// ==== file: config.js ====
const service = 'shop.v1.Orders';

export const serviceConfig = {
  methodConfig: [
    {
      // For every method, CreateOrder too.
      name: [{ service }],
      retryPolicy: {
        maxAttempts: 5,
        initialBackoff: '1s',
        maxBackoff: '10s',
        backoffMultiplier: 2,
        retryableStatusCodes: ['UNAVAILABLE', 'INTERNAL'],
      },
    },
  ],
};
