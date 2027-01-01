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
      const rejected = [];
      let count = 0;
      let total = null;

      call.on('data', (message) => {
        if (message.part === 'total') {
          total = message.total;
          return;
        }
        count += 1;
        const { sku, quantity } = message.item;
        if (sku && quantity > 0) rows.push({ sku, quantity });
        else rejected.push(count);
      });

      call.on('end', async () => {
        if (total !== count || rows.length === 0) {
          const details = total === count ? 'There is no valid row.' : 'The import is not complete.';
          return callback({ code: status.INVALID_ARGUMENT, details });
        }
        try {
          await store.saveAll(rows);
        } catch (error) {
          console.error(error);
          return callback({ code: status.INTERNAL, details: 'The items were not saved.' });
        }
        callback(null, { imported: rows.length, rejected });
      });
    },
  };
}
