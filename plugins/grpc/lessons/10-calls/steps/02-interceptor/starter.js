// ==== file: shop.proto ====
syntax = "proto3";

package shop.v1;

service Orders {
  rpc Ping (Empty) returns (Reply);
  rpc GetOrder (Empty) returns (Reply);
  rpc WatchOrders (Empty) returns (stream Reply);
}

message Empty {}

message Reply {
  string text = 1;
}

// ==== file: client.js ====
import grpc from '@grpc/grpc-js';

export function attachToken(getToken) {
  const token = getToken();
  return (options, nextCall) =>
    new grpc.InterceptingCall(nextCall(options), {
      start(metadata, listener, next) {
        // Add the token to the metadata here.
        next(metadata, listener);
      },
    });
}

// ==== file: server.js ====
import { ServerInterceptingCall, status } from '@grpc/grpc-js';

export function requireUser(verify, open) {
  return (method, call) =>
    new ServerInterceptingCall(call, {
      start(next) {
        next({
          onReceiveMetadata(metadata, pass) {
            // Everybody gets in.
            pass(metadata);
          },
        });
      },
    });
}
