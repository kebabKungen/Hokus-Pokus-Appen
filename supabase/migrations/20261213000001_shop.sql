-- Issue #11: butik (unlockables), XP-saldo och streakbonus.
-- Saldo = profiles.xp_total (intjänad XP, orörd) + summan av wallet_entries.
-- Nivå och topplistor räknas på intjänad XP och påverkas aldrig av köp eller bonus.
-- Alla skrivningar sker via servern (service role); klienter får bara läsa sina egna rader.

create table public.wallet_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount int not null check (amount <> 0),
  kind text not null check (kind in ('streak_bonus', 'purchase')),
  item_code text,
  source_id text not null,
  local_date date not null,
  created_at timestamptz not null default now(),
  check ((kind = 'purchase') = (item_code is not null)),
  check ((kind = 'purchase' and amount < 0) or (kind = 'streak_bonus' and amount > 0)),
  unique (user_id, kind, source_id)
);
create index wallet_entries_user_idx on public.wallet_entries (user_id, created_at desc);

create table public.user_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_code text not null check (item_code ~ '^[a-z0-9-]{1,40}$'),
  price int not null check (price >= 0),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_code)
);

-- Utrustade föremål: {avatar, frame, title, emote, animation}. Valideras av servern.
alter table public.profiles add column cosmetics jsonb not null default '{}'::jsonb
  check (jsonb_typeof(cosmetics) = 'object' and pg_column_size(cosmetics) < 1024);

-- Emote som skickas med en lyckohälsning.
alter table public.friend_cheers add column emote text check (emote is null or emote ~ '^[a-z0-9-]{1,40}$');

do $$
declare t text;
begin
  foreach t in array array['wallet_entries', 'user_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_read_own', t
    );
  end loop;
end $$;

-- Köp: låser profilraden så att samma saldo inte kan spenderas två gånger.
create or replace function public.purchase_item(p_user uuid, p_code text, p_price int, p_date date)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_earned int;
  v_wallet int;
  v_balance int;
begin
  if p_price < 0 then
    raise exception 'Ogiltigt pris' using errcode = '22023';
  end if;
  select xp_total into v_earned from public.profiles where id = p_user for update;
  if not found then
    raise exception 'Profilen hittades inte' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.user_items where user_id = p_user and item_code = p_code) then
    raise exception 'Du har redan det här' using errcode = '23505';
  end if;
  select coalesce(sum(amount), 0) into v_wallet from public.wallet_entries where user_id = p_user;
  v_balance := v_earned + v_wallet;
  if v_balance < p_price then
    raise exception 'Saldot räcker inte' using errcode = 'P0001';
  end if;
  insert into public.user_items (user_id, item_code, price) values (p_user, p_code, p_price);
  if p_price > 0 then
    insert into public.wallet_entries (user_id, amount, kind, item_code, source_id, local_date)
    values (p_user, -p_price, 'purchase', p_code, p_code, p_date);
  end if;
  return v_balance - p_price;
end;
$$;

revoke execute on function public.purchase_item(uuid, text, int, date) from public, anon, authenticated;
grant execute on function public.purchase_item(uuid, text, int, date) to service_role;
