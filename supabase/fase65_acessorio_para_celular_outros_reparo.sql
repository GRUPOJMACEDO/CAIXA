-- ============================================================
-- Fase 65 — Corrige 7 lançamentos de ACESSÓRIO para
--           Celular / CELULAR - OUTROS REPARO (pedido de 04/12/2026)
--
-- Motivo: o sistema de Inventário cruza pelo número da OS e ignora
-- lançamentos de acessório; com isso o custo ficava sem recebimento.
--
-- OS: 4177066902, 4176998658, 4177074864, 4177130771,
--     4177123475, 4177181807, 4177140803
--
-- O que muda: SÓ os lançamentos dessas OS que estão na categoria
-- Acessório (ou com tipo de serviço de acessório) passam para
-- categoria Celular + tipo CELULAR - OUTROS REPARO.
-- Valores, datas, formas de pagamento e atendente NÃO mudam.
-- Efeito combinado: essas vendas saem do dashboard/painel/prêmio de
-- Acessórios. Tudo fica registrado no Log do sistema.
--
-- Rode as 3 partes juntas no SQL Editor do Supabase.
-- Pode rodar de novo sem problema (na 2ª vez não acha nada pra mudar).
-- ============================================================

-- PARTE 1 — ANTES: como estão hoje
select 'ANTES' as momento, l.numero_os, u.nome as unidade, l.linha, l.data,
       c.nome as categoria, ts.nome as tipo_servico, l.valor_pago
from lancamentos l
join unidades u on u.id = l.unidade_id
left join categorias c on c.id = l.categoria_id
left join tipos_servico ts on ts.id = l.tipo_servico_id
where l.numero_os in ('4177066902','4176998658','4177074864','4177130771','4177123475','4177181807','4177140803')
order by l.numero_os, l.data;

-- PARTE 2 — A CORREÇÃO
do $$
declare
  v_tipo_id uuid;
  v_cat_id uuid;
  v_qtd_tipos int;
  v_alterados int;
begin
  select count(*) into v_qtd_tipos
  from tipos_servico ts join categorias c on c.id = ts.categoria_id
  where upper(ts.nome) in ('CELULAR - OUTROS REPARO', 'CELULAR - OUTROS REPAROS') and c.nome ilike 'celular';
  if v_qtd_tipos <> 1 then
    raise exception 'Não achei (ou achei mais de um) tipo "CELULAR - OUTROS REPARO" na categoria Celular: % encontrado(s). Nada foi alterado.', v_qtd_tipos;
  end if;

  select ts.id, ts.categoria_id into v_tipo_id, v_cat_id
  from tipos_servico ts join categorias c on c.id = ts.categoria_id
  where upper(ts.nome) in ('CELULAR - OUTROS REPARO', 'CELULAR - OUTROS REPAROS') and c.nome ilike 'celular';

  -- correção administrativa: dispensa as travas de categoria/tipo e saldo da OS
  perform set_config('caixa.admin_sem_travas', '1', true);

  update lancamentos l
     set tipo_servico_id = v_tipo_id,
         categoria_id    = v_cat_id,
         alterado_em     = now()
   where l.numero_os in ('4177066902','4176998658','4177074864','4177130771','4177123475','4177181807','4177140803')
     and (
       exists (select 1 from categorias c where c.id = l.categoria_id and c.nome ilike 'acess_rio')
       or exists (select 1 from tipos_servico ts where ts.id = l.tipo_servico_id and ts.nome ilike '%acess_rio%')
     );
  get diagnostics v_alterados = row_count;

  perform set_config('caixa.admin_sem_travas', '0', true);
  raise notice 'Lançamentos corrigidos: %', v_alterados;
end $$;

-- PARTE 3 — DEPOIS: confira (todas devem estar Celular / CELULAR - OUTROS REPARO)
select 'DEPOIS' as momento, l.numero_os, u.nome as unidade, l.linha, l.data,
       c.nome as categoria, ts.nome as tipo_servico, l.valor_pago
from lancamentos l
join unidades u on u.id = l.unidade_id
left join categorias c on c.id = l.categoria_id
left join tipos_servico ts on ts.id = l.tipo_servico_id
where l.numero_os in ('4177066902','4176998658','4177074864','4177130771','4177123475','4177181807','4177140803')
order by l.numero_os, l.data;
