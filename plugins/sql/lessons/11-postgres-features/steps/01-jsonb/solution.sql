SELECT metadata ->> 'channel' AS channel, COUNT(*) AS orders
FROM orders
WHERE metadata @> '{"coupon": "NEWYEAR"}'
GROUP BY 1;
