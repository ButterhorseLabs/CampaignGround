-- WAL lets reads proceed during writes and needs one fsync per commit
-- instead of two. The mode is stored in the database file, so this runs once.
PRAGMA journal_mode = WAL;
