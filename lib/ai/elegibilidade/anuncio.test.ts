import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { autorizarQuemVeioDeAnuncio, etiquetarQuemVeioDeAnuncio } from "./anuncio";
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

describe("etiquetarQuemVeioDeAnuncio", () => {
  function comRpc(mensagem: Record<string, unknown>) {
    const rpc = vi.fn(async () => ({ error: null }));
    const admin = Object.assign(banco({}, mensagem), { rpc }) as unknown as SupabaseClient;
    return { admin, rpc };
  }

  it("mensagem de anúncio grava a etiqueta no contato, mesmo com o canal aberto", async () => {
    const { admin, rpc } = comRpc(DE_ANUNCIO);
    await etiquetarQuemVeioDeAnuncio(admin, entrada);
    expect(rpc).toHaveBeenCalledWith("fn_contato_adicionar_etiquetas", {
      p_org: "org",
      p_contato: "contato",
      p_etiquetas: ["Meta_ads"],
    });
  });

  it("mensagem comum não etiqueta", async () => {
    const { admin, rpc } = comRpc({});
    await etiquetarQuemVeioDeAnuncio(admin, entrada);
    expect(rpc).not.toHaveBeenCalled();
  });
});
