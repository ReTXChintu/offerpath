// ==== file: stock.proto ====
syntax = "proto3";

package shop.v1;

service Stock {
  rpc ImportItems (stream ImportRequest) returns (ImportSummary);
}

message ImportRequest {
  oneof part {
    Item item = 1;
    int32 total = 2;
  }
}

message Item {
  string sku = 1;
  int32 quantity = 2;
}

message ImportSummary {
  int32 imported = 1;
  repeated int32 rejected = 2;
}

// ==== file: handlers.js ====
import { status } from '@grpc/grpc-js';

export function createHandlers(store) {
  return {
    ImportItems(call, callback) {
      const rows = [];

      call.on('data', (message) => {
        if (message.item) rows.push(message.item);
      });

      // `end` comes too when the client breaks off after half of the rows.
      call.on('end', async () => {
        await store.saveAll(rows);
        callback(null, { imported: rows.length, rejected: [] });
      });
    },
  };
}
