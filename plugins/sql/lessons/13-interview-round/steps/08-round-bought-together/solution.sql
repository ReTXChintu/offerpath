SELECT a.product_id AS product_a, b.product_id AS product_b, COUNT(*) AS times
FROM order_items a
JOIN order_items b ON b.order_id = a.order_id AND a.product_id < b.product_id
GROUP BY 1, 2
ORDER BY times DESC, product_a, product_b
LIMIT 5;
