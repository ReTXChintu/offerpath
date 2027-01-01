This time the other way round. Write `decode(bytes)` for this message:

```proto
message Customer {
  uint32 id = 1;
  string name = 2;
  bool vip = 3;
  string note = 16;
}
```

- `bytes` is a `Uint8Array`. Return `{ id, name, vip, note }`. What isn't in the bytes has its default: 0, `''`, `false`, `''`.
- The fields may come in any order.
- A field with a number you don't know is **skipped**, whatever its wire type is (0, 1, 2 or 5). So an old reader survives a newer message.
- The bytes end in the middle of a field: throw an `Error`.

Don't use protobufjs here.
