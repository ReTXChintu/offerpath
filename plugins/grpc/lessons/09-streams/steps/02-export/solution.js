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
      const gone = new AbortController();
      call.on('cancelled', () => gone.abort());
      try {
        for await (const order of store.rows()) {
          if (gone.signal.aborted) return;
          if (!call.write(order)) await once(call, 'drain', { signal: gone.signal });
        }
        call.end();
      } catch (error) {
        if (gone.signal.aborted) return;
        console.error(error);
        call.emit('error', { code: status.INTERNAL, details: 'The export broke off.' });
      }
    },
  };
}
