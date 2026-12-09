/**
 * O negócio que nasceu de anúncio mostra a etiqueta no card, sem precisar de
 * hover — o MESMO chip da lista do Inbox, com a cor escolhida em Etiquetas. A
 * etiqueta já é gravada no nascimento do card (`lib/leads/nascimento-do-lead.ts`).
 */
import { ChipDeEtiqueta } from "@/components/tags/ChipDeEtiqueta";

const DE_ANUNCIO = ["meta_ads", "google_ads"];

export function SeloDeAnuncio({ tags }: { tags: string[] }) {
  const tag = tags.find((t) => DE_ANUNCIO.includes(t.toLowerCase()));
  if (!tag) return null;
  return (
    <ChipDeEtiqueta
      tag={tag}
      data-testid="card-anuncio"
      className="ml-auto h-4 shrink-0 px-1.5 text-[10px] leading-none"
    />
  );
}
