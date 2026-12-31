INSERT INTO daily_units (day, product_id, units)
VALUES ('2026-03-02', 7, 3), ('2026-03-02', 8, 5)
ON CONFLICT (day, product_id) DO UPDATE SET units = daily_units.units + EXCLUDED.units;
