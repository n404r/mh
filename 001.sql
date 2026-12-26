begin;
create table users(id uuid primary key default gen_random_uuid(),email text unique,password text,verified timestamptz,admin boolean default false,mfa text,lastotp bigint,balance bigint default 0 check(balance>=0),claimed boolean default false,draft jsonb);
create function revoke_on_promotion() returns trigger language plpgsql as $$begin
if new.admin and new.mfa is null then raise exception 'MFA required';end if;
delete from tokens where uid=new.id and kind='session';return new;
end$$;
create table tokens(key text primary key,uid uuid references users,kind text,expires timestamptz);
create trigger promotion after update of admin,mfa on users for each row execute function revoke_on_promotion();
create table limits(key text primary key,n int);
create table audit(id bigserial primary key,uid uuid,action text,created timestamptz default now());
create table plans(name text primary key, cents int check(cents>0),days int check(days>0),subs int,disk int default 2048,transfer int default 51200,dbs int default 1,changes boolean default false);
insert into plans(name,cents,days,subs,changes) values('Weekly',2500,7,1,false),('Monthly',7000,30,3,true);
create table settings(id int primary key, trials int,window_hours int,free_days int,grace int);
insert into settings values(1,16,48,7,48);
create table resources(id text primary key,kind text check(kind in ('whm','cf')),capacity int check(capacity>0),used int default 0 check(used between 0 and capacity),healthy boolean default false,draining boolean default false,compatible text[] default '{Weekly,Monthly}');
create table ledger(id bigserial primary key,uid uuid references users,ref text unique,cents int,created timestamptz default now());
create function immutable_row() returns trigger language plpgsql as $$begin raise exception 'immutable';end$$;
create trigger immutable before update or delete or truncate on ledger for each statement execute function immutable_row();
create function post(u uuid,r text,c int) returns void language plpgsql as $$
begin
perform 1 from users where id=u for update;
insert into ledger(uid,ref,cents) values(u,r,c) on conflict do nothing;
if found then update users set balance=balance+c where id=u;end if;
end$$;
create table payments(id text primary key,uid uuid references users,cents int,paid boolean default false,url text);
create table services(id uuid primary key,uid uuid references users,domain text,plan jsonb,vps text references resources,cf text references resources,status text default 'queued',zone text,ns text[],expires timestamptz,created timestamptz default now());
create unique index domain_lock on services(domain) where status not in ('deleted','failed');
create table changes(sid uuid primary key references services,domain text,proof text,verified boolean default false);
create unique index change_lock on changes(domain) where verified;
create table invoices(id uuid primary key,uid uuid,sid uuid references services,cents int,created timestamptz default now());
create trigger immutable before update or delete or truncate on invoices for each statement execute function immutable_row();
create table jobs(sid uuid primary key references services,step text default 'whm',tries int default 0,due timestamptz default now(),error text);
create table messages(id bigserial primary key,uid uuid references users,channel text,body text,staff boolean,created timestamptz default now());
create function reserve(k text,p text) returns text language plpgsql as $$
declare a text;
begin
select id into strict a from resources where kind=k and healthy and not draining and used<capacity and p=any(compatible) order by used::numeric/capacity,id limit 1 for update;
update resources set used=used+1 where id=a;
return a;
end$$;
create function buy(u uuid,i uuid,d text,p text,t boolean) returns void language plpgsql as $$
declare b users; a plans; cfg settings; v text; f text;
begin
select * into strict b from users where id=u and verified is not null for update;
if exists(select from services where id=i and uid=u) then return;end if;
perform pg_advisory_xact_lock(619);
select * into strict a from plans where name=p;
select * into cfg from settings;
if t then
if b.claimed or now()>=b.verified+make_interval(hours=>cfg.window_hours) or (select count(*) from users where claimed)>=cfg.trials then raise exception 'trial unavailable';end if;
update users set claimed=true where id=u;
a.cents:=0;a.days:=cfg.free_days;
end if;
if exists(select from changes where domain=d and verified) then raise exception 'reserved';end if;
v:=reserve('whm',p); f:=reserve('cf',p);
insert into services(id,uid,domain,plan,vps,cf) values(i,u,d,to_jsonb(a),v,f);
perform post(u,'order/'||i,-a.cents);
insert into invoices values(i,u,i,a.cents);
insert into jobs(sid) values(i);
update users set draft=null where id=u;
end$$;
create function renew(u uuid,s uuid,i uuid) returns void language plpgsql as $$
declare a services;p plans;
begin
perform 1 from jobs where sid=s for update;
select * into strict a from services where id=s and uid=u and status in ('active','suspended') for update;
if exists(select from invoices where id=i and uid=u) then return;end if;
select * into strict p from plans where name=a.plan->>'name';
perform post(u,'renew/'||i,-p.cents);
insert into invoices values(i,u,s,p.cents);
update services set expires=greatest(now(),expires)+make_interval(days=>p.days) where id=s;
insert into jobs(sid,step) values(s,'lifecycle') on conflict(sid) do update set due=now(),tries=0;
end$$;
create function claim_change(u uuid,s uuid,challenge text) returns void language plpgsql as $$
declare d text;
begin
perform 1 from services where id=s and uid=u and status='active' and (plan->>'changes')::boolean for update;
if not found then raise exception 'invalid service';end if;
perform pg_advisory_xact_lock(619);
select domain into strict d from changes where sid=s and proof=challenge for update;
if exists(select from services where domain=d and status not in ('deleted','failed')) then raise exception 'in use';end if;
update changes set verified=true where sid=s;
end$$;
create table moves(id uuid primary key default gen_random_uuid(),sid uuid references services,old_vps text,old_cf text,new_vps text,new_cf text,stage text default 'reserved',created timestamptz default now());
create unique index one_move on moves(sid) where stage in ('reserved','switched');
create function move_site(s uuid,v text,f text,operation text) returns void language plpgsql as $$
declare a services;m moves;
begin
select * into strict a from services where id=s and status='active' and expires>now() for update;
perform pg_advisory_xact_lock(619);
if operation='reserve' then
if a.vps=v and a.cf=f then raise exception 'same';end if;
if v<>a.vps then
update resources set used=used+1 where id=v and healthy and not draining and kind='whm' and used<capacity and (a.plan->>'name')=any(compatible);
if not found then raise exception 'no vps';end if;
end if;
if f<>a.cf then
update resources set used=used+1 where id=f and healthy and not draining and kind='cf' and used<capacity and (a.plan->>'name')=any(compatible);
if not found then raise exception 'no cf';end if;
end if;
insert into moves(sid,old_vps,old_cf,new_vps,new_cf) values(s,a.vps,a.cf,v,f);
return;
end if;
select * into strict m from moves where sid=s and stage in ('reserved','switched') for update;
if operation='switch' and m.stage='reserved' and m.new_cf=m.old_cf then
update services set vps=m.new_vps where id=s;
update moves set stage='switched' where id=m.id;
elsif operation='rollback' then
update services set vps=m.old_vps,cf=m.old_cf where id=s;
update resources set used=used-1 where id in (m.new_vps,m.new_cf) and id not in (m.old_vps,m.old_cf);
update moves set stage='rolled back' where id=m.id;
elsif operation='finish' and m.stage='switched' then
update resources set used=used-1 where id in (m.old_vps,m.old_cf) and id not in (m.new_vps,m.new_cf);
update moves set stage='finished' where id=m.id;
else raise exception 'invalid transition';end if;
end$$;
commit;
