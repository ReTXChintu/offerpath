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
const retryPolicy = {
  maxAttempts: 4,
  initialBackoff: '0.100s',
  maxBackoff: '1.0s',
  backoffMultiplier: 2.0,
  retryableStatusCodes: [14],
};

export const serviceConfig = {
  loadBalancingConfig: [],
  methodConfig: [
    { name: [{ service, method: 'GetOrder' }], timeout: { seconds: 2, nanos: 0 }, retryPolicy },
    { name: [{ service, method: 'ListOrders' }], timeout: '2.0s', retryPolicy },
    { name: [{}], timeout: '5s' },
  ],
};
