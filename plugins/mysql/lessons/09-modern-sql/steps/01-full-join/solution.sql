SELECT o.reference, o.amount AS our_amount, b.amount AS bank_amount
FROM our_payments o
LEFT JOIN bank_payments b ON b.reference = o.reference
WHERE b.reference IS NULL OR b.amount <> o.amount

UNION ALL

SELECT b.reference, o.amount, b.amount
FROM bank_payments b
LEFT JOIN our_payments o ON o.reference = b.reference
WHERE o.reference IS NULL

ORDER BY reference;
