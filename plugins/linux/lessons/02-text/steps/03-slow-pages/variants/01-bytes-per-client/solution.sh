head -2 access.log
awk '{ sum[$1] += $10 } END { for (ip in sum) print sum[ip], ip }' access.log | sort -rn > traffic.txt
cat traffic.txt
