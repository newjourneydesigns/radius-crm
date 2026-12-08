-- Indexes for query paths found in the December 2026 query review.
--
-- Every statement is IF NOT EXISTS: some of these tables were created outside
-- this migrations folder, so production may already have an equivalent index.
-- Before running, check what exists with:
--
--   select tablename, indexname, indexdef from pg_indexes
--   where tablename in ('circle_meeting_attendees', 'circle_leader_notification_deliveries',
--                       'card_checklist_groups', 'circle_event_summaries', 'circle_meeting_occurrences')
--   order by tablename, indexname;
--
-- and skip any statement whose column is already the leading column of an
-- index there. Plain CREATE INDEX briefly blocks writes to each table while it
-- builds; at Radius's size that is seconds. Run outside the hourly sync (:30).

-- Attendee rows are deleted and read by occurrence on every attendance sync,
-- by the AI circle summary, and by the cascade when an occurrence is deleted.
CREATE INDEX IF NOT EXISTS circle_meeting_attendees_occurrence_idx
  ON circle_meeting_attendees (occurrence_id);

-- The ON DELETE CASCADE foreign keys from inbox recipients and messages need a
-- plain index. The existing unique index is partial on notification_type, which
-- the cascade's lookup cannot use, so every recipient delete scanned the whole
-- table (it grows every 5 minutes from summary reminders).
CREATE INDEX IF NOT EXISTS clnd_inbox_recipient_fk_idx
  ON circle_leader_notification_deliveries (inbox_recipient_id)
  WHERE inbox_recipient_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS clnd_message_fk_idx
  ON circle_leader_notification_deliveries (message_id)
  WHERE message_id IS NOT NULL;

-- Read by card id on every board load; created with no index.
CREATE INDEX IF NOT EXISTS card_checklist_groups_card_idx
  ON card_checklist_groups (card_id);

-- Week-range reads across all circles (Event Summary Tracker, CCB reconcile).
-- The existing indexes lead with leader_id or status, so they can't serve a
-- date range on its own.
CREATE INDEX IF NOT EXISTS circle_event_summaries_occurrence_idx
  ON circle_event_summaries (occurrence);

CREATE INDEX IF NOT EXISTS circle_meeting_occurrences_meeting_date_idx
  ON circle_meeting_occurrences (meeting_date);
