-- manifest: Fork orken — o card do funil segue quem está com a conversa: assumiu, o card aberto passa para a pessoa; devolveu à fila, o card fica sem responsável. Vale só na organização que ligar `settings.card_segue_conversa`.
--
-- Por que existe: com a visibilidade "só os meus e a fila", a conversa já era
-- exclusiva de quem a assumia, mas o card não acompanhava. Quem assumia e
-- devolvia à fila continuava dono do card; o colega que pegava a conversa depois
-- não via o negócio, e o botão "Registrar venda" sumia para ele (30/11/2026).
-- A régua oficial (#4019) só preenche card SEM responsável no "Assumir" e não
-- faz nada na devolução.
--
-- Régua, só em cards ABERTOS do contato (ganho e perdido não mudam):
--   · conversa assumida ou transferida → dono do card = quem está com a conversa;
--   · conversa devolvida → sem responsável (ou quem estiver com outra conversa
--     aberta do mesmo contato);
--   · card de agente de IA não é solto na devolução;
--   · card que nasce sem dono para um contato com conversa assumida nasce com
--     essa pessoa.
-- Desligada por padrão: sem `settings.card_segue_conversa = true`, nada muda.
--
-- Idempotente. Não faz HTTP.

create or replace function public.fn_card_segue_a_conversa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_dono uuid;
begin
  if new.contact_id is null then
    return null;
  end if;
  if not exists (
    select 1 from public.organizations o
     where o.id = new.organization_id
       and o.settings ->> 'card_segue_conversa' = 'true'
  ) then
    return null;
  end if;

  v_dono := new.assigned_to_user_id;

  if v_dono is not null then
    update public.crm_leads l
       set owner_user_id = v_dono,
           owner_agent_id = null,
           owner_kind = 'user',
           assigned_at = now()
     where l.organization_id = new.organization_id
       and l.contact_id = new.contact_id
       and l.status = 'open'
       and (l.owner_user_id is distinct from v_dono or l.owner_agent_id is not null);
    return null;
  end if;

  -- Devolvida: se outra conversa do mesmo contato está com alguém, o card vai
  -- para essa pessoa; senão fica sem responsável.
  select c.assigned_to_user_id
    into v_dono
    from public.conversations c
   where c.organization_id = new.organization_id
     and c.contact_id = new.contact_id
     and c.id <> new.id
     and c.assigned_to_user_id is not null
   order by c.last_message_at desc nulls last
   limit 1;

  update public.crm_leads l
     set owner_user_id = v_dono,
         owner_kind = case when v_dono is null then null else 'user' end,
         assigned_at = case when v_dono is null then null else now() end
   where l.organization_id = new.organization_id
     and l.contact_id = new.contact_id
     and l.status = 'open'
     and l.owner_user_id is not null
     and l.owner_user_id is distinct from v_dono;

  return null;
end;
$fn$;

revoke execute on function public.fn_card_segue_a_conversa() from public, anon, authenticated;

drop trigger if exists trg_card_segue_a_conversa on public.conversations;
create trigger trg_card_segue_a_conversa
  after update of assigned_to_user_id on public.conversations
  for each row
  when (old.assigned_to_user_id is distinct from new.assigned_to_user_id)
  execute function public.fn_card_segue_a_conversa();

create or replace function public.fn_card_nasce_com_quem_atende()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_dono uuid;
begin
  if new.owner_user_id is not null or new.owner_agent_id is not null or new.contact_id is null then
    return new;
  end if;
  if not exists (
    select 1 from public.organizations o
     where o.id = new.organization_id
       and o.settings ->> 'card_segue_conversa' = 'true'
  ) then
    return new;
  end if;

  select c.assigned_to_user_id
    into v_dono
    from public.conversations c
   where c.organization_id = new.organization_id
     and c.contact_id = new.contact_id
     and c.assigned_to_user_id is not null
   order by c.last_message_at desc nulls last
   limit 1;

  if v_dono is not null then
    new.owner_user_id := v_dono;
    new.owner_kind := 'user';
    new.assigned_at := coalesce(new.assigned_at, now());
  end if;
  return new;
end;
$fn$;

revoke execute on function public.fn_card_nasce_com_quem_atende() from public, anon, authenticated;

-- O nome ordena DEPOIS de `trg_crm_lead_nasce_na_carteira`: a carteira do cliente
-- decide primeiro, esta regra só preenche o que continuar sem dono.
drop trigger if exists trg_crm_lead_segue_quem_atende on public.crm_leads;
create trigger trg_crm_lead_segue_quem_atende
  before insert on public.crm_leads
  for each row execute function public.fn_card_nasce_com_quem_atende();

notify pgrst, 'reload schema';
