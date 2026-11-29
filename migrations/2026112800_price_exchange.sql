-- The exchange Yahoo lists a symbol on (its chart meta's fullExchangeName, e.g. NasdaqGS or NYSE),
-- fetched with the price, for /ticker's header. NULL until the next fetch after this migration, and
-- for symbols Yahoo names no exchange for.
ALTER TABLE prices ADD COLUMN exchange TEXT;
