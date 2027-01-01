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
  return (options, nextCall) =>
    new grpc.InterceptingCall(nextCall(options), {
      start(metadata, listener, next) {
        metadata.set('authorization', `Bearer ${getToken()}`);
        next(metadata, listener);
      },
    });
}

// ==== file: server.js ====
import { ServerInterceptingCall, status } from '@grpc/grpc-js';

const userOf = (metadata, verify) => {
  const [header = ''] = metadata.get('authorization');
  return header.startsWith('Bearer ') ? verify(header.slice(7)) : null;
};

export function requireUser(verify, open) {
  return (method, call) =>
    new ServerInterceptingCall(call, {
      start(next) {
        next({
          onReceiveMetadata(metadata, pass) {
            metadata.remove('x-user');
            if (open.includes(method.path)) return pass(metadata);
            const user = userOf(metadata, verify);
            if (!user) return call.sendStatus({ code: status.UNAUTHENTICATED, details: 'Sign in first.' });
            metadata.set('x-user', user.id);
            pass(metadata);
          },
        });
      },
    });
}
