begin;
alter table settings add constraint sensible_settings check(trials>=0 and window_hours>0 and free_days>0 and grace>=0);
alter table plans add constraint sensible_quotas check(disk>0 and transfer>0 and subs>=0 and dbs>=0);
alter table users add column display_name text, add column disabled boolean not null default false;
alter table limits add column expires timestamptz default now()+interval '20 minutes';
alter table services add column original_domain text, add column origin inet, add column reviewed jsonb;
update services set original_domain=domain;
create function save_original() returns trigger language plpgsql as $$
begin new.original_domain:=new.domain;return new;end$$;
create trigger initial_domain before insert on services for each row execute function save_original();
alter table moves add column old_zone text,add column old_ns text[],add column old_domain text,add column old_origin inet,add column old_review jsonb;
alter table payments add column state text default 'Pending',add column checked timestamptz;
update payments set state='Settled' where paid;
alter table messages add column thread uuid;
create table tickets(id uuid primary key default gen_random_uuid(),uid uuid not null references users,subject text not null,closed boolean default false,created timestamptz default now());
alter table messages add foreign key(thread) references tickets;
alter table jobs add column alerted boolean default false;
create index due_jobs on jobs(due) where tries<8;
create index sessions_by_user on tokens(uid);
create index service_owner on services(uid);
create index ledger_owner on ledger(uid);
do $$begin if exists(select from pg_roles where rolname='hosting') then
grant select,insert,update on tickets to hosting;
end if;end$$;

create function fail_setup(s uuid) returns void language plpgsql as $$
declare a services;
begin
perform 1 from jobs where sid=s for update;
select * into strict a from services where id=s for update;
if a.status='failed' then return;end if;
if a.expires is not null or a.status in ('deleted','terminating') then raise exception 'already started';end if;
perform post(a.uid,'refund/'||s,(a.plan->>'cents')::int);
update services set status='failed' where id=s;
update resources set used=used-1 where id in (a.vps,a.cf);
delete from jobs where sid=s;
insert into audit(uid,action) values(a.uid,'Setup refunded '||s);
end$$;
alter table resources add column available boolean default false,add column checked timestamptz,add column alerted boolean default false;
create or replace function reserve(k text,p text) returns text language plpgsql as $$
declare a text;
begin
select id into strict a from resources where kind=k and healthy and available and checked>now()-interval '10 minutes' and not draining and used<capacity and p=any(compatible) order by used::numeric/capacity,id limit 1 for update;
update resources set used=used+1 where id=a;
return a;
end$$;
create or replace function buy(u uuid,i uuid,d text,p text,t boolean) returns void language plpgsql as $$
declare b users; a plans; cfg settings; v text; f text;
begin
select * into strict b from users where id=u and verified is not null and not disabled for update;
if exists(select from services where id=i and uid=u) then return;end if;
perform pg_advisory_xact_lock(619);
select * into strict a from plans where name=p;
select * into cfg from settings;
if t then
if b.claimed or now()>=b.verified+make_interval(hours=>cfg.window_hours) or (select count(*) from users where claimed)>=cfg.trials then raise exception 'trial unavailable';end if;
update users set claimed=true where id=u;
a.cents:=0;a.days:=cfg.free_days;
end if;
if exists(select from moves where old_domain=d and stage='switched') or exists(select from changes where domain=d and verified) then raise exception 'reserved';end if;
v:=reserve('whm',p); f:=reserve('cf',p);
insert into services(id,uid,domain,plan,vps,cf) values(i,u,d,to_jsonb(a),v,f);
if b.balance<a.cents then raise exception 'insufficient funds';end if;
perform post(u,'order/'||i,-a.cents);
insert into invoices values(i,u,i,a.cents);
insert into jobs(sid) values(i);
update users set draft=null where id=u;
end$$;
create or replace function renew(u uuid,s uuid,i uuid) returns void language plpgsql as $$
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
create or replace function move_site(s uuid,v text,f text,operation text) returns void language plpgsql as $$
declare a services;m moves;
begin
select * into strict a from services where id=s and status in ('active','suspended') for update;
perform pg_advisory_xact_lock(619);
if operation='reserve' then
if a.expires<=now() or a.status<>'active' then raise exception 'expired';end if;
if a.vps=v and a.cf=f and not exists(select from changes where sid=s and verified) then raise exception 'same';end if;
if v<>a.vps then
update resources set used=used+1 where id=v and healthy and available and checked>now()-interval '10 minutes' and not draining and kind='whm' and used<capacity and (a.plan->>'name')=any(compatible);
if not found then raise exception 'no vps';end if;
end if;
if f<>a.cf then
update resources set used=used+1 where id=f and healthy and available and checked>now()-interval '10 minutes' and not draining and kind='cf' and used<capacity and (a.plan->>'name')=any(compatible);
if not found then raise exception 'no cf';end if;
end if;
insert into moves(sid,old_vps,old_cf,new_vps,new_cf,old_zone,old_ns,old_domain,old_origin,old_review) values(s,a.vps,a.cf,v,f,a.zone,a.ns,a.domain,a.origin,a.reviewed);
return;
end if;
select * into strict m from moves where sid=s and stage in ('reserved','switched') for update;
if operation='switch' and m.stage='reserved' then
if a.expires<=now() or a.status<>'active' then raise exception 'expired';end if;
update services set vps=m.new_vps,cf=m.new_cf,
zone=coalesce(nullif(current_setting('hosting.zone',true),''),m.old_zone),
ns=coalesce(nullif(current_setting('hosting.ns',true),'')::text[],m.old_ns),
origin=coalesce(nullif(current_setting('hosting.origin',true),'')::inet,m.old_origin),
domain=coalesce(nullif(current_setting('hosting.domain',true),''),m.old_domain) where id=s;
if (m.new_cf<>m.old_cf or (select domain from services where id=s)<>m.old_domain) and nullif(current_setting('hosting.zone',true),'') is null then raise exception 'zone required';end if;
update moves set stage='switched' where id=m.id;
elsif operation='rollback' then
update services set vps=m.old_vps,cf=m.old_cf,domain=m.old_domain,ns=m.old_ns,zone=m.old_zone,origin=m.old_origin,reviewed=m.old_review where id=s;
update resources set used=used-1 where id in (m.new_vps,m.new_cf) and id not in (m.old_vps,m.old_cf);
update moves set stage='rolled back' where id=m.id;
elsif operation='finish' and m.stage='switched' then
update resources set used=used-1 where id in (m.old_vps,m.old_cf) and id not in (m.new_vps,m.new_cf);
delete from changes where sid=s and domain=a.domain;
update moves set stage='finished' where id=m.id;
else raise exception 'invalid transition';end if;
end$$;
commit;
