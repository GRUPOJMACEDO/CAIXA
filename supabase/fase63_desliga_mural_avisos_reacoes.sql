-- ============================================================
-- Fase 63 — Performance / cotas gratuitas
--
-- O site deixou de usar: Mural de mensagens, "Enviar aviso para
-- todos" e Reações. O Painel de TV passou a escutar o aviso
-- público "novo_lancamento" (que o banco já envia) em vez de
-- acompanhar a tabela de lançamentos inteira.
--
-- Este SQL:
-- 1) Tira do Realtime do Supabase as tabelas que ninguém mais
--    escuta (lancamentos, avisos_admin, mural_mensagens,
--    mural_notificacoes). Menos trabalho para o banco a cada
--    lançamento. NENHUM dado é apagado — as tabelas continuam lá.
-- 2) Cria um índice por data em lancamentos (Financeiro, Gráficos
--    e a integração do Inventário filtram só por data).
--
-- Pode rodar mais de uma vez. Rode no SQL Editor do Supabase
-- (depois da fase 62).
-- ============================================================

do $$
declare
  t text;
begin
  foreach t in array array['lancamentos', 'avisos_admin', 'mural_mensagens', 'mural_notificacoes'] loop
    if exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
      raise notice 'Realtime desligado para: %', t;
    end if;
  end loop;
end $$;

create index if not exists idx_lancamentos_data on lancamentos (data);

-- Conferência: o que continua no Realtime. O ideal é aparecer só
-- solicitacoes_senha e/ou notificacoes_duplicidade (os dois avisos
-- que o site ainda usa). Me mande o resultado se aparecer outra.
select tablename as tabelas_no_realtime
from pg_publication_tables
where pubname = 'supabase_realtime' and schemaname = 'public'
order by 1;
