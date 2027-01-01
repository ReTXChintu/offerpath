// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc ExportOrders (ExportRequest) returns (stream Order);
}

message ExportRequest {}

message Order {
  string id = 1;
  string customer = 2;
  string address = 3;
}

// ==== file: handlers.js ====
import { once } from 'node:events';
import { status } from '@grpc/grpc-js';

export function createHandlers(store) {
  return {
    async ExportOrders(call) {
      // It reads as fast as the database can, whoever is listening.
      for await (const order of store.rows()) call.write(order);
      call.end();
    },
  };
}
