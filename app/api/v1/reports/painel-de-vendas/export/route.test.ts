import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireRole = vi.fn();
const lerPainelDeVendas = vi.fn();
const audit = vi.fn();

vi.mock("@/lib/auth/require-role", () => ({ requireRole: (...a: unknown[]) => requireRole(...a) }));
vi.mock("@/lib/relatorios/painel-de-vendas-leitura", () => ({
  lerPainelDeVendas: (...a: unknown[]) => lerPainelDeVendas(...a),
}));
vi.mock("@/lib/audit", () => ({ audit: (...a: unknown[]) => audit(...a) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

import { GET } from "./route";

const pedir = (query: string) =>
  GET(new Request(`http://x/api/v1/reports/painel-de-vendas/export?${query}`) as unknown as NextRequest);

const venda = {
  id: "v1",
  origem: "registrada",
  contact_id: "c1",
  pipeline_id: null,
  titulo: "Pedido",
  tags: [],
  centavos: 1000,
  dia: "2026-12-05",
  vendedor_user_id: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  requireRole.mockResolvedValue({
    ok: true,
    org: { orgId: "org-1", currency: "BRL", timezone: "America/Sao_Paulo" },
    user: { id: "u1", idioma: "pt" },
  });
  lerPainelDeVendas.mockResolvedValue({
    erro: null,
    janela: {},
    painel: { moeda: "BRL", lista: [venda] },
    contatos: { c1: { display_name: "Cliente A", name: null, phone_number: "+5585989653520" } },
    nomesDosFunis: {},
    vendedores: {},
    registradas: [{ id: "v1", observacao: "kit" }],
    truncado: false,
  });
});

describe("download das vendas", () => {
  it("exige gerente e usa a organização do cookie, sem o limite da lista", async () => {
    const res = await pedir("de=2026-12-01&ate=2026-12-31");
    expect(requireRole).toHaveBeenCalledWith("manager", expect.anything());
    expect(lerPainelDeVendas).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: "org-1", limiteDaLista: Number.MAX_SAFE_INTEGER }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("vendas-2026-12-01_a_2026-12-31.csv");
    const texto = await res.text();
    expect(texto).toContain("Cliente A;(85) 98965-3520;10,00;BRL;");
    expect(texto).toContain(";kit;venda registrada");
    expect(audit).toHaveBeenCalledOnce();
  });

  it("quem não é gerente não baixa nem lê nada", async () => {
    requireRole.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
    expect((await pedir("")).status).toBe(403);
    expect(lerPainelDeVendas).not.toHaveBeenCalled();
  });

  it("período longo só passa com Todos os meses", async () => {
    expect((await pedir("de=2024-01-01&ate=2026-12-31")).status).toBe(422);
    expect((await pedir("de=2024-01-01&ate=2026-12-31&todos=1")).status).toBe(200);
  });
});
