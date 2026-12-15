-- The assets a price job loads and the key each has in the job's source (a CoinGecko coin id, an Inzhur slug); the key is
-- null for jobs without keys. Global data with no wallet rows, so no RLS. asset_id is a logical reference to the wallets
-- module, checked through its api when written and at every run.
CREATE TABLE job_assets (
    job        TEXT        NOT NULL CHECK (job IN ('NbuRates', 'CoinGecko', 'Inzhur', 'BondAccrual')),
    asset_id   BIGINT      NOT NULL,
    key        TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT job_assets_asset PRIMARY KEY (job, asset_id)
);

CREATE UNIQUE INDEX job_assets_key ON job_assets (job, key) WHERE key IS NOT NULL;

-- Every run of a job. The partial unique index lets the database keep at most one running run per job, across server
-- instances; heartbeat_at tells a run left behind by a stopped server from a live one. problems keeps the first 100
-- problems and problems_more counts the rest. requested_by is a logical reference to the users module.
CREATE TABLE job_runs (
    id             BIGINT      NOT NULL PRIMARY KEY,
    job            TEXT        NOT NULL CHECK (job IN ('NbuRates', 'CoinGecko', 'Inzhur', 'BondAccrual')),
    trigger        TEXT        NOT NULL CHECK (trigger IN ('Schedule', 'Manual')),
    requested_by   BIGINT,
    date_from      DATE        NOT NULL,
    date_to        DATE        NOT NULL,
    started_at     TIMESTAMPTZ NOT NULL,
    heartbeat_at   TIMESTAMPTZ NOT NULL,
    finished_at    TIMESTAMPTZ,
    status         TEXT        NOT NULL CHECK (status IN ('Running', 'Succeeded', 'PartlyFailed', 'Failed')),
    prices_written INT         NOT NULL DEFAULT 0,
    problems       JSONB       NOT NULL DEFAULT '[]',
    problems_more  INT         NOT NULL DEFAULT 0,
    CHECK (date_from <= date_to)
);

CREATE INDEX job_runs_history ON job_runs (job, started_at DESC, id DESC);

CREATE UNIQUE INDEX job_runs_one_running ON job_runs (job) WHERE status = 'Running';
