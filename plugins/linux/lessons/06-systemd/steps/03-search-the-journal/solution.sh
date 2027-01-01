date
journalctl -u payments -p err --since '2026-11-06 11:00' --until '2026-11-06 12:00' --no-pager -q > ~/payment-errors.txt
cat ~/payment-errors.txt
