SELECT id, unit_price
FROM order_items
WHERE (unit_price, id) > (5194.99, 30000)
ORDER BY unit_price, id
LIMIT 50;
