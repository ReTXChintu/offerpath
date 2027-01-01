// ==== file: coupons.proto ====
syntax = "proto3";

package shop.v1;

service Coupons {
  rpc GetCoupon (CouponRequest) returns (Coupon);
  rpc RedeemCoupon (CouponRequest) returns (Coupon);
}

message CouponRequest {
  string code = 1;
}

message Coupon {
  string code = 1;
  int32 uses = 2;
  int32 limit = 3;
  bool expired = 4;
}

// ==== file: handlers.js ====
import { status } from '@grpc/grpc-js';

const unary = (fn) => async (call, callback) => {
  callback(null, await fn(call.request));
};

export function createHandlers(store) {
  return {
    GetCoupon: unary(({ code }) => store.find(code)),
    RedeemCoupon: unary(({ code }) => store.redeem(code)),
  };
}
