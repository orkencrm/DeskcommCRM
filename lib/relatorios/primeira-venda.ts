/**
 * O dia da PRIMEIRA venda da organização — onde começa "Todos os meses". Olha as
 * duas origens do painel (venda registrada e negócio ganho). Client de sessão: a
 * RLS recorta. Falha de leitura devolve `null` e a tela segue no mês corrente.
 */
import { dataNoFuso } from "@/lib/relatorios/janela";
import type { createClient } from "@/lib/supabase/server";

export async function primeiraVenda(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  tz: string,
): Promise<string | null> {
  const [registrada, ganho] = await Promise.all([
    supabase
      .from("vendas_registradas")
      .select("data")
      .eq("organization_id", orgId)
      .order("data", { ascending: true })
      .limit(1),
    supabase
      .from("crm_leads")
      .select("closed_at")
      .eq("organization_id", orgId)
      .eq("status", "won")
      .not("closed_at", "is", null)
      .order("closed_at", { ascending: true })
      .limit(1),
  ]);
  const dias: string[] = [];
  const d = (registrada.data?.[0] as { data?: string } | undefined)?.data;
  if (d) dias.push(d);
  const g = (ganho.data?.[0] as { closed_at?: string } | undefined)?.closed_at;
  if (g) dias.push(dataNoFuso(new Date(g), tz));
  return dias.sort()[0] ?? null;
}
