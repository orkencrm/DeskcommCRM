/**
 * A LEITURA do painel de vendas — a mesma para a tela
 * (`/api/v1/reports/painel-de-vendas`) e para o arquivo
 * (`/api/v1/reports/painel-de-vendas/export`). Uma leitura só, para o número do
 * Excel nunca divergir do número da tela.
 *
 * Client de SESSÃO: `fn_can_view_lead` recorta o que cada pessoa vê. O
 * `organization_id` vai explícito em toda consulta e vem do cookie validado.
 */
import { normalizarTagDoRelatorio } from "@/lib/relatorios/comercial";
import { janelaDoRelatorio } from "@/lib/relatorios/janela";
import {
  montarPainelDeVendas,
  type GranularidadeDoPainel,
  type NegocioDaVenda,
  type NegocioDoPainel,
  type VendaRegistradaDoPainel,
} from "@/lib/relatorios/painel-de-vendas";
import { MOEDA_PADRAO } from "@/lib/money";
import { lerPaginado } from "@/lib/supabase/pagina";
import type { createClient } from "@/lib/supabase/server";
import { nomesDosAtendentes } from "@/lib/users/nome-do-atendente";

export type VendaRegistradaLida = VendaRegistradaDoPainel & { observacao?: string | null };

export async function lerPainelDeVendas(entrada: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
  moedaDaOrg: string | null | undefined;
  de: string;
  ate: string;
  tz: string;
  pipelineId?: string | null;
  tag?: string | null;
  /** Força a série por dia ou por mês. Ausente = decide pelo tamanho da janela. */
  granularidade?: GranularidadeDoPainel;
  /** Quantas vendas a lista traz. Ausente = o limite da tela. */
  limiteDaLista?: number;
}) {
  const { supabase, orgId, moedaDaOrg, de, ate, tz, pipelineId, tag, granularidade, limiteDaLista } = entrada;
  const janela = janelaDoRelatorio(de, ate, tz);

  // ─── 1. Negócios ganhos e perdidos fechados na janela ─────────────────────
  // Um ganho só conta sem venda registrada em QUALQUER data. Traz uma linha por negócio
  // (`limit(1)`) para o teto de linhas do PostgREST não esconder as vendas de outro negócio.
  type NegocioDaConsulta = NegocioDoPainel & { vendas_registradas: { id: string }[] };
  const leitura = await lerPaginado<NegocioDaConsulta>(async (inicio, fim, contar) => {
    const { data, error, count } = await supabase
      .from("crm_leads")
      .select(
        "id, status, closed_at, value_cents, currency, pipeline_id, tags, contact_id, title, owner_user_id, lost_reason, vendas_registradas(id)",
        contar ? { count: "exact" } : undefined,
      )
      .eq("organization_id", orgId)
      .eq("vendas_registradas.organization_id", orgId)
      .limit(1, { referencedTable: "vendas_registradas" })
      .in("status", ["won", "lost"])
      .gte("closed_at", janela.from)
      .lt("closed_at", janela.to)
      .order("closed_at", { ascending: false })
      .order("id", { ascending: true })
      .range(inicio, fim);
    return { data: (data ?? []) as NegocioDaConsulta[], error, count: count ?? null };
  });
  if (leitura.erro) {
    // O erro SOBE: engolir transformaria falha de leitura em "não houve venda".
    return { erro: leitura.erro };
  }

  // ─── 2. Vendas registradas com DATA dentro do período ────────────────────
  const registradas = await lerPaginado<VendaRegistradaDoPainel>(async (inicio, fim, contar) => {
    const { data, error, count } = await supabase
      .from("vendas_registradas")
      .select("id, lead_id, contact_id, valor_cents, currency, data, tags, created_by, observacao", contar ? { count: "exact" } : undefined)
      .eq("organization_id", orgId)
      .gte("data", de)
      .lte("data", ate)
      .order("data", { ascending: false })
      .order("id", { ascending: true })
      .range(inicio, fim);
    return { data: (data ?? []) as VendaRegistradaDoPainel[], error, count: count ?? null };
  });
  if (registradas.erro) return { erro: registradas.erro };

  // ─── 3. O negócio de cada venda registrada (funil, tags, título) ─────────
  const negociosDasVendas = new Map<string, NegocioDaVenda>();
  const idsDosNegocios = [...new Set(registradas.linhas.map((v) => v.lead_id).filter((id): id is string => !!id))];
  for (let i = 0; i < idsDosNegocios.length; i += LOTE) {
    const { data, error } = await supabase
      .from("crm_leads")
      .select("id, pipeline_id, tags, title, contact_id")
      .eq("organization_id", orgId)
      .in("id", idsDosNegocios.slice(i, i + LOTE));
    if (error) return { erro: error.message };
    for (const n of (data ?? []) as Array<NegocioDaVenda & { id: string }>) negociosDasVendas.set(n.id, n);
  }

  // ─── 4. Quais negócios GANHOS da janela têm venda registrada (qualquer data) ─
  const comVendaRegistrada = new Set<string>();
  for (const negocio of leitura.linhas) {
    if (negocio.status === "won" && negocio.id && negocio.vendas_registradas.length > 0) {
      comVendaRegistrada.add(negocio.id);
    }
  }

  const painel = montarPainelDeVendas({
    negocios: leitura.linhas,
    janela,
    moedaDaOrganizacao: moedaDaOrg?.trim() || MOEDA_PADRAO,
    filtro: {
      pipeline_id: pipelineId ?? null,
      tag: tag ? normalizarTagDoRelatorio(tag) : null,
    },
    vendasRegistradas: registradas.linhas,
    negociosDasVendas,
    negociosComVendaRegistrada: comVendaRegistrada,
    granularidade,
    limiteDaLista,
  });

  // ─── 5. Os nomes que a tela escreve: clientes e funis ───────────────────
  const idsDeContato = [
    ...new Set([
      ...painel.lista.map((v) => v.contact_id),
      ...painel.rankings.clientes.map((c) => c.chave),
    ].filter((id): id is string => !!id)),
  ];
  const contatos: Record<string, { display_name: string | null; name: string | null; phone_number: string | null }> = {};
  for (let i = 0; i < idsDeContato.length; i += LOTE) {
    const { data, error } = await supabase
      .from("contacts")
      .select("id, display_name, name, phone_number")
      .eq("organization_id", orgId)
      .in("id", idsDeContato.slice(i, i + LOTE));
    if (error) return { erro: error.message };
    for (const c of (data ?? []) as Array<{ id: string; display_name: string | null; name: string | null; phone_number: string | null }>) {
      contatos[c.id] = { display_name: c.display_name, name: c.name, phone_number: c.phone_number };
    }
  }
  const idsDeFunil = [
    ...new Set([
      ...painel.opcoes.pipeline_ids,
      ...painel.lista.map((v) => v.pipeline_id),
      ...painel.rankings.funis.map((f) => f.chave),
    ].filter((id): id is string => !!id)),
  ];
  const nomesDosFunis: Record<string, string | null> = {};
  if (idsDeFunil.length > 0) {
    const { data, error } = await supabase
      .from("crm_pipelines")
      .select("id, name")
      .eq("organization_id", orgId)
      .in("id", idsDeFunil);
    if (error) return { erro: error.message };
    for (const f of (data ?? []) as Array<{ id: string; name: string | null }>) nomesDosFunis[f.id] = f.name?.trim() || null;
  }

  // ─── 6. O nome de quem vendeu (só membros da empresa; só o nome) ─────────
  const nomesDosVendedores = await nomesDosAtendentes(
    orgId,
    painel.lista.map((v) => v.vendedor_user_id),
  );
  const vendedores: Record<string, string | null> = Object.fromEntries(nomesDosVendedores);

  return {
    erro: null,
    janela,
    painel,
    contatos,
    nomesDosFunis,
    vendedores,
    registradas: registradas.linhas as VendaRegistradaLida[],
    truncado: leitura.truncado || registradas.truncado,
  };
}

/** Quantos ids entram em cada `.in(...)`: a URL do PostgREST não cresce sem teto. */
const LOTE = 200;
