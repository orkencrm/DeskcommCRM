import { describe, expect, it } from "vitest";

import { csvDasVendas, telefoneNaPlanilha, type LinhaDeVenda } from "./vendas-do-painel-csv";

const linha: LinhaDeVenda = {
  dia: "2026-12-05",
  cliente: "=cmd; teste",
  telefone: "+5585989653520",
  centavos: 180050,
  moeda: "BRL",
  vendedor: "Ana",
  funil: "Funil de vendas",
  negocio: "Pedido",
  tags: ["atacado", "recompra"],
  observacao: 'kit "luxo"',
  origem: "registrada",
};

describe("arquivo das vendas", () => {
  it("abre no Excel pt-BR: BOM, ponto e vírgula, data brasileira e vírgula decimal", () => {
    const texto = csvDasVendas([linha]);
    expect(texto.startsWith("﻿data;cliente;telefone;valor;")).toBe(true);
    expect(texto).toContain("05/12/2026;");
    expect(texto).toContain(";1800,50;BRL;");
    expect(texto).toContain('"kit ""luxo"""');
    expect(texto.endsWith("\r\n")).toBe(true);
  });

  it("não deixa célula virar fórmula", () => {
    expect(csvDasVendas([linha])).toContain("\"'=cmd; teste\"");
  });

  it("venda em outra moeda sai sem valor e avisando", () => {
    expect(csvDasVendas([{ ...linha, centavos: null }])).toContain(";;outra moeda;");
  });

  it("telefone brasileiro não vira número gigante", () => {
    expect(telefoneNaPlanilha("+5585989653520")).toBe("(85) 98965-3520");
    expect(telefoneNaPlanilha("+14155550100")).toBe("+14155550100");
    expect(telefoneNaPlanilha(null)).toBe("");
  });
});
