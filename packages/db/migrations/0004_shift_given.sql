-- A shift may be given to another person or another job of its company until a clock-in
-- locks it; from then both are fixed, with its day and its start. Its company never changes.
-- The function is the baseline's with its first check split in two; no row is rewritten.
SET LOCAL lock_timeout = '3s';--> statement-breakpoint
CREATE OR REPLACE FUNCTION check_shift_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  ev record;
  clocked_in time;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.locked_at IS NOT NULL THEN
      RAISE EXCEPTION USING
        ERRCODE = 'integrity_constraint_violation',
        MESSAGE = 'shifts: a shift locked by a clock-in is never removed',
        CONSTRAINT = 'shifts_locked';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.company_id <> OLD.company_id THEN
    RAISE EXCEPTION USING
      ERRCODE = 'integrity_constraint_violation',
      MESSAGE = 'shifts: a shift''s company never changes',
      CONSTRAINT = 'shifts_identity';
  END IF;
  IF OLD.locked_at IS NOT NULL
     AND (NEW.user_id <> OLD.user_id OR NEW.job_id <> OLD.job_id) THEN
    RAISE EXCEPTION USING
      ERRCODE = 'integrity_constraint_violation',
      MESSAGE = 'shifts: a shift locked by a clock-in keeps its person and its job',
      CONSTRAINT = 'shifts_locked';
  END IF;
  -- The clock-in that holds the lock has been voided: the lock comes off, or passes to a
  -- clock-in of the same person on the same job that is not voided, is no correction and
  -- locks no other shift, the day, the times and the lock's moment left as they are.
  -- Nothing else frees a locked shift.
  IF OLD.locked_at IS NOT NULL
     AND NEW.locked_by_event_id IS DISTINCT FROM OLD.locked_by_event_id
     AND EXISTS (SELECT 1 FROM entries v
                 WHERE v.type = 'voided' AND v.voids_event_id = OLD.locked_by_event_id) THEN
    IF NEW.work_date <> OLD.work_date OR NEW.expected_start <> OLD.expected_start
       OR NEW.expected_end <> OLD.expected_end THEN
      RAISE EXCEPTION USING
        ERRCODE = 'integrity_constraint_violation',
        MESSAGE = 'shifts: a shift whose lock passes keeps its day and its times',
        CONSTRAINT = 'shifts_locked';
    END IF;
    IF NEW.locked_by_event_id IS NULL THEN
      RETURN NEW;
    END IF;
    SELECT e.type, e.worker_id, e.job_id, e.corrects_event_id INTO ev
      FROM entries e
      WHERE e.id = NEW.locked_by_event_id;
    IF NOT FOUND OR ev.type <> 'started' OR ev.worker_id <> NEW.user_id
       OR ev.job_id <> NEW.job_id OR ev.corrects_event_id IS NOT NULL
       OR NEW.locked_at IS DISTINCT FROM OLD.locked_at
       OR EXISTS (SELECT 1 FROM shifts o
                  WHERE o.locked_by_event_id = NEW.locked_by_event_id AND o.id <> NEW.id)
       OR EXISTS (SELECT 1 FROM entries v
                  WHERE v.type = 'voided' AND v.voids_event_id = NEW.locked_by_event_id) THEN
      RAISE EXCEPTION USING
        ERRCODE = 'integrity_constraint_violation',
        MESSAGE = 'shifts: a lock passes only to a standing clock-in of the shift''s own person and job that is no correction and locks no other shift',
        CONSTRAINT = 'shifts_locked';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.locked_at IS NOT NULL THEN
    IF NEW.work_date <> OLD.work_date OR NEW.expected_start <> OLD.expected_start
       OR NEW.expected_end > OLD.expected_end
       OR NEW.locked_at IS DISTINCT FROM OLD.locked_at
       OR NEW.locked_by_event_id IS DISTINCT FROM OLD.locked_by_event_id THEN
      RAISE EXCEPTION USING
        ERRCODE = 'integrity_constraint_violation',
        MESSAGE = 'shifts: a shift locked by a clock-in keeps its day, its start and its lock, and its end only moves earlier',
        CONSTRAINT = 'shifts_locked';
    END IF;
    IF NEW.expected_end < OLD.expected_end THEN
      -- The clock-in's minute, seconds dropped and never rounded up, as the API places it.
      SELECT date_trunc('minute', e.client_timestamp AT TIME ZONE c.timezone)::time
        INTO clocked_in
        FROM entries e
        JOIN companies c ON c.id = e.company_id
        WHERE e.id = OLD.locked_by_event_id;
      IF NOT FOUND OR NEW.expected_end <= clocked_in THEN
        RAISE EXCEPTION USING
          ERRCODE = 'integrity_constraint_violation',
          MESSAGE = 'shifts: a shift locked by a clock-in ends after that clock-in',
          CONSTRAINT = 'shifts_locked_end';
      END IF;
    END IF;
  ELSIF NEW.locked_at IS NOT NULL THEN
    SELECT e.type, e.worker_id, e.job_id INTO ev FROM entries e
      WHERE e.id = NEW.locked_by_event_id;
    IF NOT FOUND OR ev.type <> 'started' OR ev.worker_id <> NEW.user_id
       OR ev.job_id <> NEW.job_id THEN
      RAISE EXCEPTION USING
        ERRCODE = 'integrity_constraint_violation',
        MESSAGE = 'shifts: a shift is locked by a clock-in of its own person on its own job',
        CONSTRAINT = 'shifts_lock_event';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
