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

class StatusError extends Error {
  constructor(code, details) {
    super(details);
    this.code = code;
    this.details = details;
  }
}

const unary = (fn) => async (call, callback) => {
  try {
    const reply = await fn(call.request);
    callback(null, reply);
  } catch (error) {
    if (error instanceof StatusError) return callback(error);
    console.error(error);
    callback({ code: status.INTERNAL, details: 'Something went wrong.' });
  }
};

export function createHandlers(store) {
  async function find(code) {
    if (!code) throw new StatusError(status.INVALID_ARGUMENT, 'code is required.');
    const coupon = await store.find(code);
    if (!coupon) throw new StatusError(status.NOT_FOUND, 'There is no such coupon.');
    return coupon;
  }

  return {
    GetCoupon: unary(({ code }) => find(code)),
    RedeemCoupon: unary(async ({ code }) => {
      const coupon = await find(code);
      if (coupon.expired) throw new StatusError(status.FAILED_PRECONDITION, 'The coupon has expired.');
      if (coupon.uses >= coupon.limit) {
        throw new StatusError(status.RESOURCE_EXHAUSTED, 'The coupon is used up.');
      }
      return store.redeem(code);
    }),
  };
}
