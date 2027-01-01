// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

message UpdateItem {
  string sku = 1;
  optional int32 quantity = 2;
  optional string note = 3;
}

// ==== file: update.js ====
export function applyUpdate(item, update) {
  return {
    ...item,
    quantity: update.quantity ?? item.quantity,
    note: update.note ?? item.note,
  };
}
