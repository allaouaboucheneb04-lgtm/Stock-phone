-- Development project only until production deployment explicitly approved.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('stock-phone-v2-expire-reservations','*/15 * * * *','SELECT stock_v2.expire_reservations();');
COMMIT;
