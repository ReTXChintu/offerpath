// ==== file: orders.proto ====
syntax = "proto3";

package shop.v1;

enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 0;
  ORDER_STATUS_COOKING = 1;
  ORDER_STATUS_ON_THE_WAY = 2;
  ORDER_STATUS_DELIVERED = 3;
  ORDER_STATUS_CANCELLED = 10;
}

message Order {
  string id = 1;
  string customer_name = 2;
  reserved "phone", "telephone";
  reserved 3 to 3, 100 to max;
  // Use price_cents.
  double price = 4 [deprecated = true];
  OrderStatus status = 5;
  uint64 price_cents = 11;
  string courier_note = 12;
}
