/**
 * A PRIMEIRA MENSAGEM DO AGENTE — uma Resposta rápida (em geral um áudio de
 * boas-vindas) que sai ANTES de a IA falar, em conversa nova.
 *
 * ## O contrato (jsonb, sem migration)
 *
 * Mora em `ai_agent_versions.trigger_config.primeira_mensagem`, como o público
 * e o horário do agente: nenhuma coluna nova. Ausente, desligada ou torta ⇒
 * `null`, e o agente se comporta exatamente como antes — nunca uma mordaça
 * acidental.
 *
 *   ativa                 liga o recurso
 *   template_id           a Resposta rápida (`message_templates.id`) que sai
 *   resumo_do_audio       o que a mensagem diz, para a IA usar de contexto e
 *                         NÃO repetir
 *   reenviar_resumo       se o cliente não responder, a IA manda um resumo curto
 *                         em texto
 *   reenviar_apos_minutos quanto esperar antes desse resumo
 *
 * ## O que este arquivo NÃO decide
 *
 * Só lê a configuração e monta os textos. O envio é do caminho da Resposta
 * rápida (`followup-turn.ts`, que a comunidade já usa nos passos de fluxo) e o
 * resumo tardio é o retorno nativo do agente (`schedule-followup.ts`).
 */

export const MINUTOS_MINIMOS_DO_RESUMO = 15;
export const MINUTOS_MAXIMOS_DO_RESUMO = 2880;
export const MINUTOS_PADRAO_DO_RESUMO = 120;
export const TETO_DO_RESUMO_DO_AUDIO = 2000;

export interface PrimeiraMensagem {
  templateId: string;
  resumoDoAudio: string;
  reenviarResumo: boolean;
  reenviarAposMinutos: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Leitura defensiva do jsonb livre: qualquer coisa fora do contrato é "sem primeira mensagem". */
export function lerPrimeiraMensagem(triggerConfig: unknown): PrimeiraMensagem | null {
  if (typeof triggerConfig !== 'object' || triggerConfig === null) return null;
  const bruto = (triggerConfig as Record<string, unknown>).primeira_mensagem;
  if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) return null;
  const c = bruto as Record<string, unknown>;
  if (c.ativa !== true) return null;
  if (typeof c.template_id !== 'string' || !UUID.test(c.template_id)) return null;

  const resumo = typeof c.resumo_do_audio === 'string' ? c.resumo_do_audio.trim() : '';
  const minutos =
    typeof c.reenviar_apos_minutos === 'number' && Number.isFinite(c.reenviar_apos_minutos)
      ? Math.min(
          MINUTOS_MAXIMOS_DO_RESUMO,
          Math.max(MINUTOS_MINIMOS_DO_RESUMO, Math.round(c.reenviar_apos_minutos)),
        )
      : MINUTOS_PADRAO_DO_RESUMO;
  return {
    templateId: c.template_id,
    resumoDoAudio: resumo.slice(0, TETO_DO_RESUMO_DO_AUDIO),
    // O resumo tardio sem o que resumir seria inventar: só liga quando há texto.
    reenviarResumo: c.reenviar_resumo === true && resumo !== '',
    reenviarAposMinutos: minutos,
  };
}

/**
 * O bloco que entra na instrução do agente: a IA sabe o que o cliente já
 * recebeu e não repete. Vazio quando não há resumo — sem o que contar, não há
 * o que dizer ao modelo.
 */
export function blocoDaPrimeiraMensagem(p: PrimeiraMensagem | null): string {
  if (p === null || p.resumoDoAudio === '') return '';
  return (
    '\n\n## Mensagem de abertura já enviada\n' +
    'Em conversa nova, ANTES da sua primeira fala, o cliente recebe automaticamente uma mensagem ' +
    '(áudio) da empresa. O que ela diz:\n' +
    `"""${p.resumoDoAudio}"""\n` +
    'Trate isso como já dito: não repita nem se apresente de novo da mesma forma; continue a conversa ' +
    'a partir daí.'
  );
}

/** O retorno nativo que manda o resumo em texto se o cliente não responder ao áudio. */
export function retornoDoResumo(
  p: PrimeiraMensagem,
  agora: Date,
): { reason: string; promised_at: string; promise: string } {
  return {
    reason: 'primeira_mensagem_sem_resposta',
    promised_at: new Date(agora.getTime() + p.reenviarAposMinutos * 60_000).toISOString(),
    promise:
      'O cliente recebeu a mensagem de abertura da empresa e ainda não respondeu. Mande UMA mensagem ' +
      'curta, em texto, resumindo o que ela dizia, e convide-o a responder. O que a abertura dizia: ' +
      p.resumoDoAudio,
  };
}
