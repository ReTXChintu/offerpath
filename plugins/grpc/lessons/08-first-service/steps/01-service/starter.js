// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

message GetOrderRequest {
  string id = 1;
}

message CreateOrderRequest {
  string customer = 1;
  int64 total_cents = 2;
}

message Order {
  string id = 1;
  string customer = 2;
  int64 total_cents = 3;
}

// ==== file: server.js ====
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

const OPTIONS = { longs: String, enums: String, defaults: true, oneofs: true };

export async function startServer(store) {
  const { shop } = grpc.loadPackageDefinition(protoLoader.loadSync('orders.proto', OPTIONS));

  const server = new grpc.Server();
  // Serve shop.v1.Orders here, listen on a free port, and return it.
  return { server, port: 0 };
}
