// Matriz de permissões — Grupo J.Macedo

export const CARGOS = {
  OPERACIONAL: "operacional",
  SUPERVISAO: "supervisao",
  GERENCIA: "gerencia",
  ADM: "adm",
  ADMINISTRADOR: "administrador",
  DIRETOR: "diretor",
  AUDITORIA: "auditoria",
};

// Rótulos exibidos na tela — sempre com acentuação correta.
// O valor salvo no banco (enum) fica sem acento por segurança/compatibilidade.
export const CARGO_LABELS = {
  [CARGOS.OPERACIONAL]: "Operacional",
  [CARGOS.SUPERVISAO]: "Supervisão",
  [CARGOS.GERENCIA]: "Gerência",
  [CARGOS.ADM]: "ADM",
  [CARGOS.ADMINISTRADOR]: "Administrador",
  [CARGOS.DIRETOR]: "Diretor",
  [CARGOS.AUDITORIA]: "Auditoria",
};

export function rotuloCargo(cargo) {
  return CARGO_LABELS[cargo] || cargo;
}

export function podeAlterar(cargo, linha) {
  if ([CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADM, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo)) return true;
  if (cargo === CARGOS.OPERACIONAL && linha === "ih") return true;
  return false;
}

export function podeExcluir(cargo) {
  return [CARGOS.GERENCIA, CARGOS.ADM, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}

// Excluir lançamentos: Supervisão/Gerência/ADM/Administrador/Diretor, sempre com justificativa
export function podeExcluirLancamento(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADM, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}

// Data do lançamento no passado (retroativo)
export function podeLancarDataRetroativa(cargo, linha) {
  if ([CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADM, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo)) return true;
  if (cargo === CARGOS.OPERACIONAL && linha === "ih") return true;
  return false;
}

// ADM e Auditoria enxergam todas as unidades (uso geral / leitura), mas não mexem em Configurações
export function podeVerTodasUnidades(cargo) {
  return [CARGOS.ADM, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR, CARGOS.AUDITORIA].includes(cargo);
}

// Quantas unidades um cargo pode ter vinculadas no cadastro de usuário
export function limiteUnidadesPorCargo(cargo) {
  if (cargo === CARGOS.OPERACIONAL || cargo === CARGOS.SUPERVISAO) return 1;
  if (cargo === CARGOS.GERENCIA) return null; // sem limite definido, várias
  return null; // adm/administrador/diretor: todas, automaticamente
}

// --- Matriz de "Configurações" (cadastros) ---
export function podeConfigTiposServico(cargo) {
  return [CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
export function podeConfigCategorias(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
export function podeConfigModelos(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
export function podeConfigUnidades(cargo) {
  return [CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
// Cadastro de técnicos (dentro da tela de Unidades) — igual Categorias/Modelos
export function podeConfigTecnicos(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
export function podeConfigUsuarios(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
export function podeConfigMetas(cargo) {
  return [CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
// Log do sistema: Administrador vê tudo; Gerência vê o log das suas unidades.
export function podeVerLogAuditoria(cargo) {
  return [CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
// Solicitações de "esqueci minha senha" — mesma regra de acesso a Usuários
export function podeVerSolicitacoesSenha(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
// Manutenção do banco de dados: ação sensível, restrita só ao Administrador
export function podeVerManutencao(cargo) {
  return cargo === CARGOS.ADMINISTRADOR;
}
// Estatísticas do sistema: mesmo grupo de gestão de sempre
export function podeVerEstatisticas(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
// Auditoria de lançamentos em data retroativa: Administrador, Diretor e o
// próprio cargo Auditoria (é o motivo dele existir)
export function podeVerAuditoriaRetroativos(cargo) {
  return [CARGOS.ADMINISTRADOR, CARGOS.DIRETOR, CARGOS.AUDITORIA].includes(cargo);
}
// Exportar para Excel na Consulta — restrito a Gerência, Auditoria e
// Administrador (reduz consumo de banco/egress; evita exportações soltas
// por qualquer login).
export function podeExportarConsulta(cargo) {
  return [CARGOS.GERENCIA, CARGOS.AUDITORIA, CARGOS.ADMINISTRADOR].includes(cargo);
}
// Módulo Duplicidades — fica no menu Operação, não em Configurações.
// Supervisão e Gerência (donos da unidade), mais Administrador e Diretor.
export function podeVerDuplicidades(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}
export function podeRevisarDuplicidades(cargo) {
  return podeVerDuplicidades(cargo);
}
// "Pendências já quitadas" do Contas a Receber (excluir em massa):
// ação sensível, restrita só ao Administrador — igual Manutenção.
export function podeVerPendenciasQuitadas(cargo) {
  return cargo === CARGOS.ADMINISTRADOR;
}
// Contas a Receber: editar/excluir valores já lançados, excluir uma conta
// mesmo com valor pago e dar baixa referenciando outra OS — ação sensível,
// só Administrador.
export function podeAlterarContasAReceber(cargo) {
  return cargo === CARGOS.ADMINISTRADOR;
}
// Corrigir o orçamento de uma conta (Contas a Receber e Consulta) — liberado
// também pra Gerência, além do Administrador.
export function podeCorrigirOrcamentoCr(cargo) {
  return [CARGOS.ADMINISTRADOR, CARGOS.GERENCIA].includes(cargo);
}

// Menu Financeiro (Taxas do Cartão e Dashboard de Taxas): só Administrador e Diretor (fase 61)
export function podeVerFinanceiro(cargo) {
  return [CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}

// Estorno de lançamento e Relatório de estornos (fase 66) — mesmo grupo que exclui lançamento
export function podeEstornar(cargo) {
  return [CARGOS.SUPERVISAO, CARGOS.GERENCIA, CARGOS.ADM, CARGOS.ADMINISTRADOR, CARGOS.DIRETOR].includes(cargo);
}

export function temAcessoConfiguracoes(cargo) {
  return (
    podeConfigTiposServico(cargo) ||
    podeConfigCategorias(cargo) ||
    podeConfigModelos(cargo) ||
    podeConfigUnidades(cargo) ||
    podeConfigUsuarios(cargo) ||
    podeConfigMetas(cargo) ||
    podeVerEstatisticas(cargo) ||
    podeVerAuditoriaRetroativos(cargo) ||
    podeVerPendenciasQuitadas(cargo)
  );
}

// mantidos por compatibilidade com telas já existentes
export const podeCadastrarTipoServicoOuModelo = podeConfigModelos;
export const podeCadastrarUsuarioOuUnidade = podeConfigUnidades;
export const podeEditarMeta = podeConfigMetas;
