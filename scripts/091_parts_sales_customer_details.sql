alter table public.parts_sales_orders
  add column if not exists customer_trn text,
  add column if not exists customer_trade_license text,
  add column if not exists customer_email text,
  add column if not exists payment_method text not null default 'cash';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'parts_sales_orders_payment_method_chk') then
    alter table public.parts_sales_orders
      add constraint parts_sales_orders_payment_method_chk check (payment_method in ('cash','card'));
  end if;
end $$;

alter table public.invoices
  add column if not exists customer_email text,
  add column if not exists customer_trade_license text;
