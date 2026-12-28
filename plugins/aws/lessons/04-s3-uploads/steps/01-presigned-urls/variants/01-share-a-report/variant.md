The private bucket `op-s3-uploads-exports` holds `exports/2026-12.csv`. A customer needs a download link that works for **2 minutes**.

1. Make a pre-signed **GET** URL for `exports/2026-12.csv`, valid 120 seconds.
2. Download it with `fetch`, like the customer's browser would.
3. **Return** `{ url, status, rows }`: the URL, the response status, and the number of data rows (lines minus the header, no empty lines).
