begin;

create table public.jaap_organisers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.jaap_organisers enable row level security;
revoke all on public.jaap_organisers from public, anon, authenticated;
grant select on public.jaap_organisers to authenticated;
create policy "Jaap organisers can read their membership"
  on public.jaap_organisers for select to authenticated
  using (user_id = (select auth.uid()));

create table public.jaap_register (
  id integer primary key check (id = 1),
  revision bigint not null default 0 check (revision >= 0),
  snapshot jsonb,
  updated_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  constraint valid_jaap_snapshot check (
    snapshot is null or (
      jsonb_typeof(snapshot) = 'object'
      and snapshot ?& array['records', 'logos']
      and jsonb_typeof(snapshot->'records') = 'object'
      and jsonb_typeof(snapshot->'logos') = 'object'
      and octet_length(snapshot::text) <= 12000000
    )
  )
);
insert into public.jaap_register (id) values (1);

alter table public.jaap_register enable row level security;
revoke all on public.jaap_register from public, anon, authenticated;
grant select on public.jaap_register to authenticated;
grant update (snapshot) on public.jaap_register to authenticated;

create policy "Jaap organisers can read the register"
  on public.jaap_register for select to authenticated
  using (exists (select 1 from public.jaap_organisers where user_id = (select auth.uid())));
create policy "Jaap organisers can update the register"
  on public.jaap_register for update to authenticated
  using (exists (select 1 from public.jaap_organisers where user_id = (select auth.uid())))
  with check (exists (select 1 from public.jaap_organisers where user_id = (select auth.uid())));

create function public.jaap_register_stamp() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
revoke all on function public.jaap_register_stamp() from public, anon, authenticated;
create trigger jaap_register_stamp before update of snapshot on public.jaap_register
  for each row execute function public.jaap_register_stamp();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jaap-logos', 'jaap-logos', false, 20971520, array['image/png','image/jpeg','image/webp']);

create policy "Jaap organisers can read logo originals"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'jaap-logos'
    and name ~ '^logos/[0-9a-f]{64}$'
    and exists (select 1 from public.jaap_organisers where user_id = (select auth.uid()))
  );
create policy "Jaap organisers can add logo originals"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'jaap-logos'
    and name ~ '^logos/[0-9a-f]{64}$'
    and exists (select 1 from public.jaap_organisers where user_id = (select auth.uid()))
  );

commit;
