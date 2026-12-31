`OrdersService` writes through the interface `AuditLog`, under the token `AUDIT_LOG`. `AuditController` reads the class `MemoryAuditLog` directly. The app doesn't start, because nothing provides `AUDIT_LOG`.

Provide the token so that both use the **same instance**: `GET /audit` must show what `POST /orders` wrote. (One of the recipes would start the app, but with a second log.)
