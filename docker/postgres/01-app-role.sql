-- Local/self-host only: the application role is not a superuser and cannot bypass RLS.
CREATE ROLE walletstate LOGIN PASSWORD 'walletstate' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
ALTER DATABASE walletstate OWNER TO walletstate;
GRANT ALL ON SCHEMA public TO walletstate;
