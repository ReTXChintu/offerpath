nc -zv -w 3 db-1 5432
nc -zv -w 3 db-1 6379
nc -zv -w 3 db-1 27017
nc -zv -w 3 cache-1 6379
cat > report.txt <<END
db-1 5432 open
db-1 6379 timeout
db-1 27017 refused
cache-1 6379 unknown-host
END
