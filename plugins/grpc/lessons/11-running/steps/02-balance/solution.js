// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc GetOrder (OrderRequest) returns (Order);
  rpc CreateOrder (OrderRequest) returns (Order);
}

message OrderRequest {
  string id = 1;
}

message Order {
  string id = 1;
}

// ==== file: client.js ====
import grpc from '@grpc/grpc-js';

const serviceConfig = {
  loadBalancingConfig: [{ round_robin: {} }],
  methodConfig: [
    {
      name: [{ service: 'shop.v1.Orders', method: 'GetOrder' }],
      retryPolicy: {
        maxAttempts: 3,
        initialBackoff: '0.1s',
        maxBackoff: '1s',
        backoffMultiplier: 2,
        retryableStatusCodes: ['UNAVAILABLE'],
      },
    },
  ],
};

export function createOrdersClient(Orders, addresses) {
  return new Orders(`ipv4:${addresses.join(',')}`, grpc.credentials.createInsecure(), {
    'grpc.keepalive_time_ms': 10_000,
    'grpc.keepalive_timeout_ms': 5_000,
    'grpc.service_config': JSON.stringify(serviceConfig),
  });
}
