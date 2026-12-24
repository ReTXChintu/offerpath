SELECT id, name
FROM products
WHERE to_tsvector('english', description) @@ to_tsquery('english', 'wireless & waterproof')
ORDER BY id;
