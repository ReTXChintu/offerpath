head -3 access.log
cut -d' ' -f1 access.log | uniq -c | head -3
