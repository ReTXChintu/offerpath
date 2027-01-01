// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

message GetOrderRequest { string id = 1; }
message CreateOrderRequest { string customer = 1; int64 total_cents = 2; }
message Order { string id = 1; string customer = 2; int64 total_cents = 3; }

service Orders {
  rpc CreateOrder (CreateOrderRequest) returns (Order) {}
  rpc GetOrder (GetOrderRequest) returns (Order) {}
}

// ==== file: server.js ====
import { promisify } from 'node:util';
import { loadPackageDefinition, Server, ServerCredentials } from '@grpc/grpc-js';
import { load } from '@grpc/proto-loader';

export async function startServer(store) {
  const definition = await load('orders.proto', { longs: String, enums: String, defaults: true, oneofs: true });
  const { Orders } = loadPackageDefinition(definition).shop.v1;
  const server = new Server();
  server.addService(Orders.service, {
    getOrder: (call, done) => store.get(call.request.id).then((order) => done(null, order), done),
    createOrder: (call, done) => store.create(call.request).then((order) => done(null, order), done),
  });
  const bind = promisify(server.bindAsync.bind(server));
  return { server, port: await bind('127.0.0.1:0', ServerCredentials.createInsecure()) };
}
