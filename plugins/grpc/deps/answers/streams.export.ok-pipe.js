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
import { Readable } from 'node:stream';
import grpc from '@grpc/grpc-js';

export const createHandlers = (store) => ({
  ExportOrders(call) {
    const source = Readable.from(store.rows());
    source.on('error', (error) => {
      console.error(error);
      call.emit('error', { code: grpc.status.INTERNAL, details: 'The export broke off.' });
    });
    call.on('cancelled', () => source.destroy());
    source.pipe(call);
  },
});
