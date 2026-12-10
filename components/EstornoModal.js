"use client";
import { useEffect, useState } from "react";
import { Undo2, AlertTriangle } from "lucide-react";
import Modal from "./Modal";
import CurrencyInput from "./CurrencyInput";
import { supabase } from "../lib/supabaseClient";
import { hojeBrasil } from "../lib/fusoHorario";
import { formatarDataBR, formatarMoedaSemSimbolo } from "../lib/formato";
import { FORMAS_PAGAMENTO } from "../lib/formasPagamento";

/**
 * Estorno de um lançamento (fase 66). Cria um lançamento NEGATIVO na data
 * do estorno, ligado à venda original — a venda em si não é alterada.
 * Total ou parcial; a soma dos estornos nunca passa do valor pago.
 */
export default function EstornoModal({ lancamento, onFechar, onConcluido }) {
  const [jaEstornado, setJaEstornado] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [valor, setValor] = useState("");
  const [forma, setForma] = useState("");
  const [data, setData] = useState(hojeBrasil());
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const valorPago = Number(lancamento.valor_pago) || 0;
  const disponivel = Math.max(0, Math.round((valorPago - jaEstornado) * 100) / 100);

  useEffect(() => {
    supabase
      .from("lancamentos")
      .select("valor_pago")
      .eq("estorno_de", lancamento.id)
      .then(({ data: estornos }) => {
        const total = (estornos || []).reduce((s, e) => s + -Number(e.valor_pago), 0);
        setJaEstornado(total);
        setValor(Math.max(0, Math.round((valorPago - total) * 100) / 100));
        setForma(lancamento.forma_pagamento && lancamento.forma_pagamento !== "MÚLTIPLAS" ? lancamento.forma_pagamento : "");
        setCarregando(false);
      });
  }, [lancamento.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirmar() {
    setErro("");
    const v = Number(valor) || 0;
    if (v <= 0) return setErro("Informe o valor do estorno.");
    if (v > disponivel + 0.001) return setErro(`O valor passa do que ainda pode ser estornado (R$ ${formatarMoedaSemSimbolo(disponivel)}).`);
    if (!forma) return setErro("Escolha como o valor foi devolvido ao cliente.");
    if (!motivo.trim()) return setErro("Informe o motivo do estorno.");
    if (!data || data < lancamento.data) return setErro(`A data do estorno não pode ser antes da venda (${formatarDataBR(lancamento.data)}).`);
    if (!window.confirm(`Confirmar estorno de R$ ${formatarMoedaSemSimbolo(v)} da OS ${lancamento.numero_os}?\n\nO valor sai dos resultados do dia ${formatarDataBR(data)} e a OS deixa de aparecer no Contas a Receber.`)) return;
    setSalvando(true);
    const { error } = await supabase.rpc("estornar_lancamento", {
      p_lancamento_id: lancamento.id,
      p_valor: v,
      p_forma_pagamento: forma,
      p_motivo: motivo.trim(),
      p_data: data,
    });
    setSalvando(false);
    if (error) {
      const msg = error.message || "";
      setErro(msg.includes(":") ? msg.split(":").slice(1).join(":").trim() : "Erro ao estornar: " + msg);
      return;
    }
    onConcluido?.();
  }

  return (
    <Modal titulo={`Estornar OS ${lancamento.numero_os}`} subtitulo={lancamento.unidades?.nome} onFechar={onFechar}>
      {carregando ? (
        <p className="text-sm text-muted py-6 text-center">Carregando…</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div><p className="text-xs text-muted">Venda em</p><p className="font-medium">{formatarDataBR(lancamento.data)}</p></div>
            <div><p className="text-xs text-muted">Valor pago</p><p className="font-mono-num font-medium">R$ {formatarMoedaSemSimbolo(valorPago)}</p></div>
            <div>
              <p className="text-xs text-muted">Pode estornar</p>
              <p className="font-mono-num font-semibold text-danger">R$ {formatarMoedaSemSimbolo(disponivel)}</p>
              {jaEstornado > 0 && <p className="text-[11px] text-muted">já estornado R$ {formatarMoedaSemSimbolo(jaEstornado)}</p>}
            </div>
          </div>

          {disponivel <= 0 ? (
            <p className="text-sm text-muted">Esse lançamento já foi estornado por inteiro.</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="field-label">Valor do estorno</label>
                  <CurrencyInput valor={valor} onChange={setValor} />
                  <div className="flex gap-2 mt-1">
                    <button type="button" className="text-[11px] text-gold-strong hover:underline" onClick={() => setValor(disponivel)}>Total</button>
                  </div>
                </div>
                <div>
                  <label className="field-label">Devolvido em</label>
                  <select className="field-input" value={forma} onChange={(e) => setForma(e.target.value)}>
                    <option value="">Selecione…</option>
                    {FORMAS_PAGAMENTO.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Data do estorno</label>
                  <input type="date" className="field-input" value={data} min={lancamento.data} max={hojeBrasil()} onChange={(e) => setData(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="field-label">Motivo (obrigatório)</label>
                <textarea className="field-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex: cliente desistiu do conserto, produto devolvido, cobrança em duplicidade…" />
              </div>
              <div className="flex items-start gap-2 text-xs text-muted">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-[#C9752E]" />
                <p>
                  A venda original não é alterada. O estorno entra como um lançamento negativo na data escolhida (desconta dos resultados desse dia),
                  a OS sai do Contas a Receber e tudo fica no Relatório de estornos e no Log do sistema. Para desfazer, exclua o lançamento de estorno na Consulta.
                </p>
              </div>
              {erro && <div className="rounded-lg px-3 py-2 text-sm bg-danger-soft text-danger">{erro}</div>}
              <div className="flex justify-end gap-2">
                <button className="btn" onClick={onFechar}>Cancelar</button>
                <button className="btn-primary bg-danger hover:bg-danger flex items-center gap-1.5 disabled:opacity-40" onClick={confirmar} disabled={salvando}>
                  <Undo2 size={14} /> {salvando ? "Estornando…" : "Confirmar estorno"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
