"use client";
import { useEffect, useMemo, useState } from "react";
import { Undo2, Store, Calendar, X, Lock, FileSpreadsheet, Printer, Hash, Wallet } from "lucide-react";
import AppShell from "../../../components/AppShell";
import SeletorSuspenso from "../../../components/SeletorSuspenso";
import BotaoAtualizar from "../../../components/BotaoAtualizar";
import BotaoAcao3D from "../../../components/BotaoAcao3D";
import { supabase } from "../../../lib/supabaseClient";
import { useSessao } from "../../../lib/SessaoContext";
import { podeEstornar } from "../../../lib/permissions";
import { formatarDataBR, formatarMoedaSemSimbolo } from "../../../lib/formato";
import { hojeBrasil } from "../../../lib/fusoHorario";

function diaSeguinte(iso) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}
const R$ = (v) => `R$ ${formatarMoedaSemSimbolo(v)}`;

function Conteudo() {
  const { usuario, unidades, linhaFiltro } = useSessao();
  const permitido = podeEstornar(usuario.cargo);
  const hoje = hojeBrasil();
  const [dataDe, setDataDe] = useState(hoje.slice(0, 7) + "-01");
  const [dataAte, setDataAte] = useState(hoje);
  const [unidadesSel, setUnidadesSel] = useState([]); // vazio = todas as que o login acessa
  const [linhas, setLinhas] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  async function carregar() {
    if (!permitido || !dataDe || !dataAte || dataDe > dataAte) return;
    setCarregando(true);
    setErro("");
    const { data, error } = await supabase.rpc("relatorio_estornos", {
      data_inicio: dataDe,
      data_fim_excl: diaSeguinte(dataAte),
      unidade_ids: unidadesSel.length ? unidadesSel : unidades.map((u) => u.id),
    });
    if (error) setErro(error.message);
    setLinhas(data || []);
    setCarregando(false);
  }

  useEffect(() => {
    carregar();
  }, [dataDe, dataAte, unidadesSel.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const exibidas = useMemo(() => (linhaFiltro ? linhas.filter((l) => l.linha === linhaFiltro) : linhas), [linhas, linhaFiltro]);
  const total = exibidas.reduce((s, l) => s + Number(l.valor_estornado), 0);
  const qtdOs = new Set(exibidas.map((l) => `${l.unidade_id}|${l.numero_os}`)).size;

  if (!permitido) {
    return (
      <div className="card p-8 max-w-lg text-center text-muted">
        <Lock size={22} className="mx-auto mb-2 opacity-60" />
        <p className="text-sm">Somente Supervisão, Gerência, ADM, Administrador e Diretor podem ver os estornos.</p>
      </div>
    );
  }

  async function exportarExcel() {
    const XLSX = await import("xlsx");
    const dados = exibidas.map((l) => ({
      "Data do estorno": formatarDataBR(l.data_estorno),
      Unidade: l.unidade_nome,
      Linha: (l.linha || "").toUpperCase(),
      "Nº OS": l.numero_os,
      Categoria: l.categoria_nome || "",
      "Tipo de serviço": l.tipo_servico_nome || "",
      "Data da venda": formatarDataBR(l.data_venda),
      "Valor da venda": Number(l.valor_venda),
      "Forma da venda": l.forma_venda || "",
      "Valor estornado": Number(l.valor_estornado),
      "Devolvido em": l.forma_devolucao || "",
      Motivo: l.motivo || "",
      "Estornado por": l.estornado_por || "",
      Atendente: l.atendente || "",
    }));
    const livro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(dados), "Estornos");
    XLSX.writeFile(livro, `estornos-${dataDe}_a_${dataAte}.xlsx`);
  }

  return (
    <div className="max-w-6xl">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted mb-1">Operação</p>
          <h1 className="font-display text-2xl font-semibold text-ink flex items-center gap-2">
            <Undo2 size={22} className="text-danger" /> Relatório de estornos
          </h1>
          <p className="text-sm text-muted mt-1">Estornos feitos no período (pela data do estorno). Para desfazer um estorno, exclua o lançamento de estorno na Consulta.</p>
        </div>
        <div className="flex items-center gap-2 print:hidden shrink-0">
          <BotaoAtualizar aoAtualizar={carregar} />
          <BotaoAcao3D icone={FileSpreadsheet} rotulo="Exportar Excel" onClick={exportarExcel} cor="teal" disabled={exibidas.length === 0} />
          <BotaoAcao3D icone={Printer} rotulo="Imprimir" onClick={() => window.print()} cor="ink" />
        </div>
      </div>

      <div className="card p-4 mb-5 flex flex-wrap items-end gap-4 print:hidden">
        <div className="flex items-end gap-2">
          <SeletorSuspenso
            rotulo="Unidades"
            icone={Store}
            opcoes={unidades.map((u) => ({ valor: u.id, rotulo: u.nome }))}
            selecionados={unidadesSel}
            onChange={setUnidadesSel}
            rotuloTudo="Todas as unidades"
            largura="w-72"
          />
          {unidadesSel.length > 0 && (
            <button type="button" className="btn inline-flex items-center gap-1.5 py-2" onClick={() => setUnidadesSel([])}>
              <X size={14} /> Limpar
            </button>
          )}
        </div>
        <div>
          <p className="text-[11px] font-semibold text-muted uppercase tracking-wide mb-1.5 flex items-center gap-1"><Calendar size={11} /> Data do estorno</p>
          <div className="flex items-center gap-2">
            <input type="date" className="field-input" value={dataDe} max={dataAte || undefined} onChange={(e) => setDataDe(e.target.value)} />
            <span className="text-sm text-muted">até</span>
            <input type="date" className="field-input" value={dataAte} min={dataDe || undefined} onChange={(e) => setDataAte(e.target.value)} />
          </div>
        </div>
      </div>

      {erro && <div className="mb-4 rounded-lg px-4 py-2.5 text-sm bg-danger-soft text-danger">Erro ao buscar: {erro}</div>}

      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="card p-4">
          <p className="text-xs text-muted mb-1 flex items-center gap-1"><Hash size={12} /> Estornos</p>
          <p className="font-mono-num text-xl font-semibold text-ink">{exibidas.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted mb-1 flex items-center gap-1"><Hash size={12} /> OS estornadas</p>
          <p className="font-mono-num text-xl font-semibold text-ink">{qtdOs}</p>
        </div>
        <div className="card p-4 border-2 border-danger/30">
          <p className="text-xs text-danger font-semibold mb-1 flex items-center gap-1"><Wallet size={12} /> Total estornado</p>
          <p className="font-mono-num text-xl font-bold text-danger">{R$(total)}</p>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wider text-muted border-b border-line">
              <td className="p-3">Estorno</td>
              <td className="p-3">Unidade</td>
              <td className="p-3">Nº OS</td>
              <td className="p-3">Tipo de serviço</td>
              <td className="p-3">Venda</td>
              <td className="p-3 text-right">Valor venda</td>
              <td className="p-3 text-right">Estornado</td>
              <td className="p-3">Devolvido em</td>
              <td className="p-3">Motivo</td>
              <td className="p-3">Por</td>
            </tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={10} className="p-4 text-muted">Carregando…</td></tr>}
            {!carregando && exibidas.length === 0 && <tr><td colSpan={10} className="p-4 text-muted">Nenhum estorno nesse período.</td></tr>}
            {!carregando &&
              exibidas.map((l) => (
                <tr key={l.estorno_id} className="border-t border-line align-top">
                  <td className="p-3 whitespace-nowrap">{formatarDataBR(l.data_estorno)}</td>
                  <td className="p-3">
                    {l.unidade_nome}
                    {l.linha === "ih" && <span className="ml-1 text-[9px] px-1.5 py-0.5 rounded font-medium bg-teal-soft text-teal">IH</span>}
                  </td>
                  <td className="p-3 font-mono-num">{l.numero_os}</td>
                  <td className="p-3">{l.tipo_servico_nome}</td>
                  <td className="p-3 whitespace-nowrap text-muted">{formatarDataBR(l.data_venda)} · {l.forma_venda || "—"}</td>
                  <td className="p-3 text-right font-mono-num">{R$(l.valor_venda)}</td>
                  <td className="p-3 text-right font-mono-num font-semibold text-danger">{R$(l.valor_estornado)}</td>
                  <td className="p-3 text-xs">{l.forma_devolucao}</td>
                  <td className="p-3 text-xs max-w-[240px] whitespace-pre-wrap">{l.motivo}</td>
                  <td className="p-3 text-xs text-muted">{l.estornado_por}</td>
                </tr>
              ))}
          </tbody>
          {!carregando && exibidas.length > 1 && (
            <tfoot>
              <tr className="border-t-2 border-line font-semibold bg-canvas/50">
                <td className="p-3" colSpan={6}>Total</td>
                <td className="p-3 text-right font-mono-num text-danger">{R$(total)}</td>
                <td colSpan={3}></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export default function RelatorioEstornosPage() {
  return (
    <AppShell>
      <Conteudo />
    </AppShell>
  );
}
