// ==== file: tracking.proto ====
syntax = "proto3";

package shop.v1;

service Tracking {
  rpc Report (ReportRequest) returns (ReportReply);
  rpc Track (TrackRequest) returns (stream Update);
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

message Update {
  string order_id = 1;
  int32 version = 2;
  Status status = 3;
  double lat = 4;
  double lng = 5;
}

// ==== file: service.js ====
import { EventEmitter } from 'node:events';
import grpc from '@grpc/grpc-js';

const { INVALID_ARGUMENT, NOT_FOUND, FAILED_PRECONDITION } = grpc.status;

export function createTracking() {
  const history = {};
  const versions = {};
  const live = new EventEmitter().setMaxListeners(0);
  let count = 0;

  return {
    watching: () => count,
    handlers: {
      Report({ request: r }, reply) {
        if (r.orderId === '' || Math.abs(r.lat) > 90) return reply({ code: INVALID_ARGUMENT, details: 'bad report' });
        const key = JSON.stringify([r.orderId, r.reportId]);
        if (versions[key]) return reply(null, { version: versions[key] });
        const list = (history[r.orderId] ??= []);
        if (list.some((u) => u.status === 'DELIVERED')) return reply({ code: FAILED_PRECONDITION, details: 'over' });
        const { reportId, ...rest } = r;
        const version = list.push({ ...rest, version: list.length + 1 });
        versions[key] = version;
        reply(null, { version });
        live.emit(r.orderId, list.at(-1));
      },
      Track(call) {
        const { orderId, after } = call.request;
        const list = history[orderId];
        if (!list) return void call.emit('error', { code: NOT_FOUND, details: 'unknown' });
        const isOver = () => list.at(-1).status === 'DELIVERED';
        const send = (update) => {
          call.write(update);
          if (isOver()) call.end();
        };
        list.filter((u) => u.version > after).forEach((u) => call.write(u));
        if (isOver()) return call.end();
        count++;
        live.on(orderId, send);
        call.on('cancelled', () => {
          count--;
          live.off(orderId, send);
        });
      },
    },
  };
}
