INSERT INTO daily_units (day, product_id, units)
VALUES ('2026-03-02', 7, 3), ('2026-03-02', 8, 5) AS new
ON DUPLICATE KEY UPDATE units = daily_units.units + new.units;
