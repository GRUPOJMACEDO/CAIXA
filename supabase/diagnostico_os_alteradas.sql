-- ============================================================
-- DIAGNÓSTICO (só leitura — não altera nada)
-- Onde estão as OS O-00003994 -> 4176995796 e O-00004022 -> 4176998533?
-- Rode no SQL Editor do Supabase e mande o print dos 2 resultados.
-- Para outras OS, troque os números nas duas listas abaixo.
-- ============================================================

-- 1) Como os lançamentos estão HOJE no banco (qualquer unidade, linha ou data)
select
  l.numero_os, u.nome as unidade, l.linha, l.data,
  c.nome as categoria, ts.nome as tipo_servico,
  l.orcamento_aprovado, l.valor_pago, l.forma_pagamento,
  l.criado_em, l.alterado_em, l.id
from lancamentos l
join unidades u on u.id = l.unidade_id
left join categorias c on c.id = l.categoria_id
left join tipos_servico ts on ts.id = l.tipo_servico_id
where l.numero_os in ('O-00003994', '4176995796', 'O-00004022', '4176998533')
   or l.numero_os ilike '%3994%' or l.numero_os ilike '%4022%'
   or l.numero_os ilike '%995796%' or l.numero_os ilike '%998533%'
order by l.numero_os, l.data;

-- 2) Histórico (log do sistema): o que aconteceu com esses lançamentos
select
  la.criado_em at time zone 'America/Sao_Paulo' as quando,
  la.acao,
  us.login as quem,
  la.dados_antes->>'numero_os'  as os_antes,
  la.dados_depois->>'numero_os' as os_depois,
  la.dados_antes->>'data'       as data_antes,
  la.dados_depois->>'data'      as data_depois,
  la.dados_antes->>'linha'      as linha_antes,
  la.dados_depois->>'linha'     as linha_depois,
  (select nome from unidades where id = (la.dados_antes->>'unidade_id')::uuid)  as unidade_antes,
  (select nome from unidades where id = (la.dados_depois->>'unidade_id')::uuid) as unidade_depois,
  la.dados_depois->>'valor_pago' as valor_pago_depois,
  la.registro_id
from log_auditoria la
left join usuarios us on us.id = la.usuario_id
where la.tabela = 'lancamentos'
  and la.registro_id in (
    select registro_id from log_auditoria
    where tabela = 'lancamentos'
      and (coalesce(dados_antes->>'numero_os', '') in ('O-00003994', '4176995796', 'O-00004022', '4176998533')
        or coalesce(dados_depois->>'numero_os', '') in ('O-00003994', '4176995796', 'O-00004022', '4176998533'))
  )
order by la.registro_id, la.criado_em;
