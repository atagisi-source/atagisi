-- Disable the legacy all-workspace reset path, including calls from cached/older clients.
-- Existing state is left untouched; ordinary collection edits and backup imports remain available.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.rehber_prevent_bulk_workspace_reset()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_keys text[] := ARRAY[
    'models','items','purchaseInvoices','purchaseInvoiceFunding','pendingPurchases',
    'sales','returns','payments','customers','suppliers','supplierPayments','supplierCredits',
    'vehicles','services','products','inventoryMovements','workOrders','appointments',
    'warrantyCases','scrapBatteries','scrapDeposits','scrapMovements','scrapPriceLists',
    'cashAccounts','cashMovements','companyCards','companyCardCharges','companyCardPayments',
    'expenses','fixedAssets','partnerAccounts','partnerExpenses','partnerPayments',
    'departmentClosures','marketReports'
  ];
BEGIN
  IF TG_OP = 'UPDATE'
    AND EXISTS (
      SELECT 1
      FROM pg_catalog.unnest(v_keys) AS collection(key)
      WHERE CASE
        WHEN pg_catalog.jsonb_typeof(coalesce(OLD.state->collection.key, '[]'::jsonb)) = 'array'
          THEN pg_catalog.jsonb_array_length(coalesce(OLD.state->collection.key, '[]'::jsonb))
        ELSE 0
      END > 0
    )
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.unnest(v_keys) AS collection(key)
      WHERE CASE
        WHEN pg_catalog.jsonb_typeof(coalesce(NEW.state->collection.key, '[]'::jsonb)) = 'array'
          THEN pg_catalog.jsonb_array_length(coalesce(NEW.state->collection.key, '[]'::jsonb))
        ELSE 0
      END > 0
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'Toplu kayıt sıfırlama kapalıdır. Kayıtlar korunmuştur.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.rehber_prevent_bulk_workspace_reset() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_rehber_prevent_bulk_workspace_reset ON public.rehber_workspace_state;
CREATE TRIGGER trg_rehber_prevent_bulk_workspace_reset
  BEFORE UPDATE OF state ON public.rehber_workspace_state
  FOR EACH ROW EXECUTE FUNCTION public.rehber_prevent_bulk_workspace_reset();

COMMIT;
