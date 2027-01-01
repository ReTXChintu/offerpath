// ==== file: orders.proto ====
/* Another order, other numbers, other integer types. */
syntax = "proto3";
import "google/protobuf/timestamp.proto";
package shop.v1;

message Order {
  oneof where { string pickup_point = 21; string address = 20; }
  map<string, string> labels = 9;
  google.protobuf.Timestamp created_at = 8;
  uint64 total_cents = 5 [jstype = JS_STRING];
  repeated .shop.v1.OrderItem items = 3;
  optional OrderStatus status = 2;
  string id = 1;
}

message OrderItem {
  uint32 quantity = 2;
  string sku = 1;
}

enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 0;
  ORDER_STATUS_COOKING = 10;
  ORDER_STATUS_ON_THE_WAY = 20;
  ORDER_STATUS_DELIVERED = 30;
}
