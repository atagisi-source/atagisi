-- V109: validate structured repayment schedules attached to existing personal funding.
-- A plan is an allocation view only; it does not create debt, expense, supplier payment,
-- income, tax, inventory or cash. Cash leaves only with its linked actual partner payment.
-- Forward-only and prepared for isolated staging validation; not applied to production.
BEGIN;

CREATE OR REPLACE FUNCTION public.rehber_validate_partner_repayment_plan_invariants()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_partner jsonb; v_plan jsonb; v_funding jsonb; v_installment jsonb;
  v_payment jsonb; v_allocation jsonb; v_cash_account jsonb;
  v_partner_id text; v_plan_id text; v_funding_id text; v_installment_id text;
  v_count integer; v_total numeric; v_paid numeric; v_amount numeric; v_date text;
BEGIN
  IF jsonb_typeof(coalesce(NEW.state->'partnerAccounts','[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(NEW.state->'purchaseInvoiceFunding','[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(NEW.state->'partnerPayments','[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(NEW.state->'cashAccounts','[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(NEW.state->'cashMovements','[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION USING errcode='22023', message='Kişi taksit planı için finans kayıt kümeleri JSON dizisi olmalı.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') a(account)
    WHERE a.account ? 'repaymentPlans' AND jsonb_typeof(a.account->'repaymentPlans') <> 'array'
  ) THEN RAISE EXCEPTION USING errcode='22023', message='Şahsi finansman taksit planları liste olmalı.'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') a(account)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.account->'repaymentPlans','[]'::jsonb)) p(plan)
    GROUP BY p.plan->>'id' HAVING nullif(p.plan->>'id','') IS NULL OR count(*)>1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Şahsi finansman plan kimliği boş veya yineleniyor.'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') a(account)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.account->'repaymentPlans','[]'::jsonb)) p(plan)
    WHERE coalesce(p.plan->>'status','active')='active'
    GROUP BY p.plan->>'fundingId' HAVING nullif(p.plan->>'fundingId','') IS NULL OR count(*)>1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Bir kişisel finansman kaydına tek aktif taksit planı bağlanabilir.'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') a(account)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.account->'repaymentPlans','[]'::jsonb)) p(plan)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.plan->'installments','[]'::jsonb)) i(installment)
    GROUP BY i.installment->>'id' HAVING nullif(i.installment->>'id','') IS NULL OR count(*)>1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Kişi finansman taksit kimliği boş veya yineleniyor.'; END IF;

  FOR v_partner IN SELECT value FROM jsonb_array_elements(NEW.state->'partnerAccounts') LOOP
    v_partner_id := v_partner->>'id';
    FOR v_plan IN SELECT value FROM jsonb_array_elements(coalesce(v_partner->'repaymentPlans','[]'::jsonb)) LOOP
      v_plan_id := v_plan->>'id'; v_funding_id := v_plan->>'fundingId';
      IF nullif(v_partner_id,'') IS NULL OR nullif(v_plan_id,'') IS NULL
         OR v_plan->>'partnerId' IS DISTINCT FROM v_partner_id
         OR coalesce(v_plan->>'status','') NOT IN ('active','reversed')
         OR coalesce(v_plan->>'amountCents','') !~ '^[0-9]+$'
         OR (v_plan->>'amountCents')::numeric <= 0
         OR coalesce(v_plan->>'installmentCount','') !~ '^[0-9]{1,2}$'
         OR (v_plan->>'installmentCount')::integer NOT BETWEEN 1 AND 36 THEN
        RAISE EXCEPTION USING errcode='22023', message='Şahsi finansman planı kimliği, sahibi, tutarı veya taksit sayısı geçersiz.';
      END IF;
      SELECT value INTO v_funding FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding')
        WHERE value->>'id'=v_funding_id AND value->>'sourceType'='personal_funding' LIMIT 1;
      IF v_funding IS NULL OR v_funding->>'partnerId' IS DISTINCT FROM v_partner_id
         OR v_funding->>'amountCents' IS DISTINCT FROM v_plan->>'amountCents'
         OR coalesce(v_funding->>'status','active') NOT IN ('active','reversed')
         OR (v_plan->>'status'='active' AND coalesce(v_funding->>'status','active')<>'active') THEN
        RAISE EXCEPTION USING errcode='23503', message='Taksit planı aynı kişiye ait mevcut kişisel finansman kaydına bağlı olmalı.';
      END IF;
      IF coalesce(v_funding->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$'
         OR round((v_funding->>'amount')::numeric*100)<>(v_funding->>'amountCents')::numeric
         OR coalesce(v_funding->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         OR NOT pg_input_is_valid(v_funding->>'date','date')
         OR v_plan->>'sourceDate' IS DISTINCT FROM v_funding->>'date' THEN
        RAISE EXCEPTION USING errcode='23514', message='Plan kaynağının gerçek finansman tutarı veya tarihiyle bağı uyuşmuyor.';
      END IF;
      IF jsonb_typeof(v_plan->'installments') IS DISTINCT FROM 'array'
         OR jsonb_array_length(coalesce(v_plan->'installments','[]'::jsonb))<>(v_plan->>'installmentCount')::integer THEN
        RAISE EXCEPTION USING errcode='22023', message='Plan taksit adedi ile taksit listesi uyuşmalı.';
      END IF;
      v_total := 0;
      FOR v_installment IN SELECT value FROM jsonb_array_elements(v_plan->'installments') LOOP
        IF coalesce(v_installment->>'number','') !~ '^[0-9]{1,2}$'
           OR (v_installment->>'number')::integer < 1
           OR (v_installment->>'number')::integer > (v_plan->>'installmentCount')::integer
           OR coalesce(v_installment->>'amountCents','') !~ '^[0-9]+$'
           OR (v_installment->>'amountCents')::numeric <= 0 THEN
          RAISE EXCEPTION USING errcode='22023', message='Taksit sırası veya kuruş tutarı geçersiz.';
        END IF;
        v_date := nullif(v_installment->>'dueDate','');
        IF v_date IS NOT NULL AND (v_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
           OR NOT pg_input_is_valid(v_date,'date') OR v_date < v_plan->>'sourceDate') THEN
          RAISE EXCEPTION USING errcode='22023', message='Taksit vadesi geçerli olmalı ve finansman tarihinden önce olamaz.';
        END IF;
        v_total := v_total + (v_installment->>'amountCents')::numeric;
      END LOOP;
      IF v_total<>(v_plan->>'amountCents')::numeric THEN
        RAISE EXCEPTION USING errcode='23514', message='Taksit kuruş toplamı mevcut kişisel finansman tutarına eşit olmalı.';
      END IF;
      IF v_plan->>'status'='reversed' AND nullif(btrim(v_plan->>'reversalReason'),'') IS NULL THEN
        RAISE EXCEPTION USING errcode='23514', message='Geri alınan kişi taksit planında gerekçe bulunmalı.';
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerPayments') p(payment)
    WHERE nullif(p.payment->>'repaymentPlanId','') IS NOT NULL
    GROUP BY p.payment->>'id' HAVING nullif(p.payment->>'id','') IS NULL OR count(*)>1
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerPayments') p(payment)
    WHERE nullif(p.payment->>'repaymentPlanId','') IS NOT NULL
    GROUP BY p.payment->>'requestKey' HAVING nullif(p.payment->>'requestKey','') IS NULL OR count(*)>1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Fiilî taksit ödemesi kimliği veya tekil anahtarı boş ya da yineleniyor.'; END IF;

  FOR v_payment IN SELECT value FROM jsonb_array_elements(NEW.state->'partnerPayments')
    WHERE nullif(value->>'repaymentPlanId','') IS NOT NULL LOOP
    v_plan_id := v_payment->>'repaymentPlanId'; v_plan := NULL; v_partner_id := NULL;
    SELECT p.plan, a.account->>'id' INTO v_plan,v_partner_id
      FROM jsonb_array_elements(NEW.state->'partnerAccounts') a(account)
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.account->'repaymentPlans','[]'::jsonb)) p(plan)
      WHERE p.plan->>'id'=v_plan_id LIMIT 1;
    IF v_plan IS NULL OR v_plan->>'status'<>'active' OR v_payment->>'partnerId' IS DISTINCT FROM v_partner_id
       OR coalesce(v_payment->>'requestKey','')='' OR coalesce(v_payment->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$'
       OR (v_payment->>'amount')::numeric<=0 THEN
      RAISE EXCEPTION USING errcode='23503', message='Taksit ödemesi aynı kişiye ait etkin plana ve geçerli tutara bağlı olmalı.';
    END IF;
    v_date := coalesce(v_payment->>'date','');
    IF v_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR NOT pg_input_is_valid(v_date,'date')
       OR v_date < v_plan->>'sourceDate' THEN
      RAISE EXCEPTION USING errcode='22023', message='Fiilî taksit ödeme tarihi geçerli olmalı ve finansman tarihinden önce olamaz.';
    END IF;
    SELECT value INTO v_cash_account FROM jsonb_array_elements(NEW.state->'cashAccounts')
      WHERE value->>'id'=v_payment->>'accountId' AND value->>'active' IS DISTINCT FROM 'false' LIMIT 1;
    IF v_cash_account IS NULL THEN RAISE EXCEPTION USING errcode='23503', message='Fiilî taksit ödemesi etkin kasa veya banka hesabına bağlı olmalı.'; END IF;
    IF jsonb_typeof(v_payment->'planAllocations') IS DISTINCT FROM 'array'
       OR jsonb_array_length(coalesce(v_payment->'planAllocations','[]'::jsonb))<1 THEN
      RAISE EXCEPTION USING errcode='23514', message='Fiilî taksit ödemesinin dağılımı gerekli.';
    END IF;
    v_total := 0;
    FOR v_allocation IN SELECT value FROM jsonb_array_elements(v_payment->'planAllocations') LOOP
      v_installment_id := v_allocation->>'installmentId';
      IF coalesce(v_allocation->>'amountCents','') !~ '^[0-9]+$' OR (v_allocation->>'amountCents')::numeric<=0
         OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_plan->'installments') i(installment) WHERE i.installment->>'id'=v_installment_id) THEN
        RAISE EXCEPTION USING errcode='23514', message='Taksit ödeme dağılımı geçersiz veya yanlış plana bağlı.';
      END IF;
      v_total := v_total + (v_allocation->>'amountCents')::numeric;
    END LOOP;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_payment->'planAllocations') a(allocation)
      GROUP BY a.allocation->>'installmentId' HAVING count(*)>1) THEN
      RAISE EXCEPTION USING errcode='23505', message='Aynı taksit bir fiilî ödeme içinde iki kere yazılamaz.';
    END IF;
    IF v_total<>round((v_payment->>'amount')::numeric*100) THEN
      RAISE EXCEPTION USING errcode='23514', message='Taksit dağılımı fiilî ödeme tutarına kuruş bazında eşit olmalı.';
    END IF;
    SELECT count(*) INTO v_count FROM jsonb_array_elements(NEW.state->'cashMovements') m(move)
      WHERE m.move->>'sourceType'='personal_payment' AND m.move->>'sourceId'=v_payment->>'id'
        AND m.move->>'direction'='out' AND m.move->>'accountId'=v_payment->>'accountId'
        AND m.move->>'date'=v_payment->>'date'
        AND round((m.move->>'amount')::numeric*100)=round((v_payment->>'amount')::numeric*100);
    IF v_count<>1 THEN RAISE EXCEPTION USING errcode='23514', message='Her fiilî taksit ödemesi için tek eş tutarlı kasa/banka çıkışı olmalı.'; END IF;
  END LOOP;

  FOR v_partner IN SELECT value FROM jsonb_array_elements(NEW.state->'partnerAccounts') LOOP
    FOR v_plan IN SELECT value FROM jsonb_array_elements(coalesce(v_partner->'repaymentPlans','[]'::jsonb))
      WHERE value->>'status'='active' LOOP
      FOR v_installment IN SELECT value FROM jsonb_array_elements(v_plan->'installments') LOOP
        SELECT coalesce(sum((a.allocation->>'amountCents')::numeric),0) INTO v_paid
          FROM jsonb_array_elements(NEW.state->'partnerPayments') p(payment)
          CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.payment->'planAllocations','[]'::jsonb)) a(allocation)
          WHERE p.payment->>'repaymentPlanId'=v_plan->>'id' AND p.payment->>'status' IS DISTINCT FROM 'reversed'
            AND a.allocation->>'installmentId'=v_installment->>'id';
        IF v_paid>(v_installment->>'amountCents')::numeric THEN
          RAISE EXCEPTION USING errcode='23514', message='Taksit geri ödemeleri kalan taksit tutarını aşamaz.';
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  IF TG_OP='UPDATE' THEN
    FOR v_partner IN SELECT value FROM jsonb_array_elements(coalesce(OLD.state->'partnerAccounts','[]'::jsonb)) LOOP
      FOR v_plan IN SELECT value FROM jsonb_array_elements(coalesce(v_partner->'repaymentPlans','[]'::jsonb)) LOOP
        IF EXISTS (
          SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') na(account)
          CROSS JOIN LATERAL jsonb_array_elements(coalesce(na.account->'repaymentPlans','[]'::jsonb)) np(plan)
          WHERE np.plan->>'id'=v_plan->>'id'
        ) THEN
          IF NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') na(account)
            CROSS JOIN LATERAL jsonb_array_elements(coalesce(na.account->'repaymentPlans','[]'::jsonb)) np(plan)
            WHERE np.plan->>'id'=v_plan->>'id' AND na.account->>'id'=v_partner->>'id'
              AND np.plan->>'fundingId'=v_plan->>'fundingId' AND np.plan->>'partnerId'=v_plan->>'partnerId'
              AND np.plan->>'sourceDate'=v_plan->>'sourceDate' AND np.plan->>'amountCents'=v_plan->>'amountCents'
              AND np.plan->>'installmentCount'=v_plan->>'installmentCount'
              AND (v_plan->>'status'='active' AND np.plan->>'status' IN ('active','reversed')
                OR v_plan->>'status'='reversed' AND np.plan->>'status'='reversed')
              AND jsonb_array_length(coalesce(np.plan->'installments','[]'::jsonb))=jsonb_array_length(coalesce(v_plan->'installments','[]'::jsonb))
          ) THEN RAISE EXCEPTION USING errcode='23514', message='Var olan finansman planı kimliği, kaynağı, tutarı, taksit sayısı ve kapanış durumu korunmalı.'; END IF;
          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(v_plan->'installments') oi(installment)
            WHERE NOT EXISTS (
              SELECT 1 FROM jsonb_array_elements(NEW.state->'partnerAccounts') na(account)
              CROSS JOIN LATERAL jsonb_array_elements(coalesce(na.account->'repaymentPlans','[]'::jsonb)) np(plan)
              CROSS JOIN LATERAL jsonb_array_elements(coalesce(np.plan->'installments','[]'::jsonb)) ni(installment)
              WHERE np.plan->>'id'=v_plan->>'id' AND ni.installment->>'id'=oi.installment->>'id'
                AND ni.installment->>'number'=oi.installment->>'number'
                AND ni.installment->>'amountCents'=oi.installment->>'amountCents'
            )
          ) THEN RAISE EXCEPTION USING errcode='23514', message='Var olan taksit kimliği, sırası ve anapara tutarı korunmalı.'; END IF;
          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(v_plan->'installments') oi(installment)
            WHERE nullif(oi.installment->>'dueDate','') IS DISTINCT FROM (
              SELECT nullif(ni.installment->>'dueDate','') FROM jsonb_array_elements(NEW.state->'partnerAccounts') na(account)
              CROSS JOIN LATERAL jsonb_array_elements(coalesce(na.account->'repaymentPlans','[]'::jsonb)) np(plan)
              CROSS JOIN LATERAL jsonb_array_elements(coalesce(np.plan->'installments','[]'::jsonb)) ni(installment)
              WHERE np.plan->>'id'=v_plan->>'id' AND ni.installment->>'id'=oi.installment->>'id' LIMIT 1
            ) AND EXISTS (
              SELECT 1 FROM jsonb_array_elements(coalesce(OLD.state->'partnerPayments','[]'::jsonb)) p(payment)
              CROSS JOIN LATERAL jsonb_array_elements(coalesce(p.payment->'planAllocations','[]'::jsonb)) a(allocation)
              WHERE p.payment->>'repaymentPlanId'=v_plan->>'id' AND p.payment->>'status' IS DISTINCT FROM 'reversed'
                AND a.allocation->>'installmentId'=oi.installment->>'id'
            )
          ) THEN RAISE EXCEPTION USING errcode='23514', message='Fiilî ödeme yapılmış taksidin vadesi değiştirilemez.'; END IF;
        ELSE
          RAISE EXCEPTION USING errcode='23514', message='Var olan kişi finansman planı silinemez; gerekiyorsa gerekçeli ters kayıt yapın.';
        END IF;
      END LOOP;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rehber_partner_repayment_plan_invariants ON public.rehber_workspace_state;
CREATE TRIGGER rehber_partner_repayment_plan_invariants
BEFORE INSERT OR UPDATE OF state ON public.rehber_workspace_state
FOR EACH ROW EXECUTE FUNCTION public.rehber_validate_partner_repayment_plan_invariants();
REVOKE ALL ON FUNCTION public.rehber_validate_partner_repayment_plan_invariants() FROM PUBLIC, anon, authenticated;
COMMIT;
