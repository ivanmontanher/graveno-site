-- Graveno · área de entrega de fotos de eventos
-- Cole tudo isto no SQL Editor do Supabase e clique em Run. Pode rodar de novo sem medo.

create extension if not exists pgcrypto;

-- ───────────── Tabelas ─────────────
create table if not exists graveno_locais (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  endereco text
);

create table if not exists graveno_eventos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nome text not null,
  local_id uuid references graveno_locais(id) on delete set null,
  data date,
  atracoes text,
  logo_url text,
  flyer_url text,
  capa_url text,
  capas_alternativas jsonb not null default '[]'::jsonb,
  cor_destaque text,
  qtd_fotos integer,
  qtd_videos integer,
  publicado boolean not null default true,
  aviso text,
  criado_em timestamptz not null default now()
);

create table if not exists graveno_evento_links (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references graveno_eventos(id) on delete cascade,
  rotulo text,
  url text not null,
  ordem integer not null default 0
);

create table if not exists graveno_cadastros (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  sobrenome text,
  email text,
  telefone text,
  consentimento boolean not null default false,
  evento_id uuid references graveno_eventos(id) on delete set null,
  origem text not null default 'lp',
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  referrer text,
  pagina_entrada text,
  aparelho text,
  criado_em timestamptz not null default now()
);

create table if not exists graveno_cliques_fotos (
  id uuid primary key default gen_random_uuid(),
  cadastro_id uuid references graveno_cadastros(id) on delete set null,
  evento_id uuid references graveno_eventos(id) on delete cascade,
  link_id uuid references graveno_evento_links(id) on delete set null,
  criado_em timestamptz not null default now()
);

-- Tentativas erradas de senha do admin (para limitar força bruta)
create table if not exists graveno_admin_tentativas (
  id bigint generated always as identity primary key,
  ip text not null,
  criado_em timestamptz not null default now()
);

create index if not exists graveno_idx_eventos_data on graveno_eventos (data desc nulls last, criado_em desc);
create index if not exists graveno_idx_links_evento on graveno_evento_links (evento_id, ordem);
create index if not exists graveno_idx_cadastros_evento on graveno_cadastros (evento_id);
create index if not exists graveno_idx_cadastros_criado on graveno_cadastros (criado_em desc);
create index if not exists graveno_idx_cadastros_origem on graveno_cadastros (origem);
create index if not exists graveno_idx_cliques_evento on graveno_cliques_fotos (evento_id);
create index if not exists graveno_idx_tentativas on graveno_admin_tentativas (ip, criado_em);

-- ───────────── Regras de acesso (RLS) ─────────────
-- O site fala com o banco só pelo servidor (chave service_role, que ignora RLS).
-- As regras abaixo valem para qualquer acesso público direto:
-- o público só insere cadastros e cliques e só lê dados públicos de eventos publicados.
alter table graveno_locais enable row level security;
alter table graveno_eventos enable row level security;
alter table graveno_evento_links enable row level security;
alter table graveno_cadastros enable row level security;
alter table graveno_cliques_fotos enable row level security;
alter table graveno_admin_tentativas enable row level security;

drop policy if exists "publico le graveno_locais" on graveno_locais;
create policy "publico le graveno_locais" on graveno_locais for select to anon using (true);

drop policy if exists "publico le graveno_eventos publicados" on graveno_eventos;
create policy "publico le graveno_eventos publicados" on graveno_eventos for select to anon using (publicado);

drop policy if exists "publico insere cadastro" on graveno_cadastros;
create policy "publico insere cadastro" on graveno_cadastros for insert to anon with check (consentimento);

drop policy if exists "publico insere clique" on graveno_cliques_fotos;
create policy "publico insere clique" on graveno_cliques_fotos for insert to anon with check (true);

-- evento_links, leitura de cadastros e admin_tentativas: nenhuma regra pública. Só o servidor acessa.

-- ───────────── Visões para o admin ─────────────
create or replace view graveno_v_eventos_admin with (security_invoker = true) as
select e.*,
       l.nome as local_nome,
       l.endereco as local_endereco,
       (select count(*) from graveno_cadastros c where c.evento_id = e.id) as total_cadastros,
       (select count(*) from graveno_cliques_fotos k where k.evento_id = e.id) as total_cliques
from graveno_eventos e
left join graveno_locais l on l.id = e.local_id;

create or replace view graveno_v_cadastros with (security_invoker = true) as
select c.*,
       e.nome as evento_nome,
       e.slug as evento_slug,
       e.local_id as local_id,
       l.nome as local_nome,
       (c.nome || ' ' || coalesce(c.sobrenome, '')) as nome_completo
from graveno_cadastros c
left join graveno_eventos e on e.id = c.evento_id
left join graveno_locais l on l.id = e.local_id;

-- Totais por evento e por origem, respeitando os filtros da aba Cadastros
create or replace function graveno_cadastros_totais(
  p_evento text default null,   -- id do evento, ou 'painel' para cadastros do painel geral
  p_local uuid default null,
  p_origem text default null,
  p_de timestamptz default null,
  p_ate timestamptz default null,
  p_busca text default null
) returns jsonb
language sql stable
set search_path = public
as $$
  with f as (
    select * from graveno_v_cadastros c
    where (p_evento is null
           or (p_evento = 'painel' and c.evento_id is null)
           or (p_evento <> 'painel' and c.evento_id::text = p_evento))
      and (p_local is null or c.local_id = p_local)
      and (p_origem is null or c.origem = p_origem)
      and (p_de is null or c.criado_em >= p_de)
      and (p_ate is null or c.criado_em < p_ate)
      and (p_busca is null
           or c.nome_completo ilike '%' || p_busca || '%'
           or c.telefone ilike '%' || p_busca || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'por_evento', coalesce((select jsonb_agg(x order by x.total desc) from (
        select coalesce(evento_nome, 'Painel geral') as nome, count(*) as total from f group by 1) x), '[]'::jsonb),
    'por_origem', coalesce((select jsonb_agg(x order by x.total desc) from (
        select origem as nome, count(*) as total from f group by 1) x), '[]'::jsonb)
  );
$$;

revoke all on function graveno_cadastros_totais(text, uuid, text, timestamptz, timestamptz, text) from public, anon, authenticated;

-- ───────────── Storage ─────────────
-- Balde público só para imagens do site (capas, logos e flyers). Nada de contatos aqui.
insert into storage.buckets (id, name, public)
values ('graveno-eventos', 'graveno-eventos', true)
on conflict (id) do update set public = true;
