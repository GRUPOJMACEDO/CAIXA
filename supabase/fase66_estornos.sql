-- ============================================================
-- Fase 66 — ESTORNO de lançamentos + Relatório de estornos
--
-- Como funciona:
-- - O estorno NÃO apaga nem altera a venda original. Ele cria um
--   lançamento novo, com VALOR NEGATIVO, na DATA DO ESTORNO, ligado à
--   venda original (coluna estorno_de). Pode ser total ou parcial
--   (a soma dos estornos nunca passa do valor pago da venda).
-- - Assim todos os totais (dashboards, painel de TV, metas,
--   vendedores, financeiro, inventário) já descontam o valor no dia
--   do estorno, sem mexer no mês da venda.
-- - A OS com estorno sai do Contas a Receber (fica encerrada).
-- - Estorno não conta como OS nova, não gera orçamento/falta pagar,
--   não é duplicidade, não gera balão de "Novo lançamento" e não tem
--   taxa de cartão.
-- - Quem pode: Supervisão, Gerência, ADM, Administrador e Diretor
--   (das unidades que têm acesso). Fica tudo no Log do sistema.
-- - Desfazer um estorno = excluir o lançamento de estorno na Consulta.
--
-- Pode rodar mais de uma vez. Rode no SQL Editor do Supabase
-- (depois da fase 65).
-- ============================================================

-- 1) Colunas novas -------------------------------------------
alter table lancamentos add column if not exists estorno_de uuid references lancamentos(id) on delete cascade;
alter table lancamentos add column if not exists estorno_motivo text;
alter table lancamentos add column if not exists estorno_por uuid references usuarios(id);
create index if not exists idx_lancamentos_estorno_de on lancamentos (estorno_de) where estorno_de is not null;

-- 2) Valor pago: normal >= 0; estorno sempre negativo ---------
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.lancamentos'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%valor_pago%'
      and pg_get_constraintdef(oid) not ilike '%orcamento%'
  loop
    execute format('alter table lancamentos drop constraint %I', r.conname);
  end loop;
end $$;
alter table lancamentos add constraint lancamentos_valor_pago_check
  check ((estorno_de is null and valor_pago >= 0) or (estorno_de is not null and valor_pago < 0));

-- 3) Função de estorno ----------------------------------------
create or replace function estornar_lancamento(
  p_lancamento_id uuid,
  p_valor numeric,
  p_forma_pagamento text,
  p_motivo text,
  p_data date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cargo text := coalesce(meu_cargo()::text, '');
  o lancamentos%rowtype;
  v_ja_estornado numeric;
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_novo uuid;
begin
  if v_cargo not in ('supervisao', 'gerencia', 'adm', 'administrador', 'diretor') then
    raise exception 'SEM_PERMISSAO: seu cargo não pode fazer estorno.';
  end if;

  select * into o from lancamentos where id = p_lancamento_id;
  if not found then
    raise exception 'LANCAMENTO_NAO_ENCONTRADO';
  end if;
  if v_cargo not in ('adm', 'administrador', 'diretor')
     and not exists (select 1 from usuario_unidades uu where uu.usuario_id = auth.uid() and uu.unidade_id = o.unidade_id) then
    raise exception 'SEM_PERMISSAO: você não tem acesso a essa unidade.';
  end if;
  if o.estorno_de is not null then
    raise exception 'ESTORNO_DE_ESTORNO: esse lançamento já é um estorno.';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'MOTIVO_OBRIGATORIO: informe o motivo do estorno.';
  end if;
  if p_forma_pagamento is null or p_forma_pagamento not in ('PIX', 'DÉBITO', 'CRÉDITO', 'DINHEIRO', 'BOLETO', 'LINK DE PAGAMENTO') then
    raise exception 'FORMA_INVALIDA: escolha como o valor foi devolvido.';
  end if;
  if p_valor is null or p_valor <= 0 then
    raise exception 'VALOR_INVALIDO: o valor do estorno precisa ser maior que zero.';
  end if;
  if v_data < o.data then
    raise exception 'DATA_INVALIDA: o estorno não pode ser antes da data da venda (%).', to_char(o.data, 'DD/MM/YYYY');
  end if;

  select coalesce(-sum(valor_pago), 0) into v_ja_estornado from lancamentos where estorno_de = o.id;
  if round(p_valor, 2) > round(o.valor_pago - v_ja_estornado, 2) then
    raise exception 'VALOR_ACIMA_DO_PAGO: dá para estornar no máximo R$ %.', replace(to_char(o.valor_pago - v_ja_estornado, 'FM999999990.00'), '.', ',');
  end if;

  -- o estorno não passa pelas travas de orçamento/categoria da OS
  perform set_config('caixa.admin_sem_travas', '1', true);

  insert into lancamentos (
    unidade_id, data, numero_os, categoria_id, modelo_id, tipo_servico_id, tecnico_id, linha,
    orcamento_aprovado, valor_pago, forma_pagamento, parcelas, bandeira, formas_pagamento,
    observacoes, atendente_id, criado_por, estorno_de, estorno_motivo, estorno_por
  ) values (
    o.unidade_id, v_data, o.numero_os, o.categoria_id, o.modelo_id, o.tipo_servico_id, o.tecnico_id, o.linha,
    0, -round(p_valor, 2), p_forma_pagamento, null, null, null,
    'ESTORNO: ' || trim(p_motivo), o.atendente_id, auth.uid(), o.id, trim(p_motivo), auth.uid()
  )
  returning id into v_novo;

  perform set_config('caixa.admin_sem_travas', '0', true);
  return v_novo;
end;
$$;
grant execute on function estornar_lancamento(uuid, numeric, text, text, date) to authenticated;

-- 4) Relatório de estornos (respeita as unidades de cada login) ---
create or replace function relatorio_estornos(data_inicio date, data_fim_excl date, unidade_ids uuid[] default null)
returns table (
  estorno_id uuid,
  data_estorno date,
  unidade_id uuid,
  unidade_nome text,
  numero_os text,
  linha text,
  categoria_nome text,
  tipo_servico_nome text,
  data_venda date,
  valor_venda numeric,
  forma_venda text,
  valor_estornado numeric,
  forma_devolucao text,
  motivo text,
  estornado_por text,
  atendente text,
  criado_em timestamptz
)
language sql stable as $$
  select
    e.id, e.data, e.unidade_id, u.nome, e.numero_os, e.linha::text,
    c.nome, ts.nome,
    o.data, o.valor_pago, o.forma_pagamento,
    -e.valor_pago, e.forma_pagamento, e.estorno_motivo,
    coalesce(up.nome_completo, up.login), coalesce(ua.nome_completo, ua.login),
    e.criado_em
  from lancamentos e
  join lancamentos o on o.id = e.estorno_de
  join unidades u on u.id = e.unidade_id
  left join categorias c on c.id = e.categoria_id
  left join tipos_servico ts on ts.id = e.tipo_servico_id
  left join usuarios up on up.id = e.estorno_por
  left join usuarios ua on ua.id = e.atendente_id
  where e.estorno_de is not null
    and e.data >= data_inicio and e.data < data_fim_excl
    and (unidade_ids is null or array_length(unidade_ids, 1) is null or e.unidade_id = any(unidade_ids))
  order by e.data desc, e.criado_em desc;
$$;
grant execute on function relatorio_estornos(date, date, uuid[]) to authenticated;

-- 5) Contas a Receber: OS com estorno fica encerrada -----------
create or replace view vw_contas_a_receber as
select
  c.unidade_id,
  c.numero_os,
  c.tipo_servico_id,
  ts.nome as tipo_servico_nome,
  c.linha,
  c.orcamento_aprovado,
  c.total_pago,
  c.orcamento_aprovado - c.total_pago as falta_pagar,
  c.ultimo_lancamento,
  u.categoria_id,
  u.modelo_id
from (
  select
    unidade_id,
    numero_os,
    tipo_servico_id,
    linha,
    max(orcamento_aprovado) as orcamento_aprovado,
    sum(valor_pago) as total_pago,
    max(data) as ultimo_lancamento,
    bool_or(estorno_de is not null) as tem_estorno
  from lancamentos
  group by unidade_id, numero_os, tipo_servico_id, linha
) c
left join tipos_servico ts on ts.id = c.tipo_servico_id
join lateral (
  select categoria_id, modelo_id
  from lancamentos l
  where l.unidade_id = c.unidade_id and l.numero_os = c.numero_os
    and l.tipo_servico_id = c.tipo_servico_id and l.linha = c.linha
  order by l.criado_em desc
  limit 1
) u on true
where c.orcamento_aprovado - c.total_pago > 0
  and not c.tem_estorno;


-- 6) Valores (diário/semanal/mensal): estorno só desconta do "Pago" ---
create or replace function valores_por_periodo(data_inicio date, data_fim_excl date, linha_param linha_tipo default null)
returns table (
  unidade_id uuid,
  unidade_nome text,
  linha linha_tipo,
  orcamento_aprovado numeric,
  valor_pago numeric,
  falta_pagar numeric,
  qtd_os bigint
)
language sql
security definer
set search_path = public
stable
as $$
  with base as (
    select *
    from lancamentos
    where data >= data_inicio
      and data < data_fim_excl
      and (linha_param is null or linha = linha_param)
  ),
  -- fase 66: estorno entra só no "Pago" (negativo, na data do estorno);
  -- não conta OS nem mexe em orçamento/falta pagar
  pagos as (
    select unidade_id, linha, sum(valor_pago) as valor_pago,
      count(distinct numero_os) filter (where estorno_de is null) as qtd_os
    from base group by unidade_id, linha
  ),
  -- orçamento e saldo calculados por OS + tipo de serviço, pra não
  -- misturar o saldo de uma taxa sem orçamento com o de outra OS
  os_unicas as (
    select unidade_id, linha, numero_os, tipo_servico_id,
      max(orcamento_aprovado) as orcamento_aprovado,
      sum(valor_pago) as valor_pago_os
    from base where estorno_de is null group by unidade_id, linha, numero_os, tipo_servico_id
  ),
  orcamentos as (
    select unidade_id, linha, sum(orcamento_aprovado) as orcamento_aprovado
    from os_unicas
    group by unidade_id, linha
  ),
  saldos as (
    select unidade_id, linha,
      sum(greatest(orcamento_aprovado - valor_pago_os, 0)) as falta_pagar
    from os_unicas
    group by unidade_id, linha
  )
  select
    u.id as unidade_id,
    u.nome as unidade_nome,
    l.linha,
    coalesce(o.orcamento_aprovado, 0) as orcamento_aprovado,
    coalesce(p.valor_pago, 0) as valor_pago,
    coalesce(s.falta_pagar, 0) as falta_pagar,
    coalesce(p.qtd_os, 0) as qtd_os
  from unidades u
  cross join (select unnest(enum_range(null::linha_tipo)) as linha) l
  left join pagos p on p.unidade_id = u.id and p.linha = l.linha
  left join orcamentos o on o.unidade_id = u.id and o.linha = l.linha
  left join saldos s on s.unidade_id = u.id and s.linha = l.linha
  where u.ativo = true
    and ((l.linha = 'ci' and u.atende_ci) or (l.linha = 'ih' and u.atende_ih))
    and (linha_param is null or l.linha = linha_param);
$$;

-- 7) Duplicidades: estorno não é lançamento repetido ---------
create or replace function duplicidades_os(unidade_ids uuid[] default null)
returns table (
  id uuid,
  numero_os text,
  unidade_id uuid,
  unidade_nome text,
  linha linha_tipo,
  tipo_servico_id uuid,
  tipo_servico_nome text,
  categoria_nome text,
  data date,
  valor_pago numeric,
  orcamento_aprovado numeric,
  forma_pagamento text,
  formas_pagamento jsonb,
  atendente_nome text,
  atendente_login text,
  criado_em timestamptz,
  nivel int,
  qtd_no_grupo bigint
)
language sql stable as $$
  with grupos as (
    select unidade_id, numero_os, count(*) as qtd
    from lancamentos
    where estorno_de is null
    group by unidade_id, numero_os
    having count(*) > 1
  )
  select
    l.id, l.numero_os, l.unidade_id, un.nome as unidade_nome, l.linha,
    l.tipo_servico_id, ts.nome as tipo_servico_nome, c.nome as categoria_nome,
    l.data, l.valor_pago, l.orcamento_aprovado,
    l.forma_pagamento, l.formas_pagamento,
    us.nome_completo as atendente_nome, us.login as atendente_login,
    l.criado_em,
    (
      select max(
        case
          when l2.tipo_servico_id is not distinct from l.tipo_servico_id
           and l2.valor_pago is not distinct from l.valor_pago
           and l2.data is not distinct from l.data then 4
          when l2.tipo_servico_id is not distinct from l.tipo_servico_id
           and l2.valor_pago is not distinct from l.valor_pago then 3
          when l2.tipo_servico_id is not distinct from l.tipo_servico_id then 2
          else 1
        end
      )
      from lancamentos l2
      where l2.unidade_id = l.unidade_id and l2.numero_os = l.numero_os and l2.id <> l.id and l2.estorno_de is null
    ) as nivel,
    g.qtd as qtd_no_grupo
  from lancamentos l
  join grupos g on g.unidade_id = l.unidade_id and g.numero_os = l.numero_os
  join unidades un on un.id = l.unidade_id
  left join tipos_servico ts on ts.id = l.tipo_servico_id
  left join categorias c on c.id = l.categoria_id
  join usuarios us on us.id = l.atendente_id
  where l.estorno_de is null
    and (unidade_ids is null or array_length(unidade_ids, 1) is null or l.unidade_id = any(unidade_ids))
  order by l.unidade_id, l.numero_os, l.data desc;
$$;

create or replace function contar_duplicidades_pendentes(unidade_ids uuid[] default null)
returns integer
language sql stable as $$
  select count(*)::int
  from (
    select l.unidade_id, l.numero_os
    from lancamentos l
    where l.estorno_de is null
      and (unidade_ids is null or array_length(unidade_ids, 1) is null or l.unidade_id = any(unidade_ids))
    group by l.unidade_id, l.numero_os
    having count(*) > 1
  ) g
  where not exists (
    select 1 from duplicidades_revisadas r
    where r.unidade_id = g.unidade_id and r.numero_os = g.numero_os
  );
$$;

create or replace function notificar_duplicidade_os()
returns trigger as $$
declare
  qtd int;
  destinatario record;
begin
  if new.estorno_de is not null then return new; end if; -- fase 66: estorno não é duplicidade
  select count(*) into qtd from lancamentos where unidade_id = new.unidade_id and numero_os = new.numero_os and estorno_de is null;
  if qtd = 2 then
    for destinatario in
      select us.id
      from usuarios us
      join usuario_unidades uu on uu.usuario_id = us.id
      where uu.unidade_id = new.unidade_id
        and us.cargo in ('gerencia', 'supervisao')
        and us.ativo = true
    loop
      insert into notificacoes_duplicidade (unidade_id, numero_os, usuario_id)
      values (new.unidade_id, new.numero_os, destinatario.id);
    end loop;
  end if;
  return new;
end;
$$ language plpgsql security definer;

-- 8) Balão de "Novo lançamento": não dispara para estorno ----
create or replace function notificar_novo_lancamento()
returns trigger as $$
declare
  unidade_nome text;
  login_atendente text;
begin
  -- fase 66: estorno não vira balão de "Novo lançamento" (o painel de TV atualiza no reforço de 10 min)
  if new.estorno_de is not null then
    return new;
  end if;
  select nome into unidade_nome from unidades where id = new.unidade_id;
  select login into login_atendente from usuarios where id = new.atendente_id;

  perform realtime.send(
    jsonb_build_object(
      'unidade', coalesce(unidade_nome, '—'),
      'login', coalesce(login_atendente, '—'),
      'valor', new.valor_pago
    ),
    'novo_lancamento',   -- nome do evento
    'celebracoes',        -- canal (tópico) público
    false                 -- false = público, não exige autorização por linha
  );

  return new;
end;
$$ language plpgsql security definer;

-- 9) Taxas do cartão: estorno não gera taxa --------------------
create or replace function _taxas_pagamentos(p_unidade_ids uuid[], p_inicio date, p_fim_excl date)
returns table (
  lancamento_id uuid,
  unidade_id uuid,
  data date,
  numero_os text,
  valor_lancamento numeric,
  forma text,
  parcelas int,
  bandeira text,
  valor numeric,
  tipo_taxa text,
  taxa numeric,
  valor_taxa numeric
)
language sql stable security definer set search_path = public as $$
  with base as (
    select
      l.id, l.unidade_id, l.data, l.numero_os, l.valor_pago,
      upper(coalesce(f.item->>'forma_pagamento', l.forma_pagamento)) as forma,
      case when f.item is not null then nullif(f.item->>'parcelas', '')::int else l.parcelas end as parcelas,
      case when f.item is not null then nullif(f.item->>'bandeira', '') else l.bandeira end as bandeira,
      case when f.item is not null then coalesce(nullif(f.item->>'valor', '')::numeric, 0) else l.valor_pago end as valor
    from lancamentos l
    left join lateral (
      select e as item
      from jsonb_array_elements(
        case when jsonb_typeof(l.formas_pagamento) = 'array' then l.formas_pagamento else '[]'::jsonb end
      ) e
    ) f on true
    where l.data >= p_inicio and l.data < p_fim_excl
      and (p_unidade_ids is null or l.unidade_id = any(p_unidade_ids))
  ),
  classificado as (
    select b.*,
      case
        when b.forma in ('DÉBITO', 'DEBITO') then 'debito'
        when b.forma in ('CRÉDITO', 'CREDITO', 'LINK DE PAGAMENTO') then 'credito'
        else null
      end as tipo_taxa,
      case
        when b.forma in ('DÉBITO', 'DEBITO') then 1
        else greatest(1, least(12, coalesce(b.parcelas, 1)))
      end as parcelas_taxa
    from base b
  )
  select
    c.id, c.unidade_id, c.data, c.numero_os, c.valor_pago,
    c.forma, case when c.tipo_taxa = 'credito' then c.parcelas_taxa else null end, c.bandeira,
    c.valor, c.tipo_taxa,
    case when c.valor < 0 then 0 else coalesce(t.taxa, 0) end as taxa,
    case when c.valor < 0 then 0 else round(c.valor * coalesce(t.taxa, 0) / 100, 2) end as valor_taxa
  from classificado c
  left join lateral (
    select tc.taxa from taxas_cartao tc
    where tc.tipo = c.tipo_taxa and tc.parcelas = c.parcelas_taxa and tc.vigencia_inicio <= c.data
    order by tc.vigencia_inicio desc
    limit 1
  ) t on c.tipo_taxa is not null;
$$;
