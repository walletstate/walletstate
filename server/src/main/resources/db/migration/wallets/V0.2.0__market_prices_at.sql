-- The admin list of market prices, newest first.
CREATE INDEX prices_market_at ON prices (at DESC, id DESC) WHERE wallet_id IS NULL;
