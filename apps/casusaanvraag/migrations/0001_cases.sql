CREATE TABLE case_requests (
  owner_key TEXT NOT NULL,
  request_id TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','started','simulated','rejected','uncertain')),
  session_id TEXT,
  anthropic_request_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('live','mock')),
  PRIMARY KEY(owner_key, request_id),
  CHECK(status NOT IN ('started','simulated') OR session_id GLOB 'sesn_*')
);
CREATE INDEX case_requests_owner_time ON case_requests(owner_key, created_at);
