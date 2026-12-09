import { describe, expect, it } from "vitest";

import {
  blocoDaPrimeiraMensagem,
  lerPrimeiraMensagem,
  retornoDoResumo,
} from "./primeira-mensagem";

const ID = "11111111-1111-4111-8111-111111111111";
const ligada = {
  primeira_mensagem: {
    ativa: true,
    template_id: ID,
    resumo_do_audio: "  Oi! Aqui é a equipe. Conte o que precisa limpar.  ",
    reenviar_resumo: true,
    reenviar_apos_minutos: 90,
  },
};

describe("lerPrimeiraMensagem", () => {
  it("lê a configuração ligada", () => {
    expect(lerPrimeiraMensagem(ligada)).toEqual({
      templateId: ID,
      resumoDoAudio: "Oi! Aqui é a equipe. Conte o que precisa limpar.",
      reenviarResumo: true,
      reenviarAposMinutos: 90,
    });
  });

  it.each([
    ["sem a chave", {}],
    ["nulo", null],
    ["desligada", { primeira_mensagem: { ...ligada.primeira_mensagem, ativa: false } }],
    ["sem resposta escolhida", { primeira_mensagem: { ...ligada.primeira_mensagem, template_id: null } }],
    ["id torto", { primeira_mensagem: { ...ligada.primeira_mensagem, template_id: "abc" } }],
    ["lista em vez de objeto", { primeira_mensagem: [] }],
  ])("%s vira sem primeira mensagem", (_nome, trigger) => {
    expect(lerPrimeiraMensagem(trigger)).toBeNull();
  });

  it("limita a espera entre 15 e 2880 minutos e usa 120 quando falta", () => {
    const com = (m: unknown) =>
      lerPrimeiraMensagem({ primeira_mensagem: { ...ligada.primeira_mensagem, reenviar_apos_minutos: m } });
    expect(com(1)?.reenviarAposMinutos).toBe(15);
    expect(com(99999)?.reenviarAposMinutos).toBe(2880);
    expect(com("x")?.reenviarAposMinutos).toBe(120);
  });

  it("o resumo tardio só liga quando há o que resumir", () => {
    const sem = lerPrimeiraMensagem({
      primeira_mensagem: { ...ligada.primeira_mensagem, resumo_do_audio: "   " },
    });
    expect(sem?.reenviarResumo).toBe(false);
  });
});

describe("blocoDaPrimeiraMensagem e retornoDoResumo", () => {
  it("o bloco conta à IA o que o cliente já recebeu", () => {
    const p = lerPrimeiraMensagem(ligada)!;
    expect(blocoDaPrimeiraMensagem(p)).toContain("Conte o que precisa limpar");
    expect(blocoDaPrimeiraMensagem(p)).toContain("não repita");
  });

  it("sem resumo ou sem recurso, não há bloco", () => {
    expect(blocoDaPrimeiraMensagem(null)).toBe("");
    const p = lerPrimeiraMensagem({ primeira_mensagem: { ...ligada.primeira_mensagem, resumo_do_audio: "" } });
    expect(blocoDaPrimeiraMensagem(p)).toBe("");
  });

  it("o retorno cai depois da espera escolhida", () => {
    const p = lerPrimeiraMensagem(ligada)!;
    const agora = new Date("2026-12-10T12:00:00.000Z");
    const r = retornoDoResumo(p, agora);
    expect(r.promised_at).toBe("2026-12-10T13:30:00.000Z");
    expect(r.promise).toContain("Conte o que precisa limpar");
  });
});
