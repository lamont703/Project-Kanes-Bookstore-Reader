-- Undo for migration 20261231000003_ghl_email_stats.sql (docs/email-numbers-plan.md, section 3).
-- Loses the stored numbers and any Include / Leave out choices.
drop table if exists public.ghl_email_stats;
