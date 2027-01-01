// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

message UpdateItem {
  optional string note = 3;
  optional int32 quantity = 2;
  string sku = 1;
}

// ==== file: update.js ====
export const applyUpdate = (item, update) => {
  const next = { ...item };
  for (const field of ['quantity', 'note']) {
    if (field in update) next[field] = update[field];
  }
  return next;
};
