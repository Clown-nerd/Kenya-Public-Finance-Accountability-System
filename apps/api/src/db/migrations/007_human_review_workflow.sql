ALTER TABLE anomalies DROP CONSTRAINT IF EXISTS anomalies_status_check;

DO $$
DECLARE
  legacy_anomaly RECORD;
  migration_reason TEXT :=
    'Legacy status reset to open because it had no authenticated reviewer provenance.';
BEGIN
  FOR legacy_anomaly IN
    SELECT id, status
    FROM anomalies
    WHERE status NOT IN ('open', 'reviewed', 'escalated')
    ORDER BY id
  LOOP
    UPDATE anomalies
    SET status = 'open'
    WHERE id = legacy_anomaly.id;

    INSERT INTO audit_log (
      record_id,
      table_name,
      content_hash,
      actor_id,
      action,
      reason
    ) VALUES (
      legacy_anomaly.id,
      'anomalies',
      encode(
        digest(
          convert_to(
            jsonb_build_array(
              'legacy_status_reset',
              legacy_anomaly.id,
              legacy_anomaly.status,
              'open'
            )::text,
            'UTF8'
          ),
          'sha256'
        ),
        'hex'
      ),
      'system:migration-007',
      'legacy_status_reset',
      migration_reason
    );
  END LOOP;
END;
$$;

ALTER TABLE anomalies
  ADD CONSTRAINT anomalies_status_check
  CHECK (status IN ('open', 'reviewed', 'escalated'));

CREATE OR REPLACE FUNCTION enforce_reviewer_anomaly_transition()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF current_setting('kpfas.reviewer_action', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Anomaly status changes require an authenticated reviewer action'
        USING ERRCODE = '42501';
    END IF;

    IF NOT (
      (OLD.status = 'open' AND NEW.status = 'reviewed')
      OR (OLD.status = 'reviewed' AND NEW.status = 'escalated')
    ) THEN
      RAISE EXCEPTION 'Invalid anomaly status transition: % to %', OLD.status, NEW.status
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_anomalies_reviewer_transition
  BEFORE UPDATE OF status ON anomalies
  FOR EACH ROW
  EXECUTE FUNCTION enforce_reviewer_anomaly_transition();
