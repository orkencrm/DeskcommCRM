/**
 * GET /api/v1/reports/painel-de-vendas — os cartões e a série do painel de
 * vendas.
 *
 * A conta e as réguas (o que é venda, valor vendido, ticket médio, conversão e
 * série) estão em `lib/relatorios/painel-de-vendas.ts`, que é o contrato desta
 * rota. Aqui só se lê e se monta.
 *
 * ─── A mesma janela do Faturamento ──────────────────────────────────────────
 *
 * `de`/`ate` são DATAS (AAAA-MM-DD) na parede da organização, com o mesmo
 * padrão (mês corrente), o mesmo teto (`periodoPassaDoTeto`) e a mesma janela
 * semiaberta de `/api/v1/reports/comercial`. O painel e a lista de vendas logo
 * abaixo dele, na mesma tela, respondem ao mesmo período — nunca a dois.
 *
 * ─── Uma consulta ───────────────────────────────────────────────────────────
 *
 * Ganhos E perdidos fechados na janela, numa leitura paginada (`lerPaginado`,
 * teto declarado em `truncado`). Os perdidos entram só para a conversão.
 *
 * ─── SÓ LEITURA, e o escopo é a RLS ─────────────────────────────────────────
 *
 * Client de SESSÃO: `fn_can_view_lead` recorta o que cada pessoa vê (atendente,
 * os próprios negócios; gestor, a organização). O `organization_id` vai
 * explícito na consulta, e a organização vem do cookie validado em
 * `requireRole`, NUNCA da query. Read-only ⇒ sem audit.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import {
  JANELA_MAXIMA_DIAS,
  periodoPadrao,
  periodoPassaDoTeto,
} from "@/lib/relatorios/janela";
import { lerPainelDeVendas } from "@/lib/relatorios/painel-de-vendas-leitura";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  de: z.iso.date({ message: "Data inicial inválida." }).optional(),
  ate: z.iso.date({ message: "Data final inválida." }).optional(),
  // O recorte — o MESMO de `/api/v1/reports/comercial`, com a mesma régua:
  // funil inexistente ou de outra organização não é erro, é recorte vazio.
  pipeline_id: z.uuid({ message: "Funil inválido." }).optional(),
  tag: z.string().trim().min(1, { message: "Tag inválida." }).max(100, { message: "Tag inválida." }).optional(),
  // "Todos os meses": o período começa na primeira venda e não tem teto de dias
  // (o volume segue protegido pelo teto de páginas, com `truncado` declarado).
  todos: z.literal("1").optional(),
});

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();

  // Piso `viewer`: é leitura, e quem restringe por pessoa é a RLS.
  const authz = await requireRole("viewer", {
    requestId,
    resource: "reports",
    allowPlatformAdmin: "leitura",
  });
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
  if (!parsed.success) {
    return fail("validation_failed", t("Query inválida."), 422, {
      details: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: t(i.message) })),
      requestId,
    });
  }

  const tz = org.timezone ?? "UTC";
  const padrao = periodoPadrao(new Date(), tz);
  const de = parsed.data.de ?? padrao.de;
  const ate = parsed.data.ate ?? padrao.ate;
  if (de > ate) {
    return fail("validation_failed", t("A data inicial é depois da final."), 422, { requestId });
  }
  if (!parsed.data.todos && periodoPassaDoTeto(de, ate)) {
    return fail("validation_failed", t("O período é maior do que este relatório cobre."), 422, {
      details: { maximo_dias: JANELA_MAXIMA_DIAS },
      requestId,
    });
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
    // "Todos os meses" mostra a série mês a mês, mesmo com pouco tempo de casa.
    granularidade: parsed.data.todos ? "mes" : undefined,
  });
  // O erro SOBE: engolir transformaria falha de leitura em "não houve venda".
  if (lido.erro !== null) return fail("internal_error", lido.erro, 500, { requestId });

  return ok(
    {
      janela: lido.janela,
      ...lido.painel,
      contatos: lido.contatos,
      nomes_dos_funis: lido.nomesDosFunis,
      vendedores: lido.vendedores,
      truncado: lido.truncado,
    },
    { requestId },
  );
}
