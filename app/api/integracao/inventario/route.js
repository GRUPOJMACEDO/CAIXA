// INTEGRAÇÃO COM O SISTEMA DE INVENTÁRIO (02/11/2026) — SÓ LEITURA.
// O robô do Inventário (PC) chama esta rota para saber quanto o cliente pagou em cada OS.
//   GET /api/integracao/inventario?desde=2026-01-01[&ate=2026-12-31]
//   Cabeçalho obrigatório: x-chave-inventario: <INVENTARIO_API_CHAVE>
// Devolve os lançamentos SOMADOS por unidade + dia + número da OS + tipo de serviço + forma de pagamento.
// Não grava nada, não altera nada e não devolve nome/CPF/telefone de cliente.
// Variáveis no Vercel do CAIXA: INVENTARIO_API_CHAVE (a senha da integração, você escolhe)
// e SUPABASE_SERVICE_ROLE_KEY (a mesma já usada para criar usuários).
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// 11/11/2026: SEM CACHE. O Next 14 / Vercel guardava a resposta do Supabase (Data Cache) e a rota
// devolvia sempre os mesmos lançamentos (parados em 07/11). Agora cada chamada lê o banco de novo.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;
export const maxDuration = 60;

// cliente só desta rota, com fetch "no-store" (não mexe no lib/supabaseAdmin.js usado pelo resto do CAIXA)
function supabaseSemCache() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada no Vercel do CAIXA.");
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: (u, o = {}) => fetch(u, { ...o, cache: "no-store" }) }
  });
}

const PAGINA = 1000;
const dataOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");

export async function GET(request) {
  const chave = process.env.INVENTARIO_API_CHAVE;
  if (!chave || chave.length < 16) {
    return NextResponse.json({ erro: "Integração desligada: configure INVENTARIO_API_CHAVE (16+ caracteres) no Vercel do CAIXA." }, { status: 503 });
  }
  if (request.headers.get("x-chave-inventario") !== chave) {
    return NextResponse.json({ erro: "Chave inválida." }, { status: 401 });
  }
  const url = new URL(request.url);
  const desde = url.searchParams.get("desde");
  const ate = url.searchParams.get("ate");
  if (!dataOk(desde) || (ate && !dataOk(ate))) {
    return NextResponse.json({ erro: "Informe desde=AAAA-MM-DD (e, se quiser, ate=AAAA-MM-DD)." }, { status: 400 });
  }
  try {
    const admin = supabaseSemCache();
    const [{ data: unidades, error: e1 }, { data: tipos, error: e2 }, { data: cats, error: e3 }] = await Promise.all([
      admin.from("unidades").select("id, nome, codigo"),
      admin.from("tipos_servico").select("id, nome, categoria_id"),
      admin.from("categorias").select("id, nome")
    ]);
    if (e1 || e2 || e3) throw new Error((e1 || e2 || e3).message);
    const nomeCat = new Map((cats || []).map((c) => [c.id, c.nome]));
    const idxU = new Map((unidades || []).map((u, i) => [u.id, i]));
    const idxT = new Map((tipos || []).map((t, i) => [t.id, i]));

    // soma por unidade + dia + OS + tipo + forma de pagamento
    const soma = new Map();
    let lidas = 0;
    for (let de = 0; ; de += PAGINA) {
      let q = admin.from("lancamentos")
        .select("id, unidade_id, data, numero_os, tipo_servico_id, forma_pagamento, valor_pago")
        .gte("data", desde).order("data", { ascending: true }).order("id", { ascending: true }).range(de, de + PAGINA - 1);
      if (ate) q = q.lte("data", ate);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      for (const l of data || []) {
        const k = `${idxU.get(l.unidade_id) ?? -1}|${l.data}|${String(l.numero_os || "").trim().toUpperCase()}|${idxT.get(l.tipo_servico_id) ?? -1}|${l.forma_pagamento || ""}`;
        const s = soma.get(k) || [0, 0];
        s[0] += Number(l.valor_pago) || 0; s[1]++;
        soma.set(k, s);
      }
      lidas += (data || []).length;
      if (!data || data.length < PAGINA) break;
    }
    const linhas = [...soma.entries()].map(([k, [v, n]]) => {
      const [u, dia, os, t, pag] = k.split("|");
      return [Number(u), dia, os, Number(t), pag, Math.round(v * 100) / 100, n];
    });
    return NextResponse.json({
      versao: 1, gerado_em: new Date().toISOString(), desde, ate: ate || null, lancamentos: lidas,
      campos: ["unidade", "data", "numero_os", "tipo", "forma_pagamento", "valor_pago", "lancamentos"],
      unidades: (unidades || []).map((u) => ({ nome: u.nome, codigo: u.codigo })),
      tipos: (tipos || []).map((t) => ({ nome: t.nome, categoria: nomeCat.get(t.categoria_id) || "" })),
      linhas
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ erro: String(e?.message || e) }, { status: 500 });
  }
}
