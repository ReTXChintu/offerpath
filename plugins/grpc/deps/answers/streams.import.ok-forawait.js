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
    async ImportItems(call, callback) {
      const items = [];
      let total;
      try {
        for await (const message of call) {
          if (message.part === 'item') items.push(message.item);
          else total = message.total;
        }
      } catch {
        return;
      }
      const isGood = (item) => item.sku !== '' && item.quantity > 0;
      const good = items.filter(isGood);
      if (total !== items.length || !good.length) {
        return callback({ code: status.INVALID_ARGUMENT, details: 'incomplete or empty' });
      }
      const rejected = items.flatMap((item, i) => (isGood(item) ? [] : [i + 1]));
      store.saveAll(good).then(
        () => callback(null, { imported: good.length, rejected }),
        () => callback({ code: status.INTERNAL, details: 'The items were not saved.' }),
      );
    },
  };
}
