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

export const attachToken = (getToken) => (options, nextCall) => {
  const requester = new grpc.RequesterBuilder()
    .withStart((metadata, listener, next) => {
      metadata.set('Authorization', 'Bearer ' + getToken());
      next(metadata, listener);
    })
    .build();
  return new grpc.InterceptingCall(nextCall(options), requester);
};

// ==== file: server.js ====
import { ResponderBuilder, ServerInterceptingCall, ServerListenerBuilder, status } from '@grpc/grpc-js';

export const requireUser = (verify, open) => (method, call) => {
  const listener = new ServerListenerBuilder()
    .withOnReceiveMetadata((metadata, next) => {
      const token = /^Bearer (.+)$/.exec(metadata.get('authorization')[0] ?? '')?.[1];
      metadata.remove('x-user');
      metadata.remove('authorization');
      if (!open.includes(method.path)) {
        const user = token ? verify(token) : null;
        if (user === null) {
          call.sendStatus({ code: status.UNAUTHENTICATED, details: 'no' });
          return;
        }
        metadata.add('x-user', user.id);
      }
      next(metadata);
    })
    .build();
  const responder = new ResponderBuilder().withStart((next) => next(listener)).build();
  return new ServerInterceptingCall(call, responder);
};
