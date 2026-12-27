CREATE TABLE IF NOT EXISTS bolvoice_profiles (
  username text PRIMARY KEY CHECK (username ~ '^[a-z0-9_-]{3,32}$'),
  password_salt text NOT NULL,
  password_hash text NOT NULL,
  settings jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bolvoice_sessions (
  token_hash text PRIMARY KEY,
  username text NOT NULL REFERENCES bolvoice_profiles(username) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS bolvoice_sessions_expiry_idx ON bolvoice_sessions(expires_at);
ALTER TABLE bolvoice_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bolvoice_sessions ENABLE ROW LEVEL SECURITY;
