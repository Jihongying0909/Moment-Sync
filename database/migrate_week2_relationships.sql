-- Existing older V2 databases only: run once when friend_request has no pending-pair constraint.
-- Fresh databases and V1 -> current schema.sql upgrades already include these generated columns.
-- Duplicate unordered PENDING pairs make this ALTER fail; no requests or history are deleted/rewritten.
-- Diagnose before migration with:
-- SELECT LEAST(sender_id,receiver_id), GREATEST(sender_id,receiver_id), COUNT(*)
-- FROM friend_request WHERE status='PENDING'
-- GROUP BY LEAST(sender_id,receiver_id), GREATEST(sender_id,receiver_id) HAVING COUNT(*)>1;
ALTER TABLE friend_request
  ADD COLUMN pending_low BIGINT GENERATED ALWAYS AS (CASE WHEN status='PENDING' THEN LEAST(sender_id,receiver_id) ELSE NULL END),
  ADD COLUMN pending_high BIGINT GENERATED ALWAYS AS (CASE WHEN status='PENDING' THEN GREATEST(sender_id,receiver_id) ELSE NULL END),
  ADD CONSTRAINT uk_friend_request_pending_pair UNIQUE (pending_low,pending_high);
