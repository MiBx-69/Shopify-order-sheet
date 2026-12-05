-- Order Sheet database. Safe to run again at any time (idempotent).
-- Supabase: SQL Editor > New query > paste > Run.

create extension if not exists pg_trgm;

-- ─────────────────────────────────────────────────────────
-- 1. Order lines (one Shopify line item = one row)
-- ─────────────────────────────────────────────────────────
create table if not exists public.order_lines (
  shopify_line_id  text primary key,
  order_id         text not null,
  order_name       text not null,            -- e.g. #1001
  order_number     bigint,                   -- 1001, used for numeric sorting
  line_index       int  not null default 0,  -- position of the line inside its order
  product_name     text,
  variant_title    text,
  size             text,
  quantity         int  not null default 0,
  is_custom_item   boolean not null default false,
  from_draft_order boolean not null default false,
  source_name      text,
  customer_name    text,
  ordered_at       timestamptz,
  cancelled_at     timestamptz,
  updated_at       timestamptz not null default now(),
  search_text      text generated always as (
    lower(
      coalesce(order_name, '')   || ' ' ||
      coalesce(product_name, '') || ' ' ||
      coalesce(size, '')         || ' ' ||
      coalesce(customer_name, '')
    )
  ) stored
);

create index if not exists order_lines_search_idx  on public.order_lines using gin (search_text gin_trgm_ops);
create index if not exists order_lines_ordered_idx on public.order_lines (ordered_at desc);
create index if not exists order_lines_order_idx   on public.order_lines (order_id);
create index if not exists order_lines_number_idx  on public.order_lines (order_number desc, line_index);
create index if not exists order_lines_size_idx    on public.order_lines (size);
create index if not exists order_lines_flags_idx   on public.order_lines (from_draft_order, is_custom_item);

-- ─────────────────────────────────────────────────────────
-- 2. Internal status + note, one row per order (never touched by Shopify sync)
-- ─────────────────────────────────────────────────────────
create table if not exists public.order_meta (
  order_id        text primary key,
  status          text not null default 'new'
                  check (status in ('new', 'packed', 'shipped', 'hold', 'issue')),
  note            text check (note is null or char_length(note) <= 1000),
  updated_by      uuid,
  updated_by_name text,
  updated_at      timestamptz not null default now()
);

-- Delivered / Returned can also be set by hand (courier results are not always in Shopify).
alter table public.order_meta drop constraint if exists order_meta_status_check;
alter table public.order_meta add constraint order_meta_status_check
  check (status in ('new', 'packed', 'shipped', 'delivered', 'returned', 'hold', 'issue'));

-- ─────────────────────────────────────────────────────────
-- 2b. Order level money, discount and delivery info (one row per order, written by the Shopify sync)
-- ─────────────────────────────────────────────────────────
create table if not exists public.order_info (
  order_id               text primary key,
  order_name             text not null,
  ordered_at             timestamptz,
  cancelled_at           timestamptz,
  financial_status       text,
  fulfillment_status     text,
  shopify_delivery       text not null default 'none' check (shopify_delivery in ('none', 'in_transit', 'delivered')),
  return_status          text,
  currency               text,
  subtotal               numeric(14,2) not null default 0,
  order_total            numeric(14,2) not null default 0,
  refund_total           numeric(14,2) not null default 0,
  discount_total         numeric(14,2) not null default 0,
  custom_discount_amount numeric(14,2) not null default 0,
  real_discount_amount   numeric(14,2) not null default 0,
  discount_kind          text not null default 'none' check (discount_kind in ('none', 'custom', 'real', 'both')),
  discount_reason        text,
  discount_codes         text,
  updated_at             timestamptz not null default now()
);
create index if not exists order_info_ordered_idx  on public.order_info (ordered_at desc);
create index if not exists order_info_discount_idx on public.order_info (discount_kind);

-- Last webhook / reconcile times, shown in the footer of the sheet.
create table if not exists public.sync_state (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────
-- 3. Who may use the sheet (roles). Create people from the Team page in the app.
--    Table is named sheet_users so it never clashes with other apps in the same project.
-- ─────────────────────────────────────────────────────────
create table if not exists public.sheet_users (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  role       text not null default 'viewer' check (role in ('admin', 'staff', 'viewer')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────
-- 4. Views and functions used by the app
-- ─────────────────────────────────────────────────────────
-- One row per order with its final delivery state.
-- Order of priority: cancelled > hand-set Delivered/Returned > Shopify return > Shopify delivered > shipped > pending.
create or replace view public.order_summary with (security_invoker = true) as
  select
    oi.*,
    coalesce(om.status, 'new') as meta_status,
    case
      when oi.cancelled_at is not null                              then 'cancelled'
      when om.status in ('delivered', 'returned')                   then om.status
      when oi.return_status in ('RETURNED', 'INSPECTION_COMPLETE')  then 'returned'
      when oi.shopify_delivery = 'delivered'                        then 'delivered'
      when oi.shopify_delivery = 'in_transit'
        or om.status = 'shipped'
        or oi.fulfillment_status = 'FULFILLED'                      then 'shipped'
      else 'pending'
    end as delivery_state
  from public.order_info oi
  left join public.order_meta om on om.order_id = oi.order_id;

create or replace view public.sheet_rows with (security_invoker = true) as
  select
    ol.*,
    coalesce(om.status, 'new')       as status,
    om.note                          as note,
    om.updated_by_name               as status_by,
    om.updated_at                    as status_at,
    ol.search_text || ' ' || lower(coalesce(om.note, '')) || ' ' || coalesce(om.status, 'new')
      || ' ' || lower(coalesce(os.discount_reason, '')) || ' ' || lower(coalesce(os.discount_codes, '')) as search_all,
    coalesce(os.discount_kind, 'none')        as discount_kind,
    coalesce(os.discount_total, 0)            as discount_total,
    os.discount_reason                        as discount_reason,
    os.discount_codes                         as discount_codes,
    coalesce(os.order_total, 0)               as order_total,
    os.currency                               as currency,
    os.financial_status                       as financial_status,
    coalesce(os.delivery_state,
      case when ol.cancelled_at is not null then 'cancelled'
           when om.status in ('delivered', 'returned') then om.status
           else 'pending' end)                as delivery_state
  from public.order_lines ol
  left join public.order_meta om    on om.order_id = ol.order_id
  left join public.order_summary os on os.order_id = ol.order_id;

create or replace view public.order_line_sizes with (security_invoker = true) as
  select size, count(*)::int as lines
  from public.order_lines
  where size is not null
  group by size
  order by size;

-- Product x size totals for the Summary tab. Cancelled orders are excluded.
drop function if exists public.summarize_lines(text[], text, text, text, timestamptz, timestamptz);
create or replace function public.summarize_lines(
  p_terms    text[]      default '{}',
  p_type     text        default 'all',
  p_status   text        default null,
  p_size     text        default null,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_discount text        default null,
  p_state    text        default null
)
returns table (product_name text, size text, qty bigint)
language sql stable security invoker as $$
  select
    coalesce(r.product_name, '(no name)') as product_name,
    coalesce(r.size, '—')                 as size,
    sum(r.quantity)::bigint               as qty
  from public.sheet_rows r
  where r.cancelled_at is null
    and (p_type = 'all' or (p_type = 'draft' and r.from_draft_order) or (p_type = 'custom' and r.is_custom_item))
    and (p_status is null or r.status = p_status)
    and (p_size   is null or r.size = p_size)
    and (p_from   is null or r.ordered_at >= p_from)
    and (p_to     is null or r.ordered_at <= p_to)
    and (p_state  is null or r.delivery_state = p_state)
    and (p_discount is null
         or (p_discount = 'any'    and r.discount_kind <> 'none')
         or (p_discount = 'none'   and r.discount_kind = 'none')
         or (p_discount = 'custom' and r.discount_kind in ('custom', 'both'))
         or (p_discount = 'real'   and r.discount_kind in ('real', 'both')))
    and not exists (select 1 from unnest(p_terms) t where r.search_all not like '%' || t || '%')
  group by 1, 2
  order by 1, 2;
$$;

-- ─────────────────────────────────────────────────────────
-- 4b. Monthly sales report. "Delivered / returned" are counted for orders PLACED in that month.
-- ─────────────────────────────────────────────────────────
create or replace function public.report_monthly(p_tz text default 'Asia/Dhaka', p_months int default 12)
returns table (
  period text, orders bigint, delivered bigint, returned bigint, cancelled bigint, pending bigint,
  order_value numeric, discount_total numeric,
  custom_orders bigint, real_orders bigint, custom_amount numeric, real_amount numeric,
  refund_total numeric
)
language sql stable security invoker as $$
  select
    to_char(date_trunc('month', s.ordered_at at time zone p_tz), 'YYYY-MM') as period,
    count(*)::bigint,
    count(*) filter (where s.delivery_state = 'delivered')::bigint,
    count(*) filter (where s.delivery_state = 'returned')::bigint,
    count(*) filter (where s.delivery_state = 'cancelled')::bigint,
    count(*) filter (where s.delivery_state in ('pending', 'shipped'))::bigint,
    coalesce(sum(s.order_total)     filter (where s.delivery_state <> 'cancelled'), 0),
    coalesce(sum(s.discount_total)  filter (where s.delivery_state <> 'cancelled'), 0),
    count(*) filter (where s.delivery_state <> 'cancelled' and s.discount_kind in ('custom', 'both'))::bigint,
    count(*) filter (where s.delivery_state <> 'cancelled' and s.discount_kind in ('real', 'both'))::bigint,
    coalesce(sum(s.custom_discount_amount) filter (where s.delivery_state <> 'cancelled'), 0),
    coalesce(sum(s.real_discount_amount)   filter (where s.delivery_state <> 'cancelled'), 0),
    coalesce(sum(s.refund_total)    filter (where s.delivery_state <> 'cancelled'), 0)
  from public.order_summary s
  where s.ordered_at is not null
    and (s.ordered_at at time zone p_tz) >= date_trunc('month', now() at time zone p_tz) - make_interval(months => greatest(p_months, 1) - 1)
  group by 1
  order by 1 desc;
$$;

create or replace function public.report_daily(p_month text, p_tz text default 'Asia/Dhaka')
returns table (
  day date, orders bigint, delivered bigint, returned bigint, cancelled bigint,
  order_value numeric, discount_total numeric
)
language sql stable security invoker as $$
  select
    (s.ordered_at at time zone p_tz)::date as day,
    count(*)::bigint,
    count(*) filter (where s.delivery_state = 'delivered')::bigint,
    count(*) filter (where s.delivery_state = 'returned')::bigint,
    count(*) filter (where s.delivery_state = 'cancelled')::bigint,
    coalesce(sum(s.order_total)    filter (where s.delivery_state <> 'cancelled'), 0),
    coalesce(sum(s.discount_total) filter (where s.delivery_state <> 'cancelled'), 0)
  from public.order_summary s
  where s.ordered_at is not null
    and to_char(date_trunc('month', s.ordered_at at time zone p_tz), 'YYYY-MM') = p_month
  group by 1
  order by 1;
$$;

-- ─────────────────────────────────────────────────────────
-- 5. Security. The app server uses the service key; browsers only get realtime reads.
-- ─────────────────────────────────────────────────────────
alter table public.order_lines enable row level security;
alter table public.order_meta  enable row level security;
alter table public.sheet_users enable row level security;
alter table public.order_info  enable row level security;
alter table public.sync_state  enable row level security;

create or replace function public.sheet_is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sheet_users u where u.id = auth.uid() and u.active);
$$;

revoke all on function public.sheet_is_active_user() from public, anon;
grant execute on function public.sheet_is_active_user() to authenticated, service_role;

drop policy if exists "sheet users read lines" on public.order_lines;
create policy "sheet users read lines" on public.order_lines
  for select to authenticated using (public.sheet_is_active_user());

drop policy if exists "sheet users read meta" on public.order_meta;
create policy "sheet users read meta" on public.order_meta
  for select to authenticated using (public.sheet_is_active_user());

drop policy if exists "sheet users read info" on public.order_info;
create policy "sheet users read info" on public.order_info
  for select to authenticated using (public.sheet_is_active_user());

drop policy if exists "sheet users read self" on public.sheet_users;
create policy "sheet users read self" on public.sheet_users
  for select to authenticated using (id = auth.uid());

-- Nothing here is meant to be reachable with the public anon key.
revoke all on public.sheet_rows, public.order_line_sizes, public.order_summary from anon;
revoke all on function public.summarize_lines(text[], text, text, text, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.summarize_lines(text[], text, text, text, timestamptz, timestamptz, text, text) to service_role;
revoke all on function public.report_monthly(text, int) from public, anon, authenticated;
grant execute on function public.report_monthly(text, int) to service_role;
revoke all on function public.report_daily(text, text) from public, anon, authenticated;
grant execute on function public.report_daily(text, text) to service_role;

-- ─────────────────────────────────────────────────────────
-- 6. Realtime: rows appear in the sheet the moment Shopify sends an order
-- ─────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_lines') then
      alter publication supabase_realtime add table public.order_lines;
    end if;
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_meta') then
      alter publication supabase_realtime add table public.order_meta;
    end if;
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_info') then
      alter publication supabase_realtime add table public.order_info;
    end if;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────
-- 7. FIRST ADMIN (run once, after creating your user)
--    a) Supabase > Authentication > Users > Add user (email + password, tick "Auto confirm")
--    b) Replace the email below and run:
-- ─────────────────────────────────────────────────────────
-- insert into public.sheet_users (id, email, full_name, role)
-- select id, email, 'Owner', 'admin' from auth.users where email = 'you@example.com'
-- on conflict (id) do update set role = 'admin', active = true;
