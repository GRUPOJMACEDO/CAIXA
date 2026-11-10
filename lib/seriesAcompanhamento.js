// Séries dos gráficos de Acompanhamento conforme o filtro do topo (fase 64):
// - CI + IH: uma linha por unidade (soma das duas)
// - CI ou IH: uma linha por unidade, só daquela linha (o banco já filtra)
// - Detalhado: uma linha por unidade + CI/IH separadas
export function montarSeries(selecionadas, unidades, detalhar) {
  const series = [];
  selecionadas.forEach((unidadeId) => {
    const u = unidades.find((x) => x.id === unidadeId);
    const nome = u?.nome || unidadeId;
    if (!detalhar) {
      series.push({ chave: unidadeId, nome, unidadeId, linha: null });
      return;
    }
    const linhas = [];
    if (u?.atende_ci !== false) linhas.push("ci");
    if (u?.atende_ih) linhas.push("ih");
    if (linhas.length === 0) linhas.push("ci");
    linhas.forEach((linha) => series.push({ chave: `${unidadeId}|${linha}`, nome: `${nome} · ${linha.toUpperCase()}`, unidadeId, linha }));
  });
  return series;
}

export function somarSerie(linhasBanco, serie, dentroDoPeriodo) {
  return linhasBanco
    .filter((l) => l.unidade_id === serie.unidadeId && (!serie.linha || l.linha === serie.linha) && dentroDoPeriodo(l))
    .reduce((s, l) => s + Number(l.valor_pago), 0);
}

export function rotuloFiltroLinha(linhaFiltro, detalhar) {
  if (linhaFiltro === "ci") return "só CI";
  if (linhaFiltro === "ih") return "só IH";
  return detalhar ? "CI e IH separados" : "CI + IH";
}
