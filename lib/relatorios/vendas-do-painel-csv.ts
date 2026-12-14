/**
 * O ARQUIVO das vendas do painel — uma linha por venda, no mesmo formato das
 * outras exportações da casa (BOM + `;` + CRLF + decimal com vírgula), que o
 * Excel em português abre direto. Célula que começaria uma fórmula vira texto.
 */
import { neutralizarFormula } from "@/lib/csv/neutralizar-formula";

export const COLUNAS_DAS_VENDAS = [
  "data",
  "cliente",
  "telefone",
  "valor",
  "moeda",
  "vendedor",
  "funil",
  "negocio",
  "tags",
  "observacao",
  "origem",
] as const;

export interface LinhaDeVenda {
  /** AAAA-MM-DD. */
  dia: string;
  cliente: string;
  telefone: string | null;
  /** `null` = venda em outra moeda; `0` = sem valor preenchido. */
  centavos: number | null;
  moeda: string;
  vendedor: string;
  funil: string;
  negocio: string;
  tags: readonly string[];
  observacao: string;
  origem: "registrada" | "ganho";
}

/**
 * Número brasileiro sai como "(85) 98965-3520": 13 dígitos crus viram notação
 * científica na planilha. Os demais saem como estão.
 */
export function telefoneNaPlanilha(telefone: string | null): string {
  const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(telefone ?? "");
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (telefone ?? "");
}

function celula(valor: string): string {
  const texto = neutralizarFormula(valor.replace(/\s+/g, " ").trim());
  return /[;"]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function csvDasVendas(linhas: readonly LinhaDeVenda[]): string {
  const corpo = [
    COLUNAS_DAS_VENDAS.join(";"),
    ...linhas.map((l) =>
      [
        l.dia.split("-").reverse().join("/"),
        l.cliente,
        telefoneNaPlanilha(l.telefone),
        l.centavos === null ? "" : (l.centavos / 100).toFixed(2).replace(".", ","),
        l.centavos === null ? "outra moeda" : l.moeda,
        l.vendedor,
        l.funil,
        l.negocio,
        l.tags.join(", "),
        l.observacao,
        l.origem === "registrada" ? "venda registrada" : "card ganho",
      ]
        .map(celula)
        .join(";"),
    ),
  ];
  return `﻿${corpo.join("\r\n")}\r\n`;
}
