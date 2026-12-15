CREATE TABLE rls_probes (
    wallet_id BIGINT NOT NULL,
    id        BIGINT NOT NULL,
    name      TEXT   NOT NULL,
    PRIMARY KEY (wallet_id, id)
);

ALTER TABLE rls_probes ENABLE ROW LEVEL SECURITY;
ALTER TABLE rls_probes FORCE ROW LEVEL SECURITY;

CREATE POLICY wallet_isolation ON rls_probes
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
