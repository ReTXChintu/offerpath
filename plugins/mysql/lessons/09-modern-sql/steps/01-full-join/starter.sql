SELECT o.reference, o.amount AS our_amount, b.amount AS bank_amount
FROM our_payments o
LEFT JOIN bank_payments b ON b.reference = o.reference
WHERE b.reference IS NULL OR b.amount <> o.amount
ORDER BY reference;
