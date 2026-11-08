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
create or replace view public.sheet_rows with (security_invoker = true) as
  select
    ol.*,
    coalesce(om.status, 'new')       as status,
    om.note                          as note,
    om.updated_by_name               as status_by,
    om.updated_at                    as status_at,
    ol.search_text || ' ' || lower(coalesce(om.note, '')) || ' ' || coalesce(om.status, 'new') as search_all
  from public.order_lines ol
  left join public.order_meta om on om.order_id = ol.order_id;

create or replace view public.order_line_sizes with (security_invoker = true) as
  select size, count(*)::int as lines
  from public.order_lines
  where size is not null
  group by size
  order by size;

-- Product x size totals for the Summary tab. Cancelled orders are excluded.
create or replace function public.summarize_lines(
  p_terms  text[]      default '{}',
  p_type   text        default 'all',
  p_status text        default null,
  p_size   text        default null,
  p_from   timestamptz default null,
  p_to     timestamptz default null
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
    and not exists (select 1 from unnest(p_terms) t where r.search_all not like '%' || t || '%')
  group by 1, 2
  order by 1, 2;
$$;

-- ─────────────────────────────────────────────────────────
-- 5. Security. The app server uses the service key; browsers only get realtime reads.
-- ─────────────────────────────────────────────────────────
alter table public.order_lines enable row level security;
alter table public.order_meta  enable row level security;
alter table public.sheet_users enable row level security;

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

drop policy if exists "sheet users read self" on public.sheet_users;
create policy "sheet users read self" on public.sheet_users
  for select to authenticated using (id = auth.uid());

-- Nothing here is meant to be reachable with the public anon key.
revoke all on public.sheet_rows, public.order_line_sizes from anon;
revoke all on function public.summarize_lines(text[], text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.summarize_lines(text[], text, text, text, timestamptz, timestamptz) to service_role;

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
