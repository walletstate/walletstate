-- The icon library, content-addressed: `id` is the SHA-256 of `content`. Global rows (wallet_id is
-- null) are readable by every transaction and written only by a transaction without a wallet; wallet
-- rows belong to their wallet. `wallet_id` is a logical reference to wallets: modules share no foreign
-- keys. Icons are never deleted and their pictures never change.
CREATE TABLE icons (
    wallet_id    BIGINT,
    id           TEXT        NOT NULL CHECK (id ~ '^[0-9a-f]{64}$'),
    content_type TEXT        NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/svg+xml')),
    content      BYTEA       NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 102400),
    purposes     TEXT[]      NOT NULL DEFAULT '{}' CHECK (purposes <@ ARRAY['Accounts', 'Categories', 'Assets', 'Subjects']),
    keywords     TEXT[]      NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX icons_key ON icons (wallet_id, id) NULLS NOT DISTINCT;
CREATE INDEX icons_by_id ON icons (id);
CREATE INDEX icons_by_created ON icons (wallet_id, created_at, id);

ALTER TABLE icons ENABLE ROW LEVEL SECURITY;
ALTER TABLE icons FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON icons
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON icons FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON icons
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);
