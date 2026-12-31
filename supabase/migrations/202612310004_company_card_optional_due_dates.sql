-- V108: permit explicitly unknown installment due dates while preserving all other
-- company-card integrity checks. Apply only as part of the approved future release.
-- Existing V107 dated installments remain valid; NULL/empty means not yet known.
BEGIN;

create or replace function public.rehber_validate_company_card_invariants()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_card jsonb; v_charge jsonb; v_payment jsonb; v_installment jsonb; v_allocation jsonb;
  v_invoice jsonb; v_supplier_payment jsonb; v_id text; v_charge_id text; v_invoice_id text;
  v_total numeric; v_sum numeric; v_count integer; v_status text;
begin
  if jsonb_typeof(coalesce(new.state->'companyCards','[]'::jsonb))<>'array'
    or jsonb_typeof(coalesce(new.state->'companyCardCharges','[]'::jsonb))<>'array'
    or jsonb_typeof(coalesce(new.state->'companyCardPayments','[]'::jsonb))<>'array' then
    raise exception using errcode='22023',message='Şirket kartı kayıt kümeleri JSON dizisi olmalı.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where exists(select 1 from jsonb_object_keys(c.card) k(key) where lower(k.key) in ('number','cardnumber','pan','cvv','cvc','securitycode','password','cardpassword'))) then
    raise exception using errcode='22023',message='Kart numarası, güvenlik kodu ve parola kaydedilemez.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where nullif(c.card->>'id','') is null or nullif(trim(c.card->>'name'),'') is null or nullif(trim(c.card->>'bank'),'') is null or (coalesce(c.card->>'last4','')<>'' and (c.card->>'last4') !~ '^[0-9]{4}$')) then
    raise exception using errcode='22023',message='Şirket kartı kimlik, banka, ad veya son 4 hane geçersiz.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where
    (nullif(c.card->>'creditLimit','') is not null and ((c.card->>'creditLimit') !~ '^[0-9]+([.][0-9]{1,2})?$' or (c.card->>'creditLimit')::numeric<0))
    or (nullif(c.card->>'statementDay','') is not null and ((c.card->>'statementDay') !~ '^[0-9]{1,2}$' or (c.card->>'statementDay')::integer not between 1 and 31))
    or (nullif(c.card->>'paymentDay','') is not null and ((c.card->>'paymentDay') !~ '^[0-9]{1,2}$' or (c.card->>'paymentDay')::integer not between 1 and 31))) then
    raise exception using errcode='22023',message='Şirket kartı limiti veya ekstre/ödeme günü geçersiz.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) group by c.card->>'id' having count(*)>1)
     or exists(select 1 from jsonb_array_elements(new.state->'companyCardCharges') c(charge) group by c.charge->>'id' having count(*)>1)
     or exists(select 1 from jsonb_array_elements(new.state->'companyCardPayments') p(payment) group by p.payment->>'id' having count(*)>1)
     or exists(select 1 from jsonb_array_elements(new.state->'companyCardPayments') p(payment) group by p.payment->>'requestKey' having count(*)>1) then
    raise exception using errcode='23505',message='Şirket kartı, alış veya ödeme kimliği tekrarlanamaz.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCardCharges') c(charge)
    where coalesce(charge->>'status','active')<>'reversed'
    group by charge->>'cardId',lower(trim(charge->>'reference')) having count(*)>1) then
    raise exception using errcode='23505',message='Aynı kartta ekstre işlem referansı bir defa kullanılabilir.';
  end if;

  for v_charge in select value from jsonb_array_elements(new.state->'companyCardCharges') loop
    v_charge_id:=v_charge->>'id';
    if nullif(v_charge_id,'') is null or not exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where c.card->>'id'=v_charge->>'cardId') then
      raise exception using errcode='23503',message='Kartlı alış bir geçerli karta bağlı olmalı.';
    end if;
    if coalesce(v_charge->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or not pg_input_is_valid(coalesce(v_charge->>'date',''),'date')
       or (nullif(v_charge->>'firstDueDate','') is not null and (
         (v_charge->>'firstDueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         or not pg_input_is_valid(v_charge->>'firstDueDate','date')
         or (v_charge->>'firstDueDate')<(v_charge->>'date')
       ))
       or coalesce(v_charge->>'reference','')=''
       or jsonb_typeof(coalesce(v_charge->'invoiceIds','[]'::jsonb))<>'array'
       or jsonb_typeof(coalesce(v_charge->'invoiceAllocations','[]'::jsonb))<>'array'
       or coalesce(v_charge->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_charge->>'amount')::numeric<=0
       or coalesce(v_charge->>'feeAmount','0') !~ '^[0-9]+([.][0-9]{1,2})?$'
       or coalesce(v_charge->>'interestAmount','0') !~ '^[0-9]+([.][0-9]{1,2})?$'
       or coalesce(v_charge->>'installmentCount','') !~ '^[0-9]{1,2}$'
       or (v_charge->>'installmentCount')::integer not between 1 and 36
       or jsonb_typeof(v_charge->'installments') is distinct from 'array' or jsonb_array_length(coalesce(v_charge->'installments','[]'::jsonb))<>(v_charge->>'installmentCount')::integer then
      raise exception using errcode='22023',message='Kartlı alış tutarı veya taksit adedi geçersiz.';
    end if;
    v_total:=round(((v_charge->>'amount')::numeric+coalesce((v_charge->>'feeAmount')::numeric,0)+coalesce((v_charge->>'interestAmount')::numeric,0))*100);v_sum:=0;
    for v_installment in select value from jsonb_array_elements(v_charge->'installments') loop
      if nullif(v_installment->>'id','') is null or coalesce(v_installment->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_installment->>'amount')::numeric<=0 or (nullif(v_installment->>'dueDate','') is not null and ((v_installment->>'dueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or not pg_input_is_valid(v_installment->>'dueDate','date') or (v_installment->>'dueDate')<(v_charge->>'date'))) then raise exception using errcode='22023',message='Kart taksidi tutarı veya vadesi geçersiz.';end if;
      v_sum:=v_sum+round((v_installment->>'amount')::numeric*100);
    end loop;
    if v_sum<>v_total then raise exception using errcode='22023',message='Taksit toplamı kart tutarı, masraf ve faize eşit olmalı.';end if;
    if exists(select 1 from jsonb_array_elements(v_charge->'installments') i(inst) group by i.inst->>'id' having count(*)>1) then raise exception using errcode='23505',message='Taksit kimliği tekrarlanamaz.';end if;
    if coalesce(v_charge->>'status','active')<>'reversed' and exists(
      select 1 from jsonb_array_elements(coalesce(v_charge->'invoiceIds',case when nullif(v_charge->>'invoiceId','') is null then '[]'::jsonb else jsonb_build_array(v_charge->>'invoiceId') end)) ids(invoice_id)
      join jsonb_array_elements(new.state->'companyCardCharges') other(charge) on other.charge->>'id'<>v_charge_id and coalesce(other.charge->>'status','active')<>'reversed'
      where nullif(ids.invoice_id#>>'{}','') is not null and coalesce(other.charge->'invoiceIds',case when nullif(other.charge->>'invoiceId','') is null then '[]'::jsonb else jsonb_build_array(other.charge->>'invoiceId') end) @> jsonb_build_array(ids.invoice_id#>>'{}')
    ) then raise exception using errcode='23505',message='Bir alış faturası birden fazla aktif kart işlemine bağlanamaz.';end if;

    if jsonb_array_length(coalesce(v_charge->'invoiceIds','[]'::jsonb))>0 then
      v_sum:=0;
      if (select count(*) from jsonb_array_elements(v_charge->'invoiceIds')) <>
         (select count(distinct value#>>'{}') from jsonb_array_elements(v_charge->'invoiceIds')) then
        raise exception using errcode='23505',message='Bir fatura aynı kart işlemine iki kez bağlanamaz.';
      end if;
      if (select count(*) from jsonb_array_elements(v_charge->'invoiceAllocations'))<>jsonb_array_length(v_charge->'invoiceIds') then raise exception using errcode='23514',message='Her bağlı alış faturası için tam bir dağıtım satırı olmalı.';end if;
      for v_allocation in select value from jsonb_array_elements(coalesce(v_charge->'invoiceAllocations','[]'::jsonb)) loop
        v_invoice_id:=v_allocation->>'invoiceId';v_invoice:=null;v_supplier_payment:=null;
        if nullif(v_invoice_id,'') is null or coalesce(v_allocation->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_allocation->>'amount')::numeric<=0 or not (v_charge->'invoiceIds' @> jsonb_build_array(v_invoice_id)) then raise exception using errcode='22023',message='Fatura eşleştirme tutarı geçersiz.';end if;
        select value into v_invoice from jsonb_array_elements(coalesce(new.state->'purchaseInvoices','[]'::jsonb)) where value->>'id'=v_invoice_id limit 1;
        if v_invoice is null or v_invoice->>'supplierId' is distinct from v_charge->>'supplierId' then raise exception using errcode='23503',message='Kartlı alış faturası aynı tedarikçiye ve çalışma alanına bağlı olmalı.';end if;
        v_total:=round(coalesce((v_invoice->'totals'->>'total')::numeric,0))-round(coalesce((select sum((difference->>'totalAmount')::numeric) from jsonb_array_elements(coalesce(v_invoice->'priceDifferences','[]'::jsonb)) difference where coalesce(difference->>'status','')<>'reversed' and difference->>'settlementMode'='invoice_cost_reduction'),0)*100);
        if round((v_allocation->>'amount')::numeric*100)>v_total or (v_invoice->>'payment'='paid' and round((v_allocation->>'amount')::numeric*100)<>v_total) then raise exception using errcode='23514',message='Kartlı fatura eşleştirmesi fatura kalan tutarıyla uyuşmuyor.';end if;
        select value into v_supplier_payment from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) where value->>'companyCardChargeId'=v_charge_id and value->>'invoiceId'=v_invoice_id limit 1;
        select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) where value->>'companyCardChargeId'=v_charge_id and value->>'invoiceId'=v_invoice_id;
        if v_supplier_payment is null or v_supplier_payment->>'supplierId' is distinct from v_charge->>'supplierId' or round((v_supplier_payment->>'amount')::numeric*100)<>round((v_allocation->>'amount')::numeric*100)
           or v_count<>1
           or exists(select 1 from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) other(payment) where other.payment->>'invoiceId'=v_invoice_id and other.payment->>'companyCardChargeId' is distinct from v_charge_id) then raise exception using errcode='23514',message='Kartlı alış faturası için tekil tedarikçi ödeme eşleştirmesi eksik veya çift.';end if;
        if exists(select 1 from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) m(move) where m.move->>'sourceType'='supplier_payment' and m.move->>'sourceId'=v_supplier_payment->>'id') then raise exception using errcode='23514',message='Kartla ödenen faturaya banka çıkışı ayrıca yazılamaz.';end if;
        v_sum:=v_sum+round((v_allocation->>'amount')::numeric*100);
      end loop;
      if v_sum<>round((v_charge->>'amount')::numeric*100) then raise exception using errcode='23514',message='Fatura ödeme dağılımı kart ana tutarına eşit olmalı.';end if;
    elsif exists(select 1 from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) p(payment) where p.payment->>'companyCardChargeId'=v_charge_id) then raise exception using errcode='23514',message='Faturasız kartlı alışa tedarikçi ödeme bağlantısı eklenemez.';end if;
  end loop;

  for v_payment in select value from jsonb_array_elements(new.state->'companyCardPayments') loop
    if nullif(v_payment->>'id','') is null or nullif(v_payment->>'requestKey','') is null
       or coalesce(v_payment->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(v_payment->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_payment->>'amount')::numeric<=0
       or not exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where c.card->>'id'=v_payment->>'cardId') then raise exception using errcode='22023',message='Kart taksit ödemesi kimliği, anahtarı, kartı veya tutarı geçersiz.';end if;
    if exists(select 1 from jsonb_array_elements(coalesce(v_payment->'allocations','[]'::jsonb)) a(allocation) group by a.allocation->>'installmentId' having count(*)>1) then raise exception using errcode='23505',message='Bir kart ödemesinde aynı taksit iki kez yazılamaz.';end if;
    if not exists(select 1 from jsonb_array_elements(coalesce(new.state->'cashAccounts','[]'::jsonb)) a(account) where a.account->>'id'=v_payment->>'accountId' and lower(a.account->>'kind')='banka' and a.account->>'active' is distinct from 'false') then raise exception using errcode='23503',message='Kart ödemesi aktif banka hesabına bağlı olmalı.';end if;
    v_sum:=0;
    for v_allocation in select value from jsonb_array_elements(coalesce(v_payment->'allocations','[]'::jsonb)) loop
      if coalesce(v_allocation->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_allocation->>'amount')::numeric<=0 then raise exception using errcode='22023',message='Kart taksit ödeme dağılımı geçersiz.';end if;
      v_installment:=null;v_charge:=null;
      select i.inst,c.charge into v_installment,v_charge from jsonb_array_elements(new.state->'companyCardCharges') c(charge) cross join lateral jsonb_array_elements(c.charge->'installments') i(inst) where i.inst->>'id'=v_allocation->>'installmentId' and c.charge->>'cardId'=v_payment->>'cardId' and coalesce(c.charge->>'status','active')<>'reversed' limit 1;
      if v_installment is null then raise exception using errcode='23503',message='Ödeme taksidi bu karta bağlı değil.';end if;
      if (v_payment->>'date')<(v_charge->>'date') then raise exception using errcode='23514',message='Kart taksidi banka ödeme tarihi kart alışından önce olamaz.';end if;
      v_sum:=v_sum+round((v_allocation->>'amount')::numeric*100);
    end loop;
    if v_sum<>round((v_payment->>'amount')::numeric*100) then raise exception using errcode='23514',message='Kart taksit dağılımı ödeme toplamına eşit olmalı.';end if;
    v_status:=coalesce(v_payment->>'status','active');
    select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) m(move) where m.move->>'sourceType'='company_card_payment' and m.move->>'sourceId'=v_payment->>'id' and m.move->>'direction'='out' and round((m.move->>'amount')::numeric*100)=round((v_payment->>'amount')::numeric*100) and m.move->>'accountId'=v_payment->>'accountId';
    if v_count<>1 then raise exception using errcode='23514',message='Her kart ödemesinde bir eş tutarlı banka çıkışı olmalı.';end if;
    select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) m(move) where m.move->>'sourceType'='company_card_payment_reversal' and m.move->>'sourceId'=v_payment->>'id' and m.move->>'direction'='in' and round((m.move->>'amount')::numeric*100)=round((v_payment->>'amount')::numeric*100) and m.move->>'accountId'=v_payment->>'accountId';
    if (v_status='reversed' and v_count<>1) or (v_status<>'reversed' and v_count<>0) then raise exception using errcode='23514',message='Kart ödeme geri alma ile banka ters hareketi eşleşmeli.';end if;
  end loop;

  for v_charge in select value from jsonb_array_elements(new.state->'companyCardCharges') where coalesce(value->>'status','active')<>'reversed' loop
    for v_installment in select value from jsonb_array_elements(v_charge->'installments') loop
      v_id:=v_installment->>'id';v_total:=round((v_installment->>'amount')::numeric*100);v_sum:=0;
      for v_payment in select value from jsonb_array_elements(new.state->'companyCardPayments') where coalesce(value->>'status','active')<>'reversed' loop
        for v_allocation in select value from jsonb_array_elements(coalesce(v_payment->'allocations','[]'::jsonb)) where value->>'installmentId'=v_id loop v_sum:=v_sum+round((v_allocation->>'amount')::numeric*100);end loop;
      end loop;
      if v_sum>v_total then raise exception using errcode='23514',message='Taksit ödemeleri kalan taksit tutarını aşamaz.';end if;
    end loop;
  end loop;
  return new;
end;
$$;
revoke all on function public.rehber_validate_company_card_invariants() from public,anon,authenticated;
COMMIT;
