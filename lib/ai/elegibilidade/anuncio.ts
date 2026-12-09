/**
 * QUEM CLICOU NUM ANÚNCIO fica elegível para a IA — por canal, só quando ligado.
 *
 * A outra porta de campanha (`./campanha.ts`) reconhece a FRASE pronta do
 * anúncio, e quem a apaga fica sem atendimento. Esta lê a marca do anúncio que o
 * canal manda junto com a mensagem e que a ingestão já gravou em
 * `messages.metadata.anuncio`.
 *
 * Liga-se com `channel_sessions.metadata.ai_gate = 'allowlist'` MAIS
 * `ai_gate_anuncios = true`. Sem a segunda chave, nada muda para o canal.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerAnuncioDaMensagem } from "@/lib/leads/atribuicao-de-anuncio";
import { logger } from "@/lib/logger";

import { autorizarContatoParaIA } from "./autorizacao";

interface Entrada {
  organizationId: string;
  contactId: string;
  conversationId: string;
  channelSessionId: string;
  messageId: string | null;
}

async function anuncioDaEntrada(admin: SupabaseClient, entrada: Entrada) {
  const { data } = await admin
    .from("messages")
    .select("metadata")
    .eq("organization_id", entrada.organizationId)
    .eq("id", entrada.messageId)
    .maybeSingle();
  return lerAnuncioDaMensagem(
    (data?.metadata as Record<string, unknown> | null | undefined)?.anuncio,
  );
}

/**
 * Grava "meta_ads" (ou "google_ads") no CONTATO, em qualquer canal — em
 * minúsculas, como o resto das etiquetas de contato (`normalizarTag`). O card do
 * funil já nasce com essa etiqueta, mas a lista do Inbox só mostra as do contato
 * e as da conversa.
 */
export async function etiquetarQuemVeioDeAnuncio(
  admin: SupabaseClient,
  entrada: Entrada,
): Promise<void> {
  if (!entrada.messageId) return;
  try {
    if (!(await anuncioDaEntrada(admin, entrada))) return;
    const { data: contato } = await admin
      .from("contacts")
      .select("source")
      .eq("organization_id", entrada.organizationId)
      .eq("id", entrada.contactId)
      .maybeSingle();
    const { error } = await admin.rpc("fn_contato_adicionar_etiquetas", {
      p_org: entrada.organizationId,
      p_contato: entrada.contactId,
      p_etiquetas: [contato?.source === "google_ads" ? "google_ads" : "meta_ads"],
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    logger.warn("anúncio: etiqueta não gravada no contato", {
      organization_id: entrada.organizationId,
      conversation_id: entrada.conversationId,
      detail: err instanceof Error ? err.message.slice(0, 160) : "desconhecido",
    });
  }
}

export async function autorizarQuemVeioDeAnuncio(
  admin: SupabaseClient,
  entrada: Entrada,
): Promise<void> {
  if (!entrada.messageId) return;
  try {
    const { data: canal } = await admin
      .from("channel_sessions")
      .select("metadata")
      .eq("organization_id", entrada.organizationId)
      .eq("id", entrada.channelSessionId)
      .maybeSingle();
    const config = canal?.metadata as Record<string, unknown> | null | undefined;
    if (config?.ai_gate !== "allowlist" || config.ai_gate_anuncios !== true) return;

    const anuncio = await anuncioDaEntrada(admin, entrada);
    if (!anuncio) return;

    // Sem `apenasSeNaoAutorizado`: um clique novo renova o prazo de quem já
    // tinha vindo de anúncio e deixou a autorização vencer.
    await autorizarContatoParaIA(admin, {
      organizationId: entrada.organizationId,
      contactId: entrada.contactId,
      reason: `anuncio:${anuncio.ad_id ?? "sem-id"}`,
    });
  } catch (err) {
    // Falha aqui deixa a conversa com a equipe — o lado seguro.
    logger.warn("elegibilidade: não deu para conferir o anúncio da mensagem", {
      organization_id: entrada.organizationId,
      conversation_id: entrada.conversationId,
      detail: err instanceof Error ? err.message.slice(0, 160) : "desconhecido",
    });
  }
}
