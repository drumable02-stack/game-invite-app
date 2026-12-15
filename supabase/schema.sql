begin;
create table public.invites(
 seq bigserial not null,
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid(),
 game text not null, code text not null,
 capacity int not null check(capacity between 1 and 50),
 used int not null default 0 check(used between 0 and capacity),
 paused boolean not null default false, removed boolean not null default false,
 reports int not null default 0, turn_at timestamptz default clock_timestamp());
create index invites_queue_idx on public.invites(game,turn_at,seq);
create table public.claims(
 receiver uuid default auth.uid(), invite_id uuid references public.invites,
 reported boolean not null default false, claimed_at timestamptz default now(), primary key(receiver,invite_id));
create table public.service_requests(id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid(),
 name text not null check(length(trim(name)) between 1 and 60), memo text check(length(memo)<=500));
create table public.inventory_clock(singleton boolean primary key check(singleton), tick bigint default 0);
insert into public.inventory_clock(singleton) values(true);
alter table public.invites enable row level security;
alter table public.claims enable row level security;
alter table public.service_requests enable row level security;
alter table public.inventory_clock enable row level security;
create policy read_clock on public.inventory_clock for select to authenticated using(true);
grant select on public.inventory_clock to authenticated;
alter publication supabase_realtime add table public.inventory_clock;

create function public.bump_clock() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update inventory_clock set tick=tick+1 where singleton=true;
 return null;
end $$;
create trigger inventory_change after insert or update on public.invites for each row execute function public.bump_clock();

alter table public.invites add column coupon boolean not null default false;
alter table public.invites add column created_at timestamptz not null default clock_timestamp();
alter table public.invites add constraint valid_format check(length(code)<=1024 and code !~ '[[:space:]]' and
 ((game not in ('hearthstone','starrail') and code ~ '^#?[A-Za-z0-9]+(-[A-Za-z0-9]+)*$' and length(code)>=4)
 or (game in ('hearthstone','starrail','pokemongo','pikminbloom','monopolygo') and code ~ '^https://([a-zA-Z0-9-]+[.])+[a-zA-Z]{2,}([/?#].*)?$')));
alter table public.invites add constraint single_coupon check(not coupon or capacity=1);

create function public.is_coupon(g text) returns boolean language sql immutable as $$
 select g in ('luckydefense','survivorio','clashroyale','genshin','cookierunk')
$$;
create function public.game_open(g text) returns boolean language sql stable as $$
 select case g
 when 'efootball' then now()<='2027-02-04T23:59:59+09:00'::timestamptz
 when 'starrail' then now()<='2026-12-23T06:59:59+09:00'::timestamptz
 when 'mabinogim' then now()<='2026-12-16T23:59:59+09:00'::timestamptz
 else public.is_coupon(g) or g in ('pokemongo','pikminbloom','mhnow','monopolygo','hearthstone','hellosweet') end
$$;
create function public.reveal_coupon(i uuid) returns text language plpgsql security definer set search_path=public,pg_temp as $$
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
create or replace function public.set_count(i uuid,n int) returns void language sql security definer set search_path=public,pg_temp as $$
 update invites set capacity=n where id=i and owner_id=auth.uid() and not removed
$$;
create or replace function public.toggle_pause(i uuid) returns void language sql security definer set search_path=public,pg_temp as $$
 update invites set paused=not paused where id=i and owner_id=auth.uid() and reports<3 and not removed
$$;
create or replace function public.delete_invite(i uuid) returns void language sql security definer set search_path=public,pg_temp as $$
 update invites set removed=true where id=i and owner_id=auth.uid()
$$;
create or replace function public.report_invite(i uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update claims set reported=true where invite_id=i and receiver=auth.uid() and not reported;
 if found then
 update invites set reports=reports+1,paused=paused or reports>=2 where id=i;
 end if;
end $$;
create or replace function public.request_service(title text,note text) returns void language sql security definer set search_path=public,pg_temp as $$
 insert into service_requests(name,memo) values(title,note)
$$;
do $$
declare f text;
begin
 foreach f in array array['reveal_coupon(uuid)','inventory()','create_invite(text,text,int)','claim_invite(text)','set_count(uuid,int)','toggle_pause(uuid)','delete_invite(uuid)','report_invite(uuid)','request_service(text,text)'] loop
 execute 'revoke execute on function public.'||f||' from public,anon';
 execute 'grant execute on function public.'||f||' to authenticated';
 end loop;
end $$;
commit;
