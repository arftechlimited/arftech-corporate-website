-- Correct the legacy state-pair uniqueness constraint left behind by migration 0065.
-- Migration 0051 generated this exact constraint name; 0065 attempted to drop
-- a different name, leaving it in place and blocking multiple LGA-specific rates.
-- The LGA-aware expression index created by 0065 remains the canonical uniqueness rule.
BEGIN;

ALTER TABLE public.store_delivery_state_rates
  DROP CONSTRAINT IF EXISTS store_delivery_state_rates_dispatch_state_destination_state_key;

COMMIT;
