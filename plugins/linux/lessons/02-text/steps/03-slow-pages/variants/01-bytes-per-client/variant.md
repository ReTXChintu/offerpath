The traffic bill is high. For every client in `~/access.log` (field 1), add up the **bytes** that were sent to it (field 10). Write `~/traffic.txt`: one line per client, the sum, then the address, **most bytes first**. For example:

```
812443 203.0.113.7
94120 192.0.2.44
```
