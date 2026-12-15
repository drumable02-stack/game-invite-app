begin;
alter table public.invites add column if not exists seq bigserial not null;
create index if not exists invites_queue_idx on public.invites(game,turn_at,seq);

-- Only pre-coupon installations need the original constraint migration.
do $$
declare constraint_name text;
begin
 if exists (select from pg_constraint where conrelid='public.invites'::regclass and conname='invites_game_check') then
alter table public.invites add column coupon boolean not null default false;
alter table public.invites add column created_at timestamptz not null default clock_timestamp();
alter table public.invites drop constraint invites_game_check;
-- The old cross-column code check has a PostgreSQL-generated name.
 select conname into strict constraint_name from pg_constraint
 where conrelid='public.invites'::regclass and contype='c' and pg_get_constraintdef(oid) like '%length(code)%';
 execute format('alter table public.invites drop constraint %I',constraint_name);
alter table public.invites add constraint valid_format check(length(code)<=1024 and code !~ '[[:space:]]' and
 ((game not in ('hearthstone','starrail') and code ~ '^#?[A-Za-z0-9]+(-[A-Za-z0-9]+)*$' and length(code)>=4)
 or (game in ('hearthstone','starrail','pokemongo','pikminbloom','monopolygo') and code ~ '^https://([a-zA-Z0-9-]+[.])+[a-zA-Z]{2,}([/?#].*)?$'))) not valid;
alter table public.invites add constraint single_coupon check(not coupon or capacity=1);
 end if;
end $$;

create or replace function public.is_coupon(g text) returns boolean language sql immutable as $$
 select g in ('luckydefense','survivorio','clashroyale','genshin','cookierunk')
$$;
create or replace function public.game_open(g text) returns boolean language sql stable as $$
 select case g
 when 'efootball' then now()<='2027-02-04T23:59:59+09:00'::timestamptz
 when 'starrail' then now()<='2026-12-23T06:59:59+09:00'::timestamptz
 when 'mabinogim' then now()<='2026-12-16T23:59:59+09:00'::timestamptz
 else public.is_coupon(g) or g in ('pokemongo','pikminbloom','mhnow','monopolygo','hearthstone','hellosweet') end
$$;
create or replace function public.reveal_coupon(i uuid) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare item invites;
begin
 select * into item from invites where id=i and coupon for update;
 if not found then raise exception 'invalid coupon'; end if;
 if item.owner_id=auth.uid() or exists(select from claims where receiver=auth.uid() and invite_id=i) then return item.code; end if;
 if item.used<>0 or item.removed or item.paused then raise exception 'unavailable'; end if;
 insert into claims(invite_id) values(i);
 update invites set used=1 where id=i;
 return item.code;
end $$;
create or replace function public.inventory() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object(
 'coupons', coalesce((select jsonb_agg(jsonb_build_object('id',id,'game',game,'date',created_at) order by created_at desc)
 from invites where coupon and owner_id<>auth.uid() and used=0 and not paused and not removed),'[]'),
 'mine',coalesce((select jsonb_agg(to_jsonb(i) - case when coupon then 'code' else '' end order by turn_at desc) from invites i where game_open(game) and coupon=is_coupon(game) and owner_id=auth.uid() and not removed),'[]'),
 'received',coalesce((select jsonb_agg(jsonb_build_object('id',id,'game',game,'code',case when not coupon then code end,'reported',reported) order by claimed_at desc)
 from claims join invites on id=invite_id where game_open(game) and coupon=is_coupon(game) and receiver=auth.uid()),'[]'),
 'counts',coalesce((select jsonb_object_agg(game,n) from (select game,sum(capacity-used) n from invites i
 where game_open(game) and coupon=is_coupon(game) and owner_id<>auth.uid() and not paused and not removed and used<capacity and not exists(select from claims where receiver=auth.uid() and invite_id=i.id) group by game) a),'{}'))
$$;
create or replace function public.create_invite(g text,c text,n int) returns void language sql security definer set search_path=public,pg_temp as $$
 insert into invites(game,code,capacity,coupon) values(case when game_open(g) then g end,c,n,is_coupon(g))
$$;
create or replace function public.claim_invite(g text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select id into target from invites i where game=g and game_open(g) and not is_coupon(g) and owner_id<>auth.uid() and not paused and not removed and used<capacity
 and not exists(select from claims where receiver=auth.uid() and invite_id=i.id)
 order by turn_at, seq limit 1 for update skip locked;
 if target is null then raise exception '받을 수 있는 초대장이 없어요'; end if;
 insert into claims(invite_id) values(target);
 update invites set used=used+1,turn_at=clock_timestamp() where id=target;
 return target;
end $$;
do $$
declare f text;
begin
 foreach f in array array['reveal_coupon(uuid)','inventory()','create_invite(text,text,int)','claim_invite(text)','set_count(uuid,int)','toggle_pause(uuid)','delete_invite(uuid)','report_invite(uuid)','request_service(text,text)'] loop
 execute 'revoke execute on function public.'||f||' from public,anon';
 execute 'grant execute on function public.'||f||' to authenticated';
 end loop;
end $$;
commit;
