-- Accounts are global: no wallet_id, read only by the users module.
CREATE TABLE users (
    id           BIGINT      PRIMARY KEY,
    username     TEXT        NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,32}$'),
    display_name TEXT        NOT NULL CHECK (display_name = btrim(display_name) AND char_length(display_name) BETWEEN 1 AND 64),
    role         TEXT        NOT NULL DEFAULT 'User' CHECK (role IN ('User', 'Admin')),
    created_at   TIMESTAMPTZ NOT NULL
);

CREATE TABLE user_credentials (
    user_id       BIGINT      PRIMARY KEY REFERENCES users (id),
    password_hash TEXT        NOT NULL,
    updated_at    TIMESTAMPTZ NOT NULL
);
