Both clients in `vendors.py` are **blocking** this time: `fetch_price(city)` and `fetch_weather(city)`.

Fix `GET /trip/{city}`: the event loop stays free, **and** the two calls wait at the same time. The answer stays the same. If `fetch_weather` fails with a `VendorError`, `weather` is `null` and the rest of the answer is still there.
