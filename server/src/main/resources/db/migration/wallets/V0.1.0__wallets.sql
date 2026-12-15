-- The wallet registry (wallets, wallet_users, wallet_invites) has no RLS: it is read and written only by
-- wallets.management, which filters by the caller's user or the current wallet; joining finds an invite by its exact code.
CREATE TABLE wallets (
    id         BIGINT      PRIMARY KEY,
    name       TEXT        NOT NULL,
    zone       TEXT        NOT NULL,
    created_by BIGINT      NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    -- The reporting currency; the foreign key to wallet_assets is added after that table.
    display_asset_id BIGINT
);

CREATE TABLE wallet_users (
    wallet_id BIGINT      NOT NULL REFERENCES wallets (id),
    user_id   BIGINT      NOT NULL,
    role      TEXT        NOT NULL CHECK (role IN ('Owner', 'Member')),
    added_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, user_id)
);

CREATE INDEX wallet_users_by_user ON wallet_users (user_id, wallet_id);
CREATE UNIQUE INDEX wallet_users_one_owner ON wallet_users (wallet_id) WHERE role = 'Owner';

CREATE TABLE wallet_invites (
    id         BIGINT      PRIMARY KEY,
    wallet_id  BIGINT      NOT NULL REFERENCES wallets (id),
    code       TEXT        NOT NULL UNIQUE CHECK (code ~ '^[A-HJ-NP-Z2-9]{12}$'),
    created_by BIGINT      NOT NULL,
    valid_to   TIMESTAMPTZ NOT NULL
);

CREATE INDEX wallet_invites_by_wallet ON wallet_invites (wallet_id, valid_to);

-- The asset catalogue: global rows (wallet_id is null) are readable by every transaction and
-- written only by a transaction without a wallet; custom rows belong to their wallet. owner_id is the wallet,
-- or 0 for a global row: the target of the keys that must stay inside one owner, which cannot use a null.
CREATE TABLE assets (
    id          BIGINT  PRIMARY KEY,
    scope       TEXT    NOT NULL CHECK (scope IN ('Global', 'Wallet')),
    wallet_id   BIGINT  REFERENCES wallets (id),
    type        TEXT    NOT NULL CHECK (type IN ('Fiat', 'Crypto', 'Bond', 'Stock', 'Fund', 'Commodity', 'RealEstate', 'Other')),
    ticker      TEXT    NOT NULL,
    name        TEXT    NOT NULL,
    symbol      TEXT,
    scale       INT     CHECK (scale BETWEEN 0 AND 18),
    identifiers JSONB   NOT NULL DEFAULT '{}',
    icon_id     TEXT    CHECK (icon_id ~ '^[0-9a-f]{64}$'),
    is_active   BOOLEAN NOT NULL,
    owner_id    BIGINT  NOT NULL GENERATED ALWAYS AS (COALESCE(wallet_id, 0)) STORED,
    UNIQUE (id, owner_id),
    UNIQUE (id, owner_id, type),
    CHECK ((scope = 'Global') = (wallet_id IS NULL))
);

CREATE INDEX assets_by_wallet_ticker ON assets (wallet_id, lower(ticker), id);
CREATE INDEX assets_by_ticker ON assets (lower(ticker), id);
CREATE INDEX assets_identifiers ON assets USING GIN (identifiers);

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON assets
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON assets FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON assets
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);

-- Folder trees of a wallet, one per kind. The composite foreign key keeps a parent in the same
-- wallet and kind and refuses deleting a folder that still has subfolders. `idx` is renumbered by
-- the service under the tree lock, so it is not unique here.
CREATE TABLE folders (
    wallet_id BIGINT NOT NULL REFERENCES wallets (id),
    id        BIGINT NOT NULL,
    kind      TEXT   NOT NULL CHECK (kind IN ('Accounts', 'Assets', 'Income', 'Expense', 'Subjects')),
    parent_id BIGINT,
    name      TEXT   NOT NULL,
    idx       INT    NOT NULL CHECK (idx >= 0),
    PRIMARY KEY (wallet_id, id),
    UNIQUE (wallet_id, kind, id),
    FOREIGN KEY (wallet_id, kind, parent_id) REFERENCES folders (wallet_id, kind, id)
);

CREATE UNIQUE INDEX folders_sibling_name ON folders (wallet_id, kind, parent_id, lower(name)) NULLS NOT DISTINCT;
CREATE INDEX folders_children ON folders (wallet_id, kind, parent_id, idx);

ALTER TABLE folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE folders FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON folders
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Accounts of a wallet, system accounts included (role is set). The generated folder_kind makes the
-- composite foreign key keep a folder in the same wallet and of the account type's tree, and
-- refuses deleting a folder that holds accounts. `idx` is renumbered by the service under the tree
-- lock, so it is not unique here. Accounts are never deleted.
CREATE TABLE accounts (
    wallet_id   BIGINT  NOT NULL REFERENCES wallets (id),
    id          BIGINT  NOT NULL,
    type        TEXT    NOT NULL CHECK (type IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
    role        TEXT    CHECK (role IN ('Conversion', 'Opening', 'Unsorted')),
    folder_kind TEXT    NOT NULL GENERATED ALWAYS AS (
                    CASE type WHEN 'Income' THEN 'Income' WHEN 'Expense' THEN 'Expense' ELSE 'Accounts' END
                ) STORED,
    folder_id   BIGINT,
    name        TEXT    NOT NULL,
    icon_id     TEXT    CHECK (icon_id ~ '^[0-9a-f]{64}$'),
    tags        JSONB   NOT NULL DEFAULT '{}',
    idx         INT     NOT NULL CHECK (idx >= 0),
    is_active   BOOLEAN NOT NULL,
    PRIMARY KEY (wallet_id, id),
    FOREIGN KEY (wallet_id, folder_kind, folder_id) REFERENCES folders (wallet_id, kind, id),
    CHECK (role IS NULL OR (type = 'Equity' AND folder_id IS NULL AND is_active))
);

CREATE UNIQUE INDEX accounts_name ON accounts (wallet_id, folder_kind, lower(name)) WHERE role IS NULL;
CREATE UNIQUE INDEX accounts_role ON accounts (wallet_id, role) WHERE role IS NOT NULL;
CREATE INDEX accounts_folder ON accounts (wallet_id, folder_kind, folder_id, idx);
CREATE INDEX accounts_tags ON accounts USING GIN (tags);

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON accounts
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- The assets a wallet has enabled, with their place in the Assets folder tree and the wallet's
-- overrides. The generated folder_kind makes the composite foreign key keep a folder in the same
-- wallet and of the Assets tree, and refuses deleting a folder that holds wallet assets. `idx` is
-- renumbered by the service under the tree lock, so it is not unique here. Wallet assets are never
-- deleted; disabling is is_active = false. asset_scope is the scope of the asset, written by the service; the
-- generated asset_owner_id makes the foreign key to the catalogue accept only a global asset or the wallet's own.
CREATE TABLE wallet_assets (
    wallet_id      BIGINT  NOT NULL REFERENCES wallets (id),
    asset_id       BIGINT  NOT NULL,
    asset_scope    TEXT    NOT NULL CHECK (asset_scope IN ('Global', 'Wallet')),
    asset_owner_id BIGINT  NOT NULL GENERATED ALWAYS AS (CASE asset_scope WHEN 'Wallet' THEN wallet_id ELSE 0 END) STORED,
    folder_kind    TEXT    NOT NULL GENERATED ALWAYS AS ('Assets') STORED,
    folder_id      BIGINT,
    idx            INT     NOT NULL CHECK (idx >= 0),
    display_name   TEXT,
    icon_id        TEXT    CHECK (icon_id ~ '^[0-9a-f]{64}$'),
    is_active      BOOLEAN NOT NULL,
    PRIMARY KEY (wallet_id, asset_id),
    FOREIGN KEY (asset_id, asset_owner_id) REFERENCES assets (id, owner_id),
    FOREIGN KEY (wallet_id, folder_kind, folder_id) REFERENCES folders (wallet_id, kind, id)
);

CREATE INDEX wallet_assets_folder ON wallet_assets (wallet_id, folder_id, idx);

ALTER TABLE wallet_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_assets FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON wallet_assets
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

ALTER TABLE wallets ADD FOREIGN KEY (id, display_asset_id) REFERENCES wallet_assets (wallet_id, asset_id);

-- The supported assets of an account, in order; replaced as a whole on update.
CREATE TABLE account_assets (
    wallet_id  BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    asset_id   BIGINT NOT NULL,
    idx        INT    NOT NULL CHECK (idx >= 0),
    PRIMARY KEY (wallet_id, account_id, asset_id),
    FOREIGN KEY (wallet_id, account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, asset_id) REFERENCES wallet_assets (wallet_id, asset_id)
);

ALTER TABLE account_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_assets FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON account_assets
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Subjects (objects of accounting) of a wallet, in their own folder tree. The generated folder_kind
-- makes the composite foreign key keep a folder in the same wallet and of the Subjects tree, and
-- refuses deleting a folder that holds subjects. The link is two nullable columns so both keep a
-- foreign key. `idx` is renumbered by the service under the tree lock, so it is not unique here.
-- Subjects are never deleted; retiring is is_active = false.
CREATE TABLE subjects (
    wallet_id       BIGINT  NOT NULL REFERENCES wallets (id),
    id              BIGINT  NOT NULL,
    folder_kind     TEXT    NOT NULL GENERATED ALWAYS AS ('Subjects') STORED,
    folder_id       BIGINT,
    name            TEXT    NOT NULL,
    link_asset_id   BIGINT,
    link_account_id BIGINT,
    icon_id         TEXT    CHECK (icon_id ~ '^[0-9a-f]{64}$'),
    tags            JSONB   NOT NULL DEFAULT '{}',
    idx             INT     NOT NULL CHECK (idx >= 0),
    is_active       BOOLEAN NOT NULL,
    PRIMARY KEY (wallet_id, id),
    FOREIGN KEY (wallet_id, folder_kind, folder_id) REFERENCES folders (wallet_id, kind, id),
    FOREIGN KEY (wallet_id, link_account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, link_asset_id) REFERENCES wallet_assets (wallet_id, asset_id),
    CHECK (link_asset_id IS NULL OR link_account_id IS NULL)
);

CREATE UNIQUE INDEX subjects_name ON subjects (wallet_id, lower(name));
CREATE INDEX subjects_folder ON subjects (wallet_id, folder_id, idx);
CREATE INDEX subjects_tags ON subjects USING GIN (tags);

ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON subjects
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Entries: the current version of each entry and its postings, with the history of superseded versions
-- as snapshots. `postings.datetime` is the entry's, kept with the postings for balances at an instant; the composite
-- foreign key makes the database refuse another one and moves the postings with the entry.
-- Entries are deleted for real (postings cascade); `entry_versions` keeps their history with a deletion
-- marker, so it has no foreign key to `entries`. `updated_by` is a logical user id.
CREATE TABLE entries (
    wallet_id   BIGINT      NOT NULL REFERENCES wallets (id),
    id          BIGINT      NOT NULL,
    version     INT         NOT NULL CHECK (version >= 1),
    datetime    TIMESTAMPTZ NOT NULL,
    description TEXT,
    kind        TEXT        CHECK (kind IN ('Spending', 'Income', 'Transfer', 'Exchange', 'Opening', 'Other')),
    tags        JSONB       NOT NULL DEFAULT '{}',
    updated_by  BIGINT      NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, id)
);

CREATE UNIQUE INDEX entries_datetime ON entries (wallet_id, datetime, id);
CREATE INDEX entries_tags ON entries USING GIN (tags);

ALTER TABLE entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE entries FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON entries
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

CREATE TABLE postings (
    wallet_id  BIGINT      NOT NULL,
    entry_id   BIGINT      NOT NULL,
    idx        INT         NOT NULL CHECK (idx >= 0),
    datetime   TIMESTAMPTZ NOT NULL,
    account_id BIGINT      NOT NULL,
    asset_id   BIGINT      NOT NULL,
    amount     NUMERIC     NOT NULL CHECK (amount <> 0),
    subject_id BIGINT,
    tags       JSONB       NOT NULL DEFAULT '{}',
    PRIMARY KEY (wallet_id, entry_id, idx),
    FOREIGN KEY (wallet_id, entry_id, datetime) REFERENCES entries (wallet_id, id, datetime) ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (wallet_id, account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, asset_id) REFERENCES wallet_assets (wallet_id, asset_id),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES subjects (wallet_id, id)
);

CREATE INDEX postings_balance ON postings (wallet_id, account_id, asset_id, datetime, entry_id, idx) INCLUDE (amount);
CREATE INDEX postings_register ON postings (wallet_id, account_id, datetime, entry_id, idx);
CREATE INDEX postings_subject ON postings (wallet_id, subject_id, datetime) INCLUDE (account_id, asset_id, amount) WHERE subject_id IS NOT NULL;
CREATE INDEX postings_tags ON postings USING GIN (tags);

ALTER TABLE postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE postings FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON postings
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Superseded versions of an entry as one jsonb snapshot of header and postings; a deletion is a row
-- with deleted = true and no snapshot. The current version lives in `entries`.
CREATE TABLE entry_versions (
    wallet_id  BIGINT      NOT NULL REFERENCES wallets (id),
    entry_id   BIGINT      NOT NULL,
    version    INT         NOT NULL CHECK (version >= 1),
    deleted    BOOLEAN     NOT NULL,
    snapshot   JSONB,
    updated_by BIGINT      NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, entry_id, version),
    CHECK (deleted = (snapshot IS NULL))
);

ALTER TABLE entry_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON entry_versions
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Prices: global market prices (wallet_id is null) and a wallet's manual prices. Derived prices are
-- computed from entries and never stored. `at` is unique per pair, direction and owner. A manual price refers to
-- wallet assets; a global one refers to the catalogue only.
CREATE TABLE prices (
    id        BIGINT      PRIMARY KEY,
    wallet_id BIGINT      REFERENCES wallets (id),
    base_id   BIGINT      NOT NULL REFERENCES assets (id),
    quote_id  BIGINT      NOT NULL REFERENCES assets (id),
    at        TIMESTAMPTZ NOT NULL,
    value     NUMERIC     NOT NULL CHECK (value > 0),
    FOREIGN KEY (wallet_id, base_id) REFERENCES wallet_assets (wallet_id, asset_id),
    FOREIGN KEY (wallet_id, quote_id) REFERENCES wallet_assets (wallet_id, asset_id),
    CHECK (base_id <> quote_id)
);

CREATE UNIQUE INDEX prices_key ON prices (wallet_id, base_id, quote_id, at) NULLS NOT DISTINCT;
CREATE INDEX prices_pair ON prices (base_id, quote_id, at DESC);
CREATE INDEX prices_by_quote ON prices (quote_id, base_id, at DESC);

ALTER TABLE prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE prices FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON prices
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON prices FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON prices
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);

-- Deposit terms: an optional 1:1 extension of a subject linked to an Asset account. The composite foreign key to
-- subjects (wallet_id, id, link_account_id) makes the database refuse a link change while terms exist, and
-- UNIQUE (wallet_id, account_id) allows one deposit per account. Rates and taxes are replaced as a whole.
CREATE UNIQUE INDEX subjects_link_account ON subjects (wallet_id, id, link_account_id);

CREATE TABLE deposit_terms (
    wallet_id         BIGINT      NOT NULL,
    subject_id        BIGINT      NOT NULL,
    account_id        BIGINT      NOT NULL,
    asset_id          BIGINT      NOT NULL,
    opened_on         DATE        NOT NULL,
    term_count        INT         CHECK (term_count > 0),
    term_unit         TEXT        CHECK (term_unit IN ('Day', 'Month')),
    auto_renew        BOOLEAN     NOT NULL,
    day_count         TEXT        NOT NULL CHECK (day_count IN ('Actual365', 'ActualActual')),
    interest_period   TEXT        NOT NULL CHECK (interest_period IN ('Monthly', 'Quarterly', 'AtMaturity')),
    interest_to       TEXT        NOT NULL CHECK (interest_to IN ('Capitalize', 'Payout')),
    payout_account_id BIGINT,
    income_account_id BIGINT      NOT NULL,
    updated_at        TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, subject_id),
    UNIQUE (wallet_id, account_id),
    FOREIGN KEY (wallet_id, subject_id, account_id) REFERENCES subjects (wallet_id, id, link_account_id),
    FOREIGN KEY (wallet_id, asset_id) REFERENCES wallet_assets (wallet_id, asset_id),
    FOREIGN KEY (wallet_id, payout_account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, income_account_id) REFERENCES accounts (wallet_id, id),
    CHECK ((term_count IS NULL) = (term_unit IS NULL)),
    CHECK (NOT auto_renew OR term_count IS NOT NULL),
    CHECK (interest_period <> 'AtMaturity' OR term_count IS NOT NULL),
    CHECK ((interest_to = 'Payout') = (payout_account_id IS NOT NULL))
);

ALTER TABLE deposit_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_terms FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON deposit_terms
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

CREATE TABLE deposit_rates (
    wallet_id  BIGINT  NOT NULL,
    subject_id BIGINT  NOT NULL,
    from_date  DATE    NOT NULL,
    rate       NUMERIC NOT NULL CHECK (rate >= 0 AND rate <= 1000),
    PRIMARY KEY (wallet_id, subject_id, from_date),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES deposit_terms (wallet_id, subject_id) ON DELETE CASCADE
);

ALTER TABLE deposit_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_rates FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON deposit_rates
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

CREATE TABLE deposit_taxes (
    wallet_id      BIGINT  NOT NULL,
    subject_id     BIGINT  NOT NULL,
    idx            INT     NOT NULL CHECK (idx >= 0),
    name           TEXT    NOT NULL,
    rate           NUMERIC NOT NULL CHECK (rate > 0 AND rate < 100),
    tax_account_id BIGINT  NOT NULL,
    PRIMARY KEY (wallet_id, subject_id, idx),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES deposit_terms (wallet_id, subject_id) ON DELETE CASCADE,
    FOREIGN KEY (wallet_id, tax_account_id) REFERENCES accounts (wallet_id, id)
);

ALTER TABLE deposit_taxes ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_taxes FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON deposit_taxes
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Which entry recorded a period. Not tied to deposit_terms: removing terms keeps the links, so terms set again later
-- still see what was recorded. Deleting the entry frees the period.
CREATE TABLE deposit_accruals (
    wallet_id  BIGINT NOT NULL,
    subject_id BIGINT NOT NULL,
    period_to  DATE   NOT NULL,
    entry_id   BIGINT NOT NULL,
    PRIMARY KEY (wallet_id, subject_id, period_to),
    UNIQUE (wallet_id, entry_id),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES subjects (wallet_id, id),
    FOREIGN KEY (wallet_id, entry_id) REFERENCES entries (wallet_id, id) ON DELETE CASCADE
);

ALTER TABLE deposit_accruals ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_accruals FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON deposit_accruals
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Bond terms: an optional 1:1 extension of an asset of type Bond, the same for every holder. wallet_id repeats the
-- asset's (null for a global bond), so the three asset policies apply as they are; the service copies it. The generated
-- owner_id and asset_type make the foreign key to the catalogue refuse a copy that differs from the asset, or an asset
-- that is not a bond, and the change of its type. face_asset_scope works as asset_scope of wallet_assets; a global
-- bond cannot state Wallet, because the generated owner would be null. Coupons are replaced as a whole with the terms.
CREATE TABLE bond_terms (
    asset_id            BIGINT      PRIMARY KEY,
    wallet_id           BIGINT      REFERENCES wallets (id),
    owner_id            BIGINT      NOT NULL GENERATED ALWAYS AS (COALESCE(wallet_id, 0)) STORED,
    asset_type          TEXT        NOT NULL GENERATED ALWAYS AS ('Bond') STORED,
    face_asset_id       BIGINT      NOT NULL,
    face_asset_scope    TEXT        NOT NULL CHECK (face_asset_scope IN ('Global', 'Wallet')),
    face_asset_owner_id BIGINT      NOT NULL GENERATED ALWAYS AS (CASE face_asset_scope WHEN 'Wallet' THEN wallet_id ELSE 0 END) STORED,
    face_value          NUMERIC     NOT NULL CHECK (face_value > 0),
    issued_on           DATE        NOT NULL,
    matures_on          DATE        NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL,
    UNIQUE (asset_id, owner_id),
    FOREIGN KEY (asset_id, owner_id, asset_type) REFERENCES assets (id, owner_id, type),
    FOREIGN KEY (face_asset_id, face_asset_owner_id) REFERENCES assets (id, owner_id),
    CHECK (issued_on < matures_on)
);

ALTER TABLE bond_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE bond_terms FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON bond_terms
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON bond_terms FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON bond_terms
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);

CREATE TABLE bond_coupons (
    asset_id  BIGINT  NOT NULL,
    wallet_id BIGINT  REFERENCES wallets (id),
    owner_id  BIGINT  NOT NULL GENERATED ALWAYS AS (COALESCE(wallet_id, 0)) STORED,
    pay_date  DATE    NOT NULL,
    amount    NUMERIC NOT NULL CHECK (amount > 0),
    PRIMARY KEY (asset_id, pay_date),
    FOREIGN KEY (asset_id, owner_id) REFERENCES bond_terms (asset_id, owner_id) ON DELETE CASCADE
);

ALTER TABLE bond_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE bond_coupons FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON bond_coupons
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON bond_coupons FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON bond_coupons
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);

-- Distributions: an optional 1:1 extension of an asset of type Fund or Stock, the same for every holder. wallet_id repeats
-- the asset's (null for a global asset), so the three asset policies apply as they are; the service copies it and the
-- asset's type, which the foreign key to the catalogue holds equal. payment_asset_scope works as asset_scope of
-- wallet_assets, with the owner of the distributions. Payments are replaced as a whole with the distributions.
CREATE TABLE distributions (
    asset_id   BIGINT      PRIMARY KEY,
    asset_type TEXT        NOT NULL CHECK (asset_type IN ('Fund', 'Stock')),
    wallet_id  BIGINT      REFERENCES wallets (id),
    owner_id   BIGINT      NOT NULL GENERATED ALWAYS AS (COALESCE(wallet_id, 0)) STORED,
    frequency  TEXT        NOT NULL CHECK (frequency IN ('Monthly', 'Quarterly', 'SemiAnnual', 'Annual', 'Irregular')),
    updated_at TIMESTAMPTZ NOT NULL,
    UNIQUE (asset_id, owner_id),
    FOREIGN KEY (asset_id, owner_id, asset_type) REFERENCES assets (id, owner_id, type)
);

ALTER TABLE distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE distributions FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON distributions
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON distributions FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON distributions
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);

CREATE TABLE distribution_payments (
    asset_id               BIGINT  NOT NULL,
    wallet_id              BIGINT  REFERENCES wallets (id),
    owner_id               BIGINT  NOT NULL GENERATED ALWAYS AS (COALESCE(wallet_id, 0)) STORED,
    pay_date               DATE    NOT NULL,
    record_date            DATE,
    amount                 NUMERIC NOT NULL CHECK (amount > 0),
    payment_asset_id       BIGINT  NOT NULL,
    payment_asset_scope    TEXT    NOT NULL CHECK (payment_asset_scope IN ('Global', 'Wallet')),
    payment_asset_owner_id BIGINT  NOT NULL GENERATED ALWAYS AS (CASE payment_asset_scope WHEN 'Wallet' THEN wallet_id ELSE 0 END) STORED,
    PRIMARY KEY (asset_id, pay_date),
    FOREIGN KEY (asset_id, owner_id) REFERENCES distributions (asset_id, owner_id) ON DELETE CASCADE,
    FOREIGN KEY (payment_asset_id, payment_asset_owner_id) REFERENCES assets (id, owner_id),
    CHECK (record_date IS NULL OR record_date <= pay_date)
);

ALTER TABLE distribution_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE distribution_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON distribution_payments
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
CREATE POLICY global_read ON distribution_payments FOR SELECT USING (wallet_id IS NULL);
CREATE POLICY global_write ON distribution_payments
    USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
    WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);

-- Holding settings: an optional 1:1 extension of a subject linked to a wallet asset that pays income. The composite
-- foreign key to subjects (wallet_id, id, link_asset_id) makes the database refuse a link change while settings
-- exist, and UNIQUE (wallet_id, asset_id) allows one holding per security. Taxes are replaced as a whole.
CREATE UNIQUE INDEX subjects_link_asset ON subjects (wallet_id, id, link_asset_id);

CREATE TABLE holding_settings (
    wallet_id         BIGINT      NOT NULL,
    subject_id        BIGINT      NOT NULL,
    asset_id          BIGINT      NOT NULL,
    income_account_id BIGINT      NOT NULL,
    updated_at        TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, subject_id),
    UNIQUE (wallet_id, asset_id),
    FOREIGN KEY (wallet_id, subject_id, asset_id) REFERENCES subjects (wallet_id, id, link_asset_id),
    FOREIGN KEY (wallet_id, income_account_id) REFERENCES accounts (wallet_id, id)
);

ALTER TABLE holding_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE holding_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON holding_settings
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Payout rules: the units held on `account_id` are paid to `payout_account_id`; replaced as a whole with the settings.
CREATE TABLE holding_payouts (
    wallet_id         BIGINT NOT NULL,
    subject_id        BIGINT NOT NULL,
    account_id        BIGINT NOT NULL,
    payout_account_id BIGINT NOT NULL,
    PRIMARY KEY (wallet_id, subject_id, account_id),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES holding_settings (wallet_id, subject_id) ON DELETE CASCADE,
    FOREIGN KEY (wallet_id, account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, payout_account_id) REFERENCES accounts (wallet_id, id)
);

ALTER TABLE holding_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE holding_payouts FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON holding_payouts
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

CREATE TABLE holding_taxes (
    wallet_id      BIGINT  NOT NULL,
    subject_id     BIGINT  NOT NULL,
    idx            INT     NOT NULL CHECK (idx >= 0),
    name           TEXT    NOT NULL,
    rate           NUMERIC NOT NULL CHECK (rate > 0 AND rate < 100),
    tax_account_id BIGINT  NOT NULL,
    PRIMARY KEY (wallet_id, subject_id, idx),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES holding_settings (wallet_id, subject_id) ON DELETE CASCADE,
    FOREIGN KEY (wallet_id, tax_account_id) REFERENCES accounts (wallet_id, id)
);

ALTER TABLE holding_taxes ENABLE ROW LEVEL SECURITY;
ALTER TABLE holding_taxes FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON holding_taxes
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- A closed part of a payment, one per holding account: recorded by an entry, linked to an existing entry (linked_version
-- is the version it had before linking) or skipped, with the units it was made for (a coupon entry has no postings of the
-- security to read them from) and the account that received the money. Not tied to holding_settings or the bond terms:
-- removing either keeps the records. Deleting the entry frees the part.
CREATE TABLE holding_payments (
    wallet_id         BIGINT  NOT NULL,
    subject_id        BIGINT  NOT NULL,
    pay_date          DATE    NOT NULL,
    type              TEXT    NOT NULL CHECK (type IN ('Coupon', 'Redemption', 'Distribution', 'Dividend')),
    account_id        BIGINT  NOT NULL,
    status            TEXT    NOT NULL CHECK (status IN ('Recorded', 'Linked', 'Skipped')),
    units             NUMERIC NOT NULL CHECK (units > 0),
    payout_account_id BIGINT,
    entry_id          BIGINT,
    linked_version    INT,
    PRIMARY KEY (wallet_id, subject_id, pay_date, type, account_id),
    UNIQUE (wallet_id, entry_id),
    CHECK ((status = 'Skipped') = (entry_id IS NULL) AND (entry_id IS NULL) = (payout_account_id IS NULL)),
    CHECK ((status = 'Linked') = (linked_version IS NOT NULL)),
    FOREIGN KEY (wallet_id, subject_id) REFERENCES subjects (wallet_id, id),
    FOREIGN KEY (wallet_id, account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, payout_account_id) REFERENCES accounts (wallet_id, id),
    FOREIGN KEY (wallet_id, entry_id) REFERENCES entries (wallet_id, id) ON DELETE CASCADE
);

ALTER TABLE holding_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE holding_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON holding_payments
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- A transfer that is the merge of two entries on Unsorted: entry_id is the entry that was kept (the outgoing half) and
-- absorbed_id the one that was deleted, so it has no foreign key. The versions are those the two had before the merge, the
-- snapshots an undo restores. The row goes with its transfer.
CREATE TABLE entry_merges (
    wallet_id        BIGINT      NOT NULL,
    entry_id         BIGINT      NOT NULL,
    absorbed_id      BIGINT      NOT NULL,
    entry_version    INT         NOT NULL CHECK (entry_version >= 1),
    absorbed_version INT         NOT NULL CHECK (absorbed_version >= 1),
    automatic        BOOLEAN     NOT NULL,
    merged_by        BIGINT      NOT NULL,
    merged_at        TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (wallet_id, entry_id),
    FOREIGN KEY (wallet_id, entry_id) REFERENCES entries (wallet_id, id) ON DELETE CASCADE,
    CHECK (entry_id <> absorbed_id)
);

CREATE UNIQUE INDEX entry_merges_absorbed ON entry_merges (wallet_id, absorbed_id);
CREATE INDEX entry_merges_merged ON entry_merges (wallet_id, merged_at DESC, entry_id DESC);

-- A pair of entries that a member said is not a pair, or that was unmerged: it is neither proposed nor merged automatically.
-- It has no foreign keys to entries: a half that is deleted by another merge and restored by its undo keeps its dismissals.
CREATE TABLE unsorted_dismissals (
    wallet_id   BIGINT NOT NULL,
    outgoing_id BIGINT NOT NULL,
    incoming_id BIGINT NOT NULL,
    PRIMARY KEY (wallet_id, outgoing_id, incoming_id),
    CHECK (outgoing_id <> incoming_id)
);

CREATE INDEX unsorted_dismissals_incoming ON unsorted_dismissals (wallet_id, incoming_id);

ALTER TABLE entry_merges ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_merges FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON entry_merges
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

ALTER TABLE unsorted_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE unsorted_dismissals FORCE ROW LEVEL SECURITY;
CREATE POLICY wallet_isolation ON unsorted_dismissals
    USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
    WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);

-- Personal access tokens belong to the wallet registry: no RLS. The access area reads them filtered by the caller's user, or by the exact
-- hash of a presented secret; only the hash and the last four characters of the secret are stored.
CREATE TABLE access_tokens (
    id           BIGINT      PRIMARY KEY,
    user_id      BIGINT      NOT NULL,
    wallet_id    BIGINT      NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
    name         TEXT        NOT NULL,
    scope        TEXT        NOT NULL CHECK (scope IN ('Read', 'ReadWrite')),
    secret_hash  BYTEA       NOT NULL UNIQUE,
    hint         TEXT        NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL,
    expires_at   TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ
);

CREATE INDEX access_tokens_by_user ON access_tokens (user_id, created_at DESC);
