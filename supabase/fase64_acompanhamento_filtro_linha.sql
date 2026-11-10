-- ============================================================
-- Fase 64 — Acompanhamento respeita o filtro CI / IH
--
-- A função valor_pago_por_dia (fase 60) somava CI e IH juntos,
-- então os botões CI + IH / CI / IH do topo não mudavam o gráfico
-- do Acompanhamento e do Acompanhamento semanal.
-- Agora ela recebe a linha (ci, ih ou nada = as duas) e devolve
-- também a coluna "linha", usada no modo "Detalhado".
--
-- Rode no SQL Editor do Supabase ANTES de publicar o site.
-- Pode rodar mais de uma vez.
-- ============================================================

drop function if exists valor_pago_por_dia(uuid[], date);

create or replace function valor_pago_por_dia(unidade_ids uuid[], data_inicio date, linha_param text default null)
returns table (unidade_id uuid, data date, linha text, valor_pago numeric)
language sql stable as $$
  select l.unidade_id, l.data, l.linha::text, coalesce(sum(l.valor_pago), 0) as valor_pago
  from lancamentos l
  where l.unidade_id = any(unidade_ids)
    and l.data >= data_inicio
    and (linha_param is null or l.linha::text = linha_param)
  group by l.unidade_id, l.data, l.linha
  order by l.unidade_id, l.data;
$$;
grant execute on function valor_pago_por_dia(uuid[], date, text) to authenticated;
