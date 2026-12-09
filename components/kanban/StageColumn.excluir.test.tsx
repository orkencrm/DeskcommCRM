import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DragDropContext } from "@hello-pangea/dnd";
import { describe, expect, it, vi } from "vitest";

import type { Stage } from "@/lib/kanban/types";
import type { Lead } from "@/lib/types/leads";

import { StageColumn } from "./StageColumn";

vi.mock("./LeadDossier", () => ({ LeadDossier: () => null }));
vi.mock("./CardsDaColuna", () => ({ CardsDaColuna: () => null }));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (texto: string) => texto }));

const etapa = { id: "e-1", name: "Conversa", position: 0, is_won: false, is_lost: false, color: null } as unknown as Stage;
const lead = { id: "l-1", title: "Negócio" } as unknown as Lead;

function montar(leads: Lead[], onExcluir?: () => void) {
  return render(
    <DragDropContext onDragEnd={() => {}}>
      <StageColumn stage={etapa} leads={leads} pipelineId="p-1" onExcluir={onExcluir} onSelectMany={() => {}} />
    </DragDropContext>,
  );
}

describe("Excluir coluna pelo quadradinho da coluna", () => {
  it("coluna vazia: marcar o quadradinho mostra a opção, e ela chama onExcluir", async () => {
    const onExcluir = vi.fn();
    montar([], onExcluir);
    expect(screen.queryByTestId("excluir-coluna")).toBeNull();
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByTestId("excluir-coluna"));
    expect(onExcluir).toHaveBeenCalledTimes(1);
  });

  it("sem permissão (sem onExcluir) a coluna vazia segue sem quadradinho útil e sem opção", () => {
    montar([]);
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(screen.queryByTestId("excluir-coluna")).toBeNull();
  });

  it("coluna com cards: a opção só aparece com a coluna toda marcada", () => {
    const { rerender } = montar([lead], vi.fn());
    expect(screen.queryByTestId("excluir-coluna")).toBeNull();
    rerender(
      <DragDropContext onDragEnd={() => {}}>
        <StageColumn
          stage={etapa}
          leads={[lead]}
          pipelineId="p-1"
          onExcluir={vi.fn()}
          selectedLeadIds={new Set(["l-1"])}
        />
      </DragDropContext>,
    );
    expect(screen.getByTestId("excluir-coluna")).toBeInTheDocument();
  });
});
