// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc GetOrder (GetOrderRequest) returns (Order);
  rpc CreateOrder (CreateOrderRequest) returns (Order);
}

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

export function startServer(store) {
  const { shop } = grpc.loadPackageDefinition(protoLoader.loadSync('orders.proto', OPTIONS));

  const server = new grpc.Server();
  server.addService(shop.v1.Orders.service, {
    async GetOrder(call, callback) {
      callback(null, await store.get(call.request.id));
    },
    async CreateOrder(call, callback) {
      const { customer, totalCents } = call.request;
      callback(null, await store.create({ customer, totalCents }));
    },
  });

  return new Promise((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (error, port) => {
      if (error) reject(error);
      else resolve({ server, port });
    });
  });
}
