-- Atomic community creation: insert community + owner membership in one transaction.
-- Rejects anonymous callers at the database boundary (registered accounts only).

create or replace function public.create_community(
  p_name text,
  p_slug text,
  p_invite_code text
)
returns public.communities
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := btrim(coalesce(p_slug, ''));
  v_code text := btrim(coalesce(p_invite_code, ''));
  v_community public.communities%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'registered_account_required';
  end if;

  if v_name = '' then
    raise exception 'community_name_required';
  end if;

  if char_length(v_name) > 60 then
    raise exception 'community_name_too_long';
  end if;

  if v_slug = '' or char_length(v_slug) > 64 then
    raise exception 'invalid_slug';
  end if;

  if v_code = '' or char_length(v_code) > 32 then
    raise exception 'invalid_invite_code';
  end if;

  insert into public.communities (name, slug, owner_id, invite_code)
  values (v_name, v_slug, v_user, v_code)
  returning * into v_community;

  insert into public.community_members (community_id, user_id, role)
  values (v_community.id, v_user, 'owner');

  return v_community;
end;
$$;

revoke execute on function public.create_community(text, text, text) from public, anon;
grant execute on function public.create_community(text, text, text) to authenticated;

notify pgrst, 'reload schema';
