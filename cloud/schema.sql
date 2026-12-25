-- Margin accounts: who has one, on which devices they are signed in, and what they saved.
-- Everything saved is read and written as margin_member, which row level security keeps to one person's rows.
create schema margin;
create role margin_member nologin;
grant margin_member to current_user with set true;
grant usage on schema margin to margin_member;

-- One account for each email address, however the person signs in. rev counts the changes. ai is one AI connection, encrypted by the function.
create table margin.person (id uuid primary key default gen_random_uuid(), email text not null unique check (email = lower(email)), rev bigint not null default 0, ai text, ai_at bigint, made timestamptz not null default now());
-- Only a hash of the token is kept, so nobody can sign in with what is in here.
create table margin.session (hash text primary key, person uuid not null references margin.person on delete cascade, seen timestamptz not null default now());
create index on margin.session (person);
-- A Google sign-in that is under way.
create table margin.login (id uuid primary key default gen_random_uuid(), secret text not null, back text not null, cookie text not null, person uuid references margin.person on delete cascade, code text, made timestamptz not null default now());
-- Counts requests, to stop guessing and floods of emails.
create table margin.attempt (who text not null, at timestamptz not null default now());
create index on margin.attempt (who, at);
-- body is null once something has been deleted.
create table margin.item (person uuid not null references margin.person on delete cascade, kind text not null check (kind in ('lecture', 'course', 'setting')), id text not null check (length(id) between 1 and 80), body text, size int not null, changed bigint not null, rev bigint not null, primary key (person, kind, id));
create index on margin.item (person, rev);

create function margin.me() returns uuid language sql stable as $$ select nullif(current_setting('margin.person', true), '')::uuid $$;
alter table margin.item enable row level security;
alter table margin.person enable row level security;
create policy own on margin.item to margin_member using (person = margin.me()) with check (person = margin.me());
create policy own on margin.person to margin_member using (id = margin.me()) with check (id = margin.me());
grant select, insert, update on margin.item to margin_member;
grant select (id, rev, ai_at), update (rev) on margin.person to margin_member;

-- Takes in what changed on a device, and gives back what changed elsewhere since that device last asked.
-- The newer version wins. A lecture that was deleted stays deleted.
create function margin.sync(since bigint, items jsonb) returns jsonb language plpgsql as $$
declare p uuid := margin.me(); first bigint; now_rev bigint; it jsonb; old margin.item; at bigint; clock bigint := extract(epoch from clock_timestamp()) * 1000; room bigint; out jsonb; last bigint; total bigint; full_up boolean := false; stamp bigint;
begin
  select rev, ai_at into first, stamp from margin.person where id = p for update; now_rev := first;
  if since > first then since := 0; end if;
  select 52428800 - coalesce(sum(size), 0) into room from margin.item where person = p;
  for it in select * from jsonb_array_elements(items) loop
    select * into old from margin.item where person = p and kind = it->>'kind' and id = it->>'id';
    at := least((it->>'changed')::bigint, clock);
    if old.person is not null and ((old.body is null and old.kind = 'lecture') or (old.rev > since and old.changed >= at)) then continue; end if;
    if room - coalesce(length(it->>'body'), 0) + coalesce(old.size, 0) < 0 and it->>'body' is not null then full_up := true; continue; end if;
    room := room - coalesce(length(it->>'body'), 0) + coalesce(old.size, 0); now_rev := now_rev + 1;
    insert into margin.item values (p, it->>'kind', it->>'id', it->>'body', coalesce(length(it->>'body'), 0), at, now_rev)
      on conflict (person, kind, id) do update set body = excluded.body, size = excluded.size, changed = excluded.changed, rev = excluded.rev;
  end loop;
  if now_rev > first then update margin.person set rev = now_rev where id = p; end if;
  -- As much as fits into one answer. The device asks again for the rest.
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'body', body) order by rev), '[]'), max(rev), count(*) into out, last, total
    from (select *, sum(size) over (order by rev) - size as before from margin.item i where i.person = p and i.rev > since and i.rev <= first) x where before < 3000000;
  if exists (select 1 from margin.item i where i.person = p and i.rev > last and i.rev <= first) then return jsonb_build_object('rev', last, 'more', true, 'items', out, 'ai', stamp, 'full', full_up); end if;
  return jsonb_build_object('rev', now_rev, 'more', false, 'items', out, 'ai', stamp, 'full', full_up);
end $$;

-- True if this may happen again: at most `most` times in `minutes`.
create function margin.may(who text, most int, minutes int) returns boolean language plpgsql as $$
begin
  delete from margin.attempt a where a.at < now() - interval '1 day';
  perform pg_advisory_xact_lock(hashtext(may.who));
  if (select count(*) from margin.attempt a where a.who = may.who and a.at > now() - make_interval(mins => minutes)) >= most then return false; end if;
  insert into margin.attempt (who) values (may.who); return true;
end $$;

revoke execute on all functions in schema margin from public;
grant execute on function margin.me(), margin.sync(bigint, jsonb) to margin_member;
