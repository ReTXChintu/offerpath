SELECT id, unit_price
FROM order_items
WHERE unit_price >= 5194.99
  AND (unit_price > 5194.99 OR id > 30000)
ORDER BY unit_price, id
LIMIT 50;
