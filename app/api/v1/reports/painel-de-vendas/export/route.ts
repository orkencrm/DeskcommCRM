/**
 * GET /api/v1/reports/painel-de-vendas/export — as vendas da tela de Vendas num
 * arquivo que o Excel abre: uma linha por venda, com o MESMO período e o mesmo
 * recorte (funil e tag) escolhidos na tela. Sem o limite de linhas da lista.
 *
 * A leitura é `lerPainelDeVendas`, a mesma da tela. Piso `manager`, como as
 * outras exportações: o arquivo leva clientes e valores para fora do sistema.
 * O audit registra que o arquivo saiu e quantas linhas, nunca o conteúdo.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { comIdDaRequisicao, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { rotuloDoContato } from "@/lib/contacts/rotulo-do-contato";
import { traduzir } from "@/lib/i18n/dicionario";
import { periodoPadrao, periodoPassaDoTeto } from "@/lib/relatorios/janela";
import { lerPainelDeVendas } from "@/lib/relatorios/painel-de-vendas-leitura";
import { csvDasVendas, type LinhaDeVenda } from "@/lib/relatorios/vendas-do-painel-csv";
import { createClient } from "@/lib/supabase/server";
import { rotuloDoMembro } from "@/lib/users/rotulo-do-atendente";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  de: z.iso.date().optional(),
  ate: z.iso.date().optional(),
  pipeline_id: z.uuid().optional(),
  tag: z.string().trim().min(1).max(100).optional(),
  todos: z.literal("1").optional(),
});

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "reports" });
  if (!authz.ok) return authz.response;
  const { org } = authz;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    de: url.searchParams.get("de") || undefined,
    ate: url.searchParams.get("ate") || undefined,
    pipeline_id: url.searchParams.get("pipeline_id") || undefined,
    tag: url.searchParams.get("tag") || undefined,
    todos: url.searchParams.get("todos") || undefined,
  });
  if (!parsed.success) return fail("validation_failed", t("Query inválida."), 422, { requestId });

  const tz = org.timezone ?? "UTC";
  const padrao = periodoPadrao(new Date(), tz);
  const de = parsed.data.de ?? padrao.de;
  const ate = parsed.data.ate ?? padrao.ate;
  if (de > ate) return fail("validation_failed", t("A data inicial é depois da final."), 422, { requestId });
  if (!parsed.data.todos && periodoPassaDoTeto(de, ate)) {
    return fail("validation_failed", t("O período é maior do que este relatório cobre."), 422, { requestId });
  }

  const supabase = await createClient();
  const lido = await lerPainelDeVendas({
    supabase,
    orgId: org.orgId,
    moedaDaOrg: org.currency,
    de,
    ate,
    tz,
    pipelineId: parsed.data.pipeline_id,
    tag: parsed.data.tag,
    limiteDaLista: Number.MAX_SAFE_INTEGER,
  });
  if (lido.erro !== null) return fail("internal_error", lido.erro, 500, { requestId });

  const observacoes = new Map(lido.registradas.map((v) => [v.id, v.observacao ?? ""]));

  // A MESMA régua de rótulo de membro da tela.
  const nomeDoVendedor = (id: string) => {
    const nome = lido.vendedores[id] ?? null;
    return rotuloDoMembro({ full_name: nome, email: null, user_id: id }, t);
  };

  const linhas: LinhaDeVenda[] = lido.painel.lista.map((v) => {
    const contato = v.contact_id ? lido.contatos[v.contact_id] : undefined;
    return {
      dia: v.dia,
      cliente: contato ? rotuloDoContato(contato, t) : t("Sem contato"),
      telefone: contato?.phone_number ?? null,
      centavos: v.centavos,
      moeda: lido.painel.moeda,
      vendedor: v.vendedor_user_id
        ? nomeDoVendedor(v.vendedor_user_id)
        : t("Sem vendedor"),
      funil: v.pipeline_id ? (lido.nomesDosFunis[v.pipeline_id] ?? "") : "",
      negocio: v.titulo ?? "",
      tags: v.tags,
      observacao: v.origem === "registrada" ? (observacoes.get(v.id) ?? "") : "",
      origem: v.origem,
    };
  });

  await audit({
    action: "reports.sales_exported",
    actorUserId: authz.user.id,
    organizationId: org.orgId,
    resourceType: "report",
    resourceId: null,
    requestId,
    metadata: {
      actor_type: "user",
      formato: "csv",
      relatorio: "painel_de_vendas",
      total: linhas.length,
      janela: { de, ate },
      filtros: { funil: parsed.data.pipeline_id ?? null, tag: parsed.data.tag ?? null },
      truncado: lido.truncado,
    },
  });

  return comIdDaRequisicao(
    new Response(csvDasVendas(linhas), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="vendas-${de}_a_${ate}.csv"`,
        "Cache-Control": "no-store",
      },
    }),
    requestId,
  );
}
