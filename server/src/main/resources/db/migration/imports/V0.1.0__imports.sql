-- Lookups and mappers of a wallet. Entries, extract and bindings are read and written whole and in order, so they are
-- jsonb; the account and asset ids inside them (and default_id) are logical references to the wallets module, validated
-- by the service, with no foreign key. import_mapper_lookups lists the lookups each mapper uses: it is rewritten on every
-- mapper save, and its foreign key refuses deleting a lookup a mapper still uses.
CREATE TABLE import_lookups (
    wallet_id  BIGINT NOT NULL,
    id         BIGINT NOT NULL,
    name       TEXT   NOT NULL,
    target     TEXT   NOT NULL CHECK (target IN ('Account', 'Asset')),
    default_id BIGINT,
    entries    JSONB  NOT NULL,
    PRIMARY KEY (wallet_id, id)
);

CREATE UNIQUE INDEX import_lookups_name ON import_lookups (wallet_id, lower(name));

CREATE TABLE import_mappers (
    wallet_id BIGINT NOT NULL,
    id        BIGINT NOT NULL,
    name      TEXT   NOT NULL,
    format    TEXT   NOT NULL CHECK (format IN ('Json', 'Csv')),
    extract   JSONB  NOT NULL,
    bindings  JSONB  NOT NULL,
    PRIMARY KEY (wallet_id, id)
);

CREATE UNIQUE INDEX import_mappers_name ON import_mappers (wallet_id, lower(name));

CREATE TABLE import_mapper_lookups (
    wallet_id BIGINT NOT NULL,
    mapper_id BIGINT NOT NULL,
    lookup_id BIGINT NOT NULL,
    PRIMARY KEY (wallet_id, mapper_id, lookup_id),
    FOREIGN KEY (wallet_id, mapper_id) REFERENCES import_mappers (wallet_id, id) ON DELETE CASCADE,
    FOREIGN KEY (wallet_id, lookup_id) REFERENCES import_lookups (wallet_id, id) ON DELETE RESTRICT
);

CREATE INDEX import_mapper_lookups_lookup ON import_mapper_lookups (wallet_id, lookup_id);

ALTER TABLE import_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_lookups FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON import_lookups
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

ALTER TABLE import_mappers ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_mappers FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON import_mappers
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

ALTER TABLE import_mapper_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_mapper_lookups FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON import_mapper_lookups
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- A source binds a mapper to a way of receiving payloads. dedup says how an item's key is built; secret is set exactly for
-- the Webhook kind and is unique across wallets, because the public hook finds its source by it (hook_secret policy).
-- updated_by is a logical reference to the users module.
CREATE TABLE import_sources (
    wallet_id   BIGINT      NOT NULL,
    id          BIGINT      NOT NULL,
    kind        TEXT        NOT NULL CHECK (kind IN ('Webhook')),
    name        TEXT        NOT NULL,
    mapper_id   BIGINT      NOT NULL,
    dedup       JSONB       NOT NULL,
    commit_mode TEXT        NOT NULL CHECK (commit_mode IN ('Auto', 'Review')),
    is_active   BOOLEAN     NOT NULL,
    secret      TEXT,
    updated_by  BIGINT      NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, id),
    FOREIGN KEY (wallet_id, mapper_id) REFERENCES import_mappers (wallet_id, id) ON DELETE RESTRICT,
    CHECK ((kind = 'Webhook') = (secret IS NOT NULL))
);

CREATE UNIQUE INDEX import_sources_name ON import_sources (wallet_id, lower(name));
CREATE UNIQUE INDEX import_sources_secret ON import_sources (secret);
CREATE INDEX import_sources_mapper ON import_sources (wallet_id, mapper_id);

-- A payload as received. payload is NULL when it was too large to keep; problem is set when it could not be processed.
CREATE TABLE import_deliveries (
    wallet_id   BIGINT      NOT NULL,
    id          BIGINT      NOT NULL,
    source_id   BIGINT      NOT NULL,
    received_at TIMESTAMPTZ NOT NULL,
    payload     TEXT,
    problem     JSONB,
    PRIMARY KEY (wallet_id, id),
    FOREIGN KEY (wallet_id, source_id) REFERENCES import_sources (wallet_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX import_deliveries_source ON import_deliveries (wallet_id, source_id, received_at DESC, id DESC);

-- One row of a delivery. source_id and received_at are copied for dedup and for listing in keyset order; the composite
-- foreign key makes the database refuse a copy that differs from the delivery's. row holds the field values and their
-- problems, outcome the draft with its ledger problems or the skip reason. entry_id is a logical reference to the
-- wallets module and is set exactly when the item is Committed.
CREATE TABLE import_items (
    wallet_id   BIGINT      NOT NULL,
    id          BIGINT      NOT NULL,
    delivery_id BIGINT      NOT NULL,
    source_id   BIGINT      NOT NULL,
    idx         INT         NOT NULL,
    received_at TIMESTAMPTZ NOT NULL,
    dedup_key   TEXT,
    status      TEXT        NOT NULL CHECK (status IN ('Pending', 'Committing', 'Committed', 'Discarded', 'Duplicate', 'Skipped', 'Failed')),
    row         JSONB       NOT NULL,
    outcome     JSONB       NOT NULL,
    entry_id    BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, id),
    FOREIGN KEY (wallet_id, delivery_id, source_id, received_at)
        REFERENCES import_deliveries (wallet_id, id, source_id, received_at) ON DELETE CASCADE,
    CHECK ((status = 'Committed') = (entry_id IS NOT NULL))
);

CREATE UNIQUE INDEX import_items_row ON import_items (wallet_id, delivery_id, idx);
CREATE UNIQUE INDEX import_items_dedup ON import_items (wallet_id, source_id, dedup_key)
    WHERE status IN ('Pending', 'Committing', 'Committed', 'Discarded');
CREATE INDEX import_items_source ON import_items (wallet_id, source_id, received_at DESC, delivery_id DESC, idx DESC);
CREATE INDEX import_items_status ON import_items (wallet_id, source_id, status);

ALTER TABLE import_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON import_sources
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
-- The ingest of a public hook names a secret before any wallet is known; it can read only the source that has it.
CREATE POLICY hook_secret ON import_sources FOR SELECT
    USING (secret = NULLIF(current_setting('app.hook_secret', true), ''));

ALTER TABLE import_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_deliveries FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON import_deliveries
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

ALTER TABLE import_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_items FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON import_items
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Finds the item an entry was written from, to tell an imported entry from one written by hand.
CREATE INDEX import_items_entry ON import_items (wallet_id, entry_id) WHERE entry_id IS NOT NULL;
