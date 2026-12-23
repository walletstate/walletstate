ALTER TABLE access_tokens ADD COLUMN target TEXT NOT NULL DEFAULT 'Wallet' CHECK (target IN ('Wallet', 'Admin'));
ALTER TABLE access_tokens ALTER COLUMN target DROP DEFAULT;
ALTER TABLE access_tokens ALTER COLUMN wallet_id DROP NOT NULL;
ALTER TABLE access_tokens ADD CONSTRAINT access_tokens_target_wallet CHECK ((target = 'Wallet') = (wallet_id IS NOT NULL));
