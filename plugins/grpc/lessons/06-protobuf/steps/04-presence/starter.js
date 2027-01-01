// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

message UpdateItem {
  string sku = 1;
  int32 quantity = 2;
  string note = 3;
}

// ==== file: update.js ====
export function applyUpdate(item, update) {
  return { ...item, quantity: update.quantity, note: update.note || item.note };
}
