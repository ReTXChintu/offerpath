ALTER TABLE audit_log ENGINE = InnoDB;

START TRANSACTION;
INSERT INTO audit_log (actor, action) VALUES ('meera', 'deleted an order');
ROLLBACK;

SELECT COUNT(*) AS log_rows FROM audit_log;
