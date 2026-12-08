/**
 * O negócio que nasceu de anúncio mostra de onde veio, sem precisar de hover. A
 * etiqueta já é gravada no nascimento do card (`lib/leads/nascimento-do-lead.ts`).
 */
const SELOS: Record<string, string> = { Meta_ads: "Meta Ads", Google_ads: "Google Ads" };

export function SeloDeAnuncio({ tags }: { tags: string[] }) {
  const tag = tags.find((t) => Object.hasOwn(SELOS, t));
  if (!tag) return null;
  return (
    <span
      data-testid="card-anuncio"
      className="ml-auto shrink-0 rounded-sm bg-accent-soft px-1.5 text-[10px] leading-4 font-medium text-text"
    >
      {SELOS[tag]}
    </span>
  );
}
