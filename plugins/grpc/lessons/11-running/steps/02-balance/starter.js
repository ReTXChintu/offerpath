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

export function createOrdersClient(Orders, addresses) {
  // One connection, to the first address that works.
  return new Orders(`ipv4:${addresses.join(',')}`, grpc.credentials.createInsecure());
}
