import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { autorizarQuemVeioDeAnuncio } from "./anuncio";
import { autorizarContatoParaIA } from "./autorizacao";

vi.mock("./autorizacao", () => ({
  autorizarContatoParaIA: vi.fn(async () => ({ ok: true, autorizou: true })),
}));

const entrada = {
  organizationId: "org",
  contactId: "contato",
  conversationId: "conversa",
  channelSessionId: "canal",
  messageId: "mensagem",
};

function banco(canal: Record<string, unknown>, mensagem: Record<string, unknown>) {
  return {
    from: (tabela: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: { metadata: tabela === "channel_sessions" ? canal : mensagem },
        }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

const SO_ANUNCIO = { ai_gate: "allowlist", ai_gate_anuncios: true };
const DE_ANUNCIO = { anuncio: { titulo: "Higienização de sofá", ad_id: "123" } };

describe("autorizarQuemVeioDeAnuncio", () => {
  beforeEach(() => vi.mocked(autorizarContatoParaIA).mockClear());

  it("mensagem de anúncio num canal só-anúncio autoriza o contato", async () => {
    await autorizarQuemVeioDeAnuncio(banco(SO_ANUNCIO, DE_ANUNCIO), entrada);
    expect(autorizarContatoParaIA).toHaveBeenCalledWith(expect.anything(), {
      organizationId: "org",
      contactId: "contato",
      reason: "anuncio:123",
    });
  });

  it.each([
    ["mensagem comum", SO_ANUNCIO, {}],
    ["canal aberto", { ai_gate_anuncios: true }, DE_ANUNCIO],
    ["allowlist sem a opção de anúncio", { ai_gate: "allowlist" }, DE_ANUNCIO],
  ])("%s não autoriza", async (_caso, canal, mensagem) => {
    await autorizarQuemVeioDeAnuncio(banco(canal, mensagem), entrada);
    expect(autorizarContatoParaIA).not.toHaveBeenCalled();
  });

  it("reentrega sem id da mensagem não autoriza", async () => {
    await autorizarQuemVeioDeAnuncio(banco(SO_ANUNCIO, DE_ANUNCIO), { ...entrada, messageId: null });
    expect(autorizarContatoParaIA).not.toHaveBeenCalled();
  });
});
