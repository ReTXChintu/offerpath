// ==== file: tracking.proto ====
syntax = "proto3";

package shop.v1;

service Tracking {
  rpc Report (ReportRequest) returns (ReportReply);
}

enum Status {
  STATUS_UNSPECIFIED = 0;
  COOKING = 1;
  ON_THE_WAY = 2;
  DELIVERED = 3;
}

message ReportRequest {
  string report_id = 1;
  string order_id = 2;
  Status status = 3;
  double lat = 4;
  double lng = 5;
}

message ReportReply {
  int32 version = 1;
}

message TrackRequest {
  string order_id = 1;
  int32 after = 2;
}

// ==== file: service.js ====
import { status as code } from '@grpc/grpc-js';

export function createTracking() {
  const orders = new Map();

  function Report(call, callback) {
    const { reportId, orderId, status, lat, lng } = call.request;
    const order = orders.get(orderId) ?? { updates: [] };
    orders.set(orderId, order);
    order.updates.push({ orderId, version: order.updates.length + 1, status, lat, lng });
    callback(null, { version: order.updates.length });
  }

  return { handlers: { Report }, watching: () => 0 };
}
