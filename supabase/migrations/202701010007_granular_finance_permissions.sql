-- Granular optional finance permissions, server-side projection and write guards.
-- Existing custom staff remain opted out unless an administrator explicitly saves a new feature flag.
-- Forward-only: no workspace data, employee assignments, payments or balances are backfilled.
BEGIN;

-- Keep the existing role/legacy permission behavior, then add only explicitly selected feature flags.
ALTER FUNCTION public.rehber_effective_permissions(public.member_role,jsonb)
  RENAME TO rehber_effective_permissions_v115;
CREATE FUNCTION public.rehber_effective_permissions(p_role public.member_role,p_overrides jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_base jsonb:=public.rehber_effective_permissions_v115(p_role,p_overrides);
  v_result jsonb;
  v_spec record;
  v_required text;
  v_enabled boolean;
BEGIN
  IF p_role='admin' THEN
    RETURN v_base||jsonb_build_object('cash.statement.view',true,'cash.calendar.view',true,
      'cash.transfer.view',true,'cash.transfer.create',true,'cash.transfer.undo',true,
      'cash.funding.view',true,'cash.funding.create',true,'cash.funding.edit',true,'cash.funding.undo',true,
      'cash.partners.view',true,'cash.partners.create',true,'cash.partners.edit',true,'cash.partners.undo',true,
      'cash.companyCards.view',true,'cash.companyCards.create',true,'cash.companyCards.edit',true,'cash.companyCards.undo',true,
      'reports.revenue.view',true,'reports.profit.view',true);
  END IF;
  v_result:=v_base;
  FOR v_spec IN SELECT * FROM (VALUES
    ('cash.statement.view',ARRAY['cash.view']::text[]),('cash.calendar.view',ARRAY['cash.view']::text[]),
    ('cash.transfer.view',ARRAY['cash.view']::text[]),
    ('cash.transfer.create',ARRAY['cash.view','cash.statement.view','cash.transfer.view','cash.create','cash.edit']::text[]),
    ('cash.transfer.undo',ARRAY['cash.view','cash.statement.view','cash.transfer.view','cash.undo','cash.create']::text[]),
    ('cash.funding.view',ARRAY['cash.view','inventory.view','suppliers.view']::text[]),
    ('cash.funding.create',ARRAY['cash.view','cash.funding.view','inventory.view','suppliers.view','cash.create','inventory.edit','suppliers.create']::text[]),
    ('cash.funding.edit',ARRAY['cash.view','cash.funding.view','inventory.view','suppliers.view','cash.edit','inventory.edit','suppliers.edit']::text[]),
    ('cash.funding.undo',ARRAY['cash.view','cash.funding.view','inventory.view','suppliers.view','cash.undo','inventory.undo','suppliers.undo']::text[]),
    ('cash.partners.view',ARRAY['cash.view']::text[]),
    ('cash.partners.create',ARRAY['cash.view','cash.partners.view','cash.create']::text[]),
    ('cash.partners.edit',ARRAY['cash.view','cash.partners.view','cash.edit']::text[]),
    ('cash.partners.undo',ARRAY['cash.view','cash.partners.view','cash.undo','cash.create']::text[]),
    ('cash.companyCards.view',ARRAY['cash.view']::text[]),
    ('cash.companyCards.create',ARRAY['cash.view','cash.companyCards.view','cash.create','cash.edit']::text[]),
    ('cash.companyCards.edit',ARRAY['cash.view','cash.companyCards.view','cash.edit']::text[]),
    ('cash.companyCards.undo',ARRAY['cash.view','cash.companyCards.view','cash.undo','cash.create']::text[]),
    ('reports.revenue.view',ARRAY['reports.view']::text[]),('reports.profit.view',ARRAY['reports.view']::text[])
  ) AS rules(feature,requirements) LOOP
    v_enabled:=coalesce(p_overrides->v_spec.feature='true'::jsonb,false);
    FOREACH v_required IN ARRAY v_spec.requirements LOOP
      IF NOT coalesce(v_result->v_required='true'::jsonb,false) THEN v_enabled:=false; EXIT; END IF;
    END LOOP;
    v_result:=v_result||jsonb_build_object(v_spec.feature,v_enabled);
  END LOOP;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_effective_permissions(public.member_role,jsonb) FROM public,anon,authenticated;

-- Personal and company-card payment reversals need their dedicated undo flag as well as existing cash.undo validation.
ALTER FUNCTION public.rehber_new_reversal_authorized(jsonb,jsonb,jsonb,public.member_role,jsonb)
  RENAME TO rehber_new_reversal_authorized_v115;
CREATE FUNCTION public.rehber_new_reversal_authorized(p_reversal jsonb,p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_type text:=p_reversal->>'type'; v_feature text;
BEGIN
  v_feature:=CASE v_type WHEN 'personal_payment' THEN 'cash.partners.undo' WHEN 'company_card_payment' THEN 'cash.companyCards.undo' WHEN 'cash_transfer' THEN 'cash.transfer.undo' ELSE NULL END;
  IF p_role<>'admin' AND v_feature IS NOT NULL AND NOT coalesce((p_permissions->v_feature)='true'::jsonb,false) THEN RETURN false; END IF;
  RETURN public.rehber_new_reversal_authorized_v115(p_reversal,p_old_state,p_new_state,p_role,p_permissions);
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_new_reversal_authorized(jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;

-- Existing read projection is retained, then private feature collections are removed or reduced.
ALTER FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role)
  RENAME TO rehber_permission_view_v115;
CREATE FUNCTION public.rehber_permission_view(p_state jsonb,p_permissions jsonb,p_role public.member_role)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_base_permissions jsonb:=p_permissions;
  v_state jsonb;
  v_rows jsonb;
BEGIN
  IF p_role='admin' THEN RETURN public.rehber_permission_view_v115(p_state,p_permissions,p_role); END IF;
  IF coalesce((p_permissions->'reports.revenue.view')='true'::jsonb,false)
      OR coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN
    -- Pull report inputs inside the trusted projection, then expose only an anonymous financial subset below.
    v_base_permissions:=v_base_permissions||jsonb_build_object('cash.view',true,'sales.view',true,'customers.view',true,
      'services.view',true,'workorders.view',true,'scrap.view',true);
  END IF;
  v_state:=public.rehber_permission_view_v115(p_state,v_base_permissions,p_role);

  IF coalesce((p_permissions->'reports.revenue.view')='true'::jsonb,false)
      OR coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN
    IF NOT coalesce((p_permissions->'sales.view')='true'::jsonb,false)
        OR NOT coalesce((p_permissions->'customers.view')='true'::jsonb,false) THEN
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id',sale.value->'id','itemId',sale.value->'itemId','date',sale.value->'date','price',sale.value->'price',
        'catalogTotal',sale.value->'catalogTotal','vatRate',sale.value->'vatRate',
        'costSnapshot',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN sale.value->'costSnapshot' END,
        'purchaseVatRateSnapshot',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN sale.value->'purchaseVatRateSnapshot' END,
        'invoiceCostSnapshot',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN sale.value->'invoiceCostSnapshot' END,
        'weightedAverageCostSnapshot',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN sale.value->'weightedAverageCostSnapshot' END,
        'managementCostSnapshot',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN sale.value->'managementCostSnapshot' END,
        'productLines',coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'productId',line.value->'productId','name',line.value->'name','quantity',line.value->'quantity',
          'total',line.value->'total','unitPrice',line.value->'unitPrice',
          'unitCost',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN line.value->'unitCost' END,
          'costTotal',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN line.value->'costTotal' END,
          'vatRate',line.value->'vatRate',
          'purchaseVatRate',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN line.value->'purchaseVatRate' END
        )) ORDER BY line.ordinality) FROM jsonb_array_elements(coalesce(sale.value->'productLines','[]'::jsonb)) WITH ORDINALITY AS line(value,ordinality)),'[]'::jsonb)
      )) ORDER BY sale.ordinality),'[]'::jsonb) INTO v_rows
      FROM jsonb_array_elements(coalesce(v_state->'sales','[]'::jsonb)) WITH ORDINALITY AS sale(value,ordinality);
      v_state:=jsonb_set(v_state,'{sales}',v_rows,true);
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.value->'id','saleId',r.value->'saleId','date',r.value->'date','amount',r.value->'amount') ORDER BY r.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'returns','[]'::jsonb)) WITH ORDINALITY AS r(value,ordinality);
      v_state:=jsonb_set(v_state,'{returns}',v_rows,true);
    END IF;
    IF NOT coalesce((p_permissions->'customers.view')='true'::jsonb,false) THEN
      v_state:=jsonb_set(v_state,'{customers}','[]'::jsonb,true);
      SELECT coalesce(jsonb_agg(jsonb_build_object('date',payment.value->'date','type',payment.value->'type','method',payment.value->'method','amount',payment.value->'amount') ORDER BY payment.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'payments','[]'::jsonb)) WITH ORDINALITY AS payment(value,ordinality);
      v_state:=jsonb_set(v_state,'{payments}',v_rows,true);
    END IF;
    IF NOT coalesce((p_permissions->'services.view')='true'::jsonb,false) THEN
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',service.value->'id','date',service.value->'date','stage',service.value->'stage',
        'billingMode',service.value->'billingMode','roadFee',service.value->'roadFee','serviceFee',service.value->'serviceFee','revenueVatRate',service.value->'revenueVatRate',
        'fuelCost',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN service.value->'fuelCost' END,
        'otherCost',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN service.value->'otherCost' END,
        'fuelVatRate',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN service.value->'fuelVatRate' END,
        'otherVatRate',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN service.value->'otherVatRate' END)) ORDER BY service.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'services','[]'::jsonb)) WITH ORDINALITY AS service(value,ordinality);
      v_state:=jsonb_set(v_state,'{services}',v_rows,true);
    END IF;
    IF NOT coalesce((p_permissions->'workorders.view')='true'::jsonb,false) THEN
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',work.value->'id','date',work.value->'date','completedAt',work.value->'completedAt','stage',work.value->'stage',
        'laborPrice',work.value->'laborPrice','laborVatRate',work.value->'laborVatRate',
        'laborCost',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN work.value->'laborCost' END,
        'laborCostVatRate',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN work.value->'laborCostVatRate' END,
        'laborPurchaseVatRate',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN work.value->'laborPurchaseVatRate' END,
        'lines',coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('productId',line.value->'productId','quantity',line.value->'quantity','unitPrice',line.value->'unitPrice',
          'unitCost',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN line.value->'unitCost' END,
          'vatRate',line.value->'vatRate','purchaseVatRate',CASE WHEN coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN line.value->'purchaseVatRate' END)) ORDER BY line.ordinality)
          FROM jsonb_array_elements(coalesce(work.value->'lines','[]'::jsonb)) WITH ORDINALITY AS line(value,ordinality)),'[]'::jsonb))) ORDER BY work.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'workOrders','[]'::jsonb)) WITH ORDINALITY AS work(value,ordinality);
      v_state:=jsonb_set(v_state,'{workOrders}',v_rows,true);
    END IF;
    IF NOT coalesce((p_permissions->'scrap.view')='true'::jsonb,false) THEN
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',scrap.value->'id','saleId',scrap.value->'saleId','date',scrap.value->'date','customerCredit',scrap.value->'customerCredit','creditTreatment',scrap.value->'creditTreatment','creditVatRate',scrap.value->'creditVatRate')) ORDER BY scrap.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'scrapBatteries','[]'::jsonb)) WITH ORDINALITY AS scrap(value,ordinality);
      v_state:=jsonb_set(v_state,'{scrapBatteries}',v_rows,true);
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',movement.value->'id','scrapId',movement.value->'scrapId','date',movement.value->'date','type',movement.value->'type','profitTreatment',movement.value->'profitTreatment','amount',movement.value->'amount','vatRate',movement.value->'vatRate')) ORDER BY movement.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'scrapMovements','[]'::jsonb)) WITH ORDINALITY AS movement(value,ordinality);
      v_state:=jsonb_set(v_state,'{scrapMovements}',v_rows,true);
    END IF;
    IF coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) AND NOT coalesce((p_permissions->'cash.view')='true'::jsonb,false) THEN
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('date',expense.value->'date','amount',expense.value->'amount','vatRate',expense.value->'vatRate','category',expense.value->'category')) ORDER BY expense.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'expenses','[]'::jsonb)) WITH ORDINALITY AS expense(value,ordinality);
      v_state:=jsonb_set(v_state,'{expenses}',v_rows,true);
      SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('purchaseDate',asset.value->'purchaseDate','amount',asset.value->'amount','vatRate',asset.value->'vatRate','category',asset.value->'category')) ORDER BY asset.ordinality),'[]'::jsonb)
        INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'fixedAssets','[]'::jsonb)) WITH ORDINALITY AS asset(value,ordinality);
      v_state:=jsonb_set(v_state,'{fixedAssets}',v_rows,true);
    ELSIF NOT coalesce((p_permissions->'cash.view')='true'::jsonb,false) THEN
      v_state:=jsonb_set(v_state,'{expenses}','[]'::jsonb,true);
      v_state:=jsonb_set(v_state,'{fixedAssets}','[]'::jsonb,true);
    END IF;
  END IF;
  IF NOT coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false) THEN
    v_state:=jsonb_set(v_state,'{partnerAccounts}','[]'::jsonb,true);
    v_state:=jsonb_set(v_state,'{partnerPayments}','[]'::jsonb,true);
    IF coalesce((p_permissions->'reports.profit.view')='true'::jsonb,false) THEN
      -- Profit reports need cost inputs, not employee identity, invoice or free-text details.
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'workOrderId',e.value->'workOrderId','date',e.value->'date','amount',e.value->'amount',
        'lines',coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'category',line.value->'category','quantity',line.value->'quantity',
          'unitAmount',line.value->'unitAmount','vatRate',line.value->'vatRate'
        )) ORDER BY line.ordinality) FROM jsonb_array_elements(coalesce(e.value->'lines','[]'::jsonb)) WITH ORDINALITY AS line(value,ordinality)),'[]'::jsonb)
      ) ORDER BY e.ordinality),'[]'::jsonb) INTO v_rows
      FROM jsonb_array_elements(coalesce(v_state->'partnerExpenses','[]'::jsonb)) WITH ORDINALITY AS e(value,ordinality);
      v_state:=jsonb_set(v_state,'{partnerExpenses}',v_rows,true);
    ELSE
      v_state:=jsonb_set(v_state,'{partnerExpenses}','[]'::jsonb,true);
    END IF;
  END IF;
  IF NOT coalesce((p_permissions->'suppliers.view')='true'::jsonb,false) THEN
    v_state:=jsonb_set(v_state,'{supplierPayments}','[]'::jsonb,true);
  ELSIF NOT coalesce((p_permissions->'cash.funding.view')='true'::jsonb,false) THEN
    SELECT coalesce(jsonb_agg(payment.value ORDER BY payment.ordinality),'[]'::jsonb) INTO v_rows
    FROM jsonb_array_elements(coalesce(v_state->'supplierPayments','[]'::jsonb)) WITH ORDINALITY AS payment(value,ordinality)
    WHERE coalesce(payment.value->>'paymentMethod','') NOT IN ('invoice_funding_customer','invoice_funding_personal')
      AND coalesce(jsonb_array_length(coalesce(payment.value->'invoiceAllocations','[]'::jsonb)),0)=0;
    v_state:=jsonb_set(v_state,'{supplierPayments}',v_rows,true);
  END IF;
  IF NOT coalesce((p_permissions->'cash.companyCards.view')='true'::jsonb,false) THEN
    v_state:=jsonb_set(v_state,'{companyCards}','[]'::jsonb,true);
    v_state:=jsonb_set(v_state,'{companyCardCharges}','[]'::jsonb,true);
    v_state:=jsonb_set(v_state,'{companyCardPayments}','[]'::jsonb,true);
  END IF;
  IF NOT coalesce((p_permissions->'cash.funding.view')='true'::jsonb,false) THEN
    v_state:=jsonb_set(v_state,'{purchaseInvoiceFunding}','[]'::jsonb,true);
  ELSE
    SELECT coalesce(jsonb_agg(f.value ORDER BY f.ordinality),'[]'::jsonb) INTO v_rows
      FROM jsonb_array_elements(coalesce(v_state->'purchaseInvoiceFunding','[]'::jsonb)) WITH ORDINALITY AS f(value,ordinality)
      WHERE (f.value->>'sourceType'<>'customer_payment' OR coalesce((p_permissions->'customers.view')='true'::jsonb,false))
        AND (f.value->>'sourceType'<>'personal_funding' OR coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false))
        AND (f.value->>'sourceType'<>'supplier_payment' OR coalesce((p_permissions->'suppliers.view')='true'::jsonb,false));
    v_state:=jsonb_set(v_state,'{purchaseInvoiceFunding}',v_rows,true);
  END IF;

  -- Keep only fields needed by account pickers; calendar-only access never includes balances.
  IF coalesce((p_permissions->'cash.statement.view')='true'::jsonb,false) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.value->'id','name',a.value->'name','kind',a.value->'kind','active',a.value->'active',
      'openingBalance',coalesce(a.value->'openingBalance','0'::jsonb)) ORDER BY a.ordinality),'[]'::jsonb) INTO v_rows
      FROM jsonb_array_elements(coalesce(v_state->'cashAccounts','[]'::jsonb)) WITH ORDINALITY AS a(value,ordinality);
  ELSE
    -- A calendar-only grant must not expose account names, bank kinds, or opening balances.
    v_rows:='[]'::jsonb;
  END IF;
  v_state:=jsonb_set(v_state,'{cashAccounts}',v_rows,true);
  IF coalesce((p_permissions->'cash.statement.view')='true'::jsonb,false) THEN
    SELECT coalesce(jsonb_agg(CASE
      WHEN m.value->>'sourceType' IN ('cash_transfer','cash_transfer_reversal')
           AND NOT coalesce((p_permissions->'cash.transfer.view')='true'::jsonb,false)
        THEN jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi')
      WHEN m.value->>'sourceType' IN ('personal_payment','personal_payment_reversal')
           AND NOT coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false)
        THEN jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi')
      WHEN m.value->>'sourceType' IN ('company_card_payment','company_card_payment_reversal')
           AND NOT coalesce((p_permissions->'cash.companyCards.view')='true'::jsonb,false)
        THEN jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi')
      WHEN m.value->>'sourceType' IN ('supplier_payment','supplier_credit_receipt','supplier_credit_receipt_reversal')
           AND NOT coalesce((p_permissions->'suppliers.view')='true'::jsonb,false)
        THEN jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi')
      WHEN m.value->>'sourceType'='payment' AND NOT coalesce((p_permissions->'customers.view')='true'::jsonb,false)
        THEN jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi')
      WHEN m.value->>'sourceType' IN ('supplier_payment','supplier_credit_receipt','supplier_credit_receipt_reversal')
           AND coalesce((p_permissions->'suppliers.view')='true'::jsonb,false)
           AND NOT coalesce((p_permissions->'cash.funding.view')='true'::jsonb,false)
           AND coalesce((SELECT sp.value->>'paymentMethod' FROM jsonb_array_elements(coalesce(p_state->'supplierPayments','[]'::jsonb)) sp(value) WHERE sp.value->>'id'=m.value->>'sourceId' LIMIT 1),'') IN ('invoice_funding_customer','invoice_funding_personal','department_internal')
        THEN jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi')
      -- Unknown source types default to a generic cash row; do not expose identifiers or notes by default.
      ELSE jsonb_build_object('accountId',m.value->'accountId','date',m.value->'date','direction',m.value->'direction','amount',m.value->'amount','category','Şirket hesabı hareketi') END ORDER BY m.ordinality),'[]'::jsonb)
      INTO v_rows FROM jsonb_array_elements(coalesce(v_state->'cashMovements','[]'::jsonb)) WITH ORDINALITY AS m(value,ordinality);
  ELSIF coalesce((p_permissions->'cash.calendar.view')='true'::jsonb,false) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('date',daily.date,'direction',daily.direction,'amount',daily.amount) ORDER BY daily.date,daily.direction),'[]'::jsonb)
      INTO v_rows FROM (
        SELECT m.value->>'date' AS date,m.value->>'direction' AS direction,
          sum(round((m.value->>'amount')::numeric*100))/100 AS amount
        FROM jsonb_array_elements(coalesce(v_state->'cashMovements','[]'::jsonb)) AS m(value)
        WHERE m.value->>'sourceType' NOT IN ('cash_transfer','cash_transfer_reversal')
          AND CASE m.value->>'sourceType'
            WHEN 'payment' THEN coalesce((p_permissions->'customers.view')='true'::jsonb,false)
            WHEN 'supplier_payment' THEN coalesce((p_permissions->'suppliers.view')='true'::jsonb,false) AND (coalesce((p_permissions->'cash.funding.view')='true'::jsonb,false) OR coalesce((SELECT sp.value->>'paymentMethod' FROM jsonb_array_elements(coalesce(p_state->'supplierPayments','[]'::jsonb)) sp(value) WHERE sp.value->>'id'=m.value->>'sourceId' LIMIT 1),'') NOT IN ('invoice_funding_customer','invoice_funding_personal','department_internal'))
            WHEN 'supplier_credit_receipt' THEN coalesce((p_permissions->'suppliers.view')='true'::jsonb,false)
            WHEN 'supplier_credit_receipt_reversal' THEN coalesce((p_permissions->'suppliers.view')='true'::jsonb,false)
            WHEN 'personal_payment' THEN coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false)
            WHEN 'company_card_payment' THEN coalesce((p_permissions->'cash.companyCards.view')='true'::jsonb,false)
            WHEN 'company_card_payment_reversal' THEN coalesce((p_permissions->'cash.companyCards.view')='true'::jsonb,false)
            WHEN 'expense_payment' THEN true
            WHEN 'asset_payment' THEN true
            WHEN 'manual' THEN true
            ELSE false END
          AND m.value->>'direction' IN ('in','out') AND nullif(m.value->>'date','') IS NOT NULL
          AND nullif(m.value->>'amount','') IS NOT NULL
        GROUP BY m.value->>'date',m.value->>'direction'
      ) daily;
  ELSE
    v_rows:='[]'::jsonb;
  END IF;
  v_state:=jsonb_set(v_state,'{cashMovements}',v_rows,true);
  RETURN v_state;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role) FROM public,anon,authenticated;

-- Route sensitive collection writes through their own opt-in permission, retaining all prior invariants.
ALTER FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb)
  RENAME TO rehber_collection_operation_allowed_v115;
CREATE FUNCTION public.rehber_collection_operation_allowed(
  p_key text,p_operation text,p_old_row jsonb,p_new_row jsonb,
  p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_feature text; v_allowed boolean; v_needs_partner_view boolean:=false;
BEGIN
  IF p_key='purchaseInvoiceFunding' THEN
    v_feature:=CASE WHEN p_operation='create' THEN 'cash.funding.create'
      WHEN p_operation='edit' AND p_old_row->>'status'='active' AND p_new_row->>'status'='reversed' THEN 'cash.funding.undo'
      WHEN p_operation='undo' THEN 'cash.funding.undo' ELSE 'cash.funding.edit' END;
  ELSIF p_key='supplierPayments' AND coalesce(p_old_row->>'paymentMethod',p_new_row->>'paymentMethod','') IN ('invoice_funding_customer','invoice_funding_personal') THEN
    v_feature:=CASE WHEN p_operation='undo' OR p_operation='edit' AND p_new_row IS NULL THEN 'cash.funding.undo' ELSE 'cash.funding.create' END;
  ELSIF p_key IN ('partnerAccounts','partnerExpenses','partnerPayments') THEN
    v_feature:=CASE WHEN p_operation='create' THEN 'cash.partners.create' WHEN p_operation='undo' OR p_operation='edit' AND (p_new_row IS NULL OR p_new_row->>'status'='reversed' AND p_old_row->>'status' IS DISTINCT FROM 'reversed') THEN 'cash.partners.undo' ELSE 'cash.partners.edit' END;
  ELSIF p_key IN ('companyCards','companyCardCharges','companyCardPayments') THEN
    v_feature:=CASE WHEN p_operation='create' THEN 'cash.companyCards.create' WHEN p_operation='undo' OR p_operation='edit' AND (p_new_row IS NULL OR p_new_row->>'status'='reversed' AND p_old_row->>'status' IS DISTINCT FROM 'reversed') THEN 'cash.companyCards.undo' ELSE 'cash.companyCards.edit' END;
  ELSIF p_key='cashMovements' AND coalesce(p_old_row->>'sourceType',p_new_row->>'sourceType','') IN ('cash_transfer','cash_transfer_reversal') THEN
    v_feature:=CASE WHEN coalesce(p_new_row->>'sourceType','')='cash_transfer_reversal' OR p_operation='undo' THEN 'cash.transfer.undo' ELSE 'cash.transfer.create' END;
  ELSIF p_key='reversals' AND p_operation='create' AND p_new_row->>'type'='personal_payment' THEN
    v_feature:='cash.partners.undo';
  ELSIF p_key='reversals' AND p_operation='create' AND p_new_row->>'type'='company_card_payment' THEN
    v_feature:='cash.companyCards.undo';
  ELSIF p_key='reversals' AND p_operation='create' AND p_new_row->>'type'='cash_transfer' THEN
    v_feature:='cash.transfer.undo';
  END IF;
  IF (p_key='purchaseInvoiceFunding' AND coalesce(p_new_row->>'sourceType',p_old_row->>'sourceType','')='personal_funding')
      OR (p_key='supplierPayments' AND coalesce(p_old_row->>'paymentMethod',p_new_row->>'paymentMethod','')='invoice_funding_personal')
      THEN v_needs_partner_view:=true; END IF;
  IF p_role<>'admin' AND v_feature IS NOT NULL THEN
    v_allowed:=coalesce((p_permissions->v_feature)='true'::jsonb,false)
      AND (NOT v_needs_partner_view OR coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false));
    IF NOT v_allowed THEN RETURN false; END IF;
  END IF;
  RETURN public.rehber_collection_operation_allowed_v115(p_key,p_operation,p_old_row,p_new_row,p_old_state,p_new_state,p_role,p_permissions);
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;

create or replace function public.create_rehber_employee_invite(
  p_display_name text,p_email text,p_phone text,p_role public.member_role,p_permissions jsonb
)
returns table(invite_id uuid,invite_code text,expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_org_id uuid; v_role public.member_role; v_id uuid; v_code uuid; v_expires timestamptz;
  v_email text:=pg_catalog.lower(pg_catalog.btrim(p_email)); v_key text;
  v_keys text[]:=array['dashboard.view','inventory.view','inventory.manage','inventory.create','inventory.edit','inventory.delete','inventory.undo','quick.view','quick.manage','quick.create','sales.view','sales.manage','sales.create','sales.edit','sales.undo','customers.view','customers.manage','customers.create','customers.edit','customers.delete','suppliers.view','suppliers.manage','suppliers.create','suppliers.edit','suppliers.delete','suppliers.undo','scrap.view','scrap.manage','scrap.create','scrap.edit','scrap.undo','vehicles.view','vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete','services.view','services.manage','services.create','services.edit','services.undo','services.delete','products.view','products.manage','products.create','products.edit','products.delete','workorders.view','workorders.manage','workorders.create','workorders.edit','workorders.undo','appointments.view','appointments.manage','appointments.create','appointments.edit','appointments.delete','cash.view','cash.manage','cash.create','cash.edit','cash.delete','cash.undo','warranty.view','warranty.manage','warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit','settings.view','settings.manage','cash.statement.view','cash.calendar.view','cash.transfer.view','cash.transfer.create','cash.transfer.undo','cash.funding.view','cash.funding.create','cash.funding.edit','cash.funding.undo','cash.partners.view','cash.partners.create','cash.partners.edit','cash.partners.undo','cash.companyCards.view','cash.companyCards.create','cash.companyCards.edit','cash.companyCards.undo','reports.revenue.view','reports.profit.view'];
  v_permissions jsonb;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel davetini yalnız yönetici oluşturabilir.'; end if;
  if pg_catalog.btrim(coalesce(p_display_name,''))='' or v_email='' or pg_catalog.strpos(v_email,'@')<2 then raise exception using errcode='22023',message='Ad soyad ve geçerli e-posta adresi gerekli.'; end if;
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_phone,'')))>40 then raise exception using errcode='22023',message='Telefon numarası çok uzun.'; end if;
  if exists(select 1 from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=v_org_id and pg_catalog.lower(u.email)=v_email) then raise exception using errcode='23505',message='Bu e-posta kuruluşta zaten personel olarak kayıtlı.'; end if;
  if p_role is distinct from 'custom'::public.member_role then raise exception using errcode='22023',message='Yeni personel hesabı tek tek izinlerle oluşturulmalı.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='Personel izinleri geçerli bir nesne olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop
    if v_key<>'__manualPermissions' and (not (v_key=any(v_keys)) or jsonb_typeof(p_permissions->v_key)<>'boolean') then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if;
  end loop;
  if p_permissions ? '__manualPermissions' and (p_permissions->'__manualPermissions')<>'true'::jsonb then raise exception using errcode='22023',message='Manuel yetki işareti geçersiz.'; end if;
  v_permissions:=p_permissions||jsonb_build_object('__manualPermissions',true);
  update public.employee_invites i set revoked_at=pg_catalog.now() where i.organization_id=v_org_id and pg_catalog.lower(i.email)=v_email and i.accepted_at is null and i.revoked_at is null;
  insert into public.employee_invites(organization_id,display_name,email,phone,role,permissions,created_by)
    values(v_org_id,pg_catalog.btrim(p_display_name),v_email,pg_catalog.btrim(coalesce(p_phone,'')),p_role,v_permissions,auth.uid())
    returning id,employee_invites.invite_code,employee_invites.expires_at into v_id,v_code,v_expires;
  return query select v_id,v_code::text,v_expires;
end;
$$;

create or replace function public.update_rehber_employee_permissions(p_user_id uuid,p_permissions jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role; v_key text;
  v_keys text[]:=array['dashboard.view','inventory.view','inventory.manage','inventory.create','inventory.edit','inventory.delete','inventory.undo','quick.view','quick.manage','quick.create','sales.view','sales.manage','sales.create','sales.edit','sales.undo','customers.view','customers.manage','customers.create','customers.edit','customers.delete','suppliers.view','suppliers.manage','suppliers.create','suppliers.edit','suppliers.delete','suppliers.undo','scrap.view','scrap.manage','scrap.create','scrap.edit','scrap.undo','vehicles.view','vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete','services.view','services.manage','services.create','services.edit','services.undo','services.delete','products.view','products.manage','products.create','products.edit','products.delete','workorders.view','workorders.manage','workorders.create','workorders.edit','workorders.undo','appointments.view','appointments.manage','appointments.create','appointments.edit','appointments.delete','cash.view','cash.manage','cash.create','cash.edit','cash.delete','cash.undo','warranty.view','warranty.manage','warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit','settings.view','settings.manage','cash.statement.view','cash.calendar.view','cash.transfer.view','cash.transfer.create','cash.transfer.undo','cash.funding.view','cash.funding.create','cash.funding.edit','cash.funding.undo','cash.partners.view','cash.partners.create','cash.partners.edit','cash.partners.undo','cash.companyCards.view','cash.companyCards.create','cash.companyCards.edit','cash.companyCards.undo','reports.revenue.view','reports.profit.view'];
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel yetkilerini yalnız yönetici değiştirebilir.'; end if;
  if p_user_id=auth.uid() then raise exception using errcode='22023',message='Kendi yönetici yetkilerinizi bu ekrandan değiştiremezsiniz.'; end if;
  select m.role into v_target_role from public.organization_members m where m.organization_id=v_org_id and m.user_id=p_user_id for update;
  if not found then raise exception using errcode='P0002',message='Personel bulunamadı.'; end if;
  if v_target_role='admin' then raise exception using errcode='22023',message='Yönetici hesabında tüm izinler açıktır.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='İzinler geçerli JSON nesnesi olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop if v_key<>'__manualPermissions' and (not (v_key=any(v_keys)) or jsonb_typeof(p_permissions->v_key)<>'boolean') then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if; end loop;
  if p_permissions ? '__manualPermissions' and (p_permissions->'__manualPermissions')<>'true'::jsonb then raise exception using errcode='22023',message='Manuel yetki işareti geçersiz.'; end if;
  update public.organization_members m set role='custom',permissions=p_permissions||jsonb_build_object('__manualPermissions',true) where m.organization_id=v_org_id and m.user_id=p_user_id;
end;
$$;

create or replace function public.update_rehber_invite_permissions(p_invite_id uuid,p_permissions jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role; v_key text;
  v_keys text[]:=array['dashboard.view','inventory.view','inventory.manage','inventory.create','inventory.edit','inventory.delete','inventory.undo','quick.view','quick.manage','quick.create','sales.view','sales.manage','sales.create','sales.edit','sales.undo','customers.view','customers.manage','customers.create','customers.edit','customers.delete','suppliers.view','suppliers.manage','suppliers.create','suppliers.edit','suppliers.delete','suppliers.undo','scrap.view','scrap.manage','scrap.create','scrap.edit','scrap.undo','vehicles.view','vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete','services.view','services.manage','services.create','services.edit','services.undo','services.delete','products.view','products.manage','products.create','products.edit','products.delete','workorders.view','workorders.manage','workorders.create','workorders.edit','workorders.undo','appointments.view','appointments.manage','appointments.create','appointments.edit','appointments.delete','cash.view','cash.manage','cash.create','cash.edit','cash.delete','cash.undo','warranty.view','warranty.manage','warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit','settings.view','settings.manage','cash.statement.view','cash.calendar.view','cash.transfer.view','cash.transfer.create','cash.transfer.undo','cash.funding.view','cash.funding.create','cash.funding.edit','cash.funding.undo','cash.partners.view','cash.partners.create','cash.partners.edit','cash.partners.undo','cash.companyCards.view','cash.companyCards.create','cash.companyCards.edit','cash.companyCards.undo','reports.revenue.view','reports.profit.view'];
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Davet izinlerini yalnız yönetici değiştirebilir.'; end if;
  select i.role into v_target_role from public.employee_invites i where i.id=p_invite_id and i.organization_id=v_org_id and i.accepted_at is null and i.revoked_at is null and i.expires_at>pg_catalog.now() for update;
  if not found then raise exception using errcode='P0002',message='Bekleyen davet bulunamadı.'; end if;
  if v_target_role='admin' then raise exception using errcode='22023',message='Yönetici davetinde tüm izinler açıktır.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='İzinler geçerli JSON nesnesi olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop if v_key<>'__manualPermissions' and (not (v_key=any(v_keys)) or jsonb_typeof(p_permissions->v_key)<>'boolean') then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if; end loop;
  if p_permissions ? '__manualPermissions' and (p_permissions->'__manualPermissions')<>'true'::jsonb then raise exception using errcode='22023',message='Manuel yetki işareti geçersiz.'; end if;
  update public.employee_invites i set role='custom',permissions=p_permissions||jsonb_build_object('__manualPermissions',true) where i.id=p_invite_id and i.organization_id=v_org_id;
end;
$$;

COMMIT;
