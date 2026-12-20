-- Add a verifiable, serialized hash chain to the append-only audit log.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DROP RULE IF EXISTS audit_log_no_update ON audit_log;
DROP RULE IF EXISTS audit_log_no_delete ON audit_log;

ALTER TABLE audit_log
  ADD COLUMN prev_hash TEXT,
  ADD COLUMN entry_hash TEXT,
  ADD COLUMN actor_id TEXT,
  ADD COLUMN action TEXT,
  ADD COLUMN reason TEXT;

DO $$
DECLARE
  log_entry RECORD;
  previous_hash TEXT := repeat('0', 64);
  timestamp_utc TEXT;
BEGIN
  FOR log_entry IN SELECT * FROM audit_log ORDER BY id LOOP
    timestamp_utc := to_char(
      log_entry.created_at AT TIME ZONE 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
    );
    UPDATE audit_log
    SET prev_hash = previous_hash,
        entry_hash = encode(
          digest(
            convert_to(
              jsonb_build_array(
                previous_hash,
                log_entry.table_name,
                log_entry.record_id,
                log_entry.content_hash,
                timestamp_utc,
                NULL,
                NULL,
                NULL
              )::text,
              'UTF8'
            ),
            'sha256'
          ),
          'hex'
        )
    WHERE id = log_entry.id;
    SELECT entry_hash INTO previous_hash
    FROM audit_log
    WHERE id = log_entry.id;
  END LOOP;
END;
$$;

ALTER TABLE audit_log
  ALTER COLUMN prev_hash SET NOT NULL,
  ALTER COLUMN entry_hash SET NOT NULL;

CREATE OR REPLACE FUNCTION append_audit_log_chain()
RETURNS TRIGGER AS $$
DECLARE
  previous_hash TEXT;
  timestamp_utc TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(8042157);
  SELECT entry_hash INTO previous_hash
  FROM audit_log
  ORDER BY id DESC
  LIMIT 1;

  NEW.prev_hash := COALESCE(previous_hash, repeat('0', 64));
  NEW.created_at := COALESCE(NEW.created_at, NOW());
  timestamp_utc := to_char(
    NEW.created_at AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
  );
  NEW.entry_hash := encode(
    digest(
      convert_to(
        jsonb_build_array(
          NEW.prev_hash,
          NEW.table_name,
          NEW.record_id,
          NEW.content_hash,
          timestamp_utc,
          NEW.actor_id,
          NEW.action,
          NEW.reason
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_log_append_chain
  BEFORE INSERT ON audit_log
  FOR EACH ROW
  EXECUTE FUNCTION append_audit_log_chain();

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only; % is not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_log_immutable
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();
