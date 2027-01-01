// ==== file: payments.proto ====
syntax = "proto3";

package bank.v1;

service Payments {
  rpc GetPayment (PaymentRequest) returns (Payment);
  rpc Transfer (PaymentRequest) returns (Payment);
  rpc CancelPayment (PaymentRequest) returns (Payment);
}

message PaymentRequest {
  string id = 1;
}

message Payment {
  string id = 1;
}

// ==== file: config.js ====
const service = 'bank.v1.Payments';

export const serviceConfig = {
  methodConfig: [{ name: [{ service }], timeout: '10s' }],
};
