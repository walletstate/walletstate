-- The dashboards of a wallet. Cards are always read and written with their dashboard, in order, so they are jsonb; the
-- account, folder and asset ids inside them are logical references, checked by nobody. idx is the position among the
-- wallet's dashboards, renumbered without gaps by the service under an advisory lock, so it is not unique.
CREATE TABLE dashboards (
    wallet_id BIGINT NOT NULL,
    id        BIGINT NOT NULL,
    name      TEXT   NOT NULL,
    idx       INT    NOT NULL CHECK (idx >= 0),
    version   INT    NOT NULL CHECK (version >= 1),
    cards     JSONB  NOT NULL,
    PRIMARY KEY (wallet_id, id)
);

CREATE INDEX dashboards_idx ON dashboards (wallet_id, idx);

ALTER TABLE dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE dashboards FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON dashboards
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
