import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/types";
import type { Stage } from "@/lib/kanban/types";

import { useExcluirColuna } from "./ExcluirColuna";

const mutate = vi.fn();
vi.mock("@/hooks/pipelines/useStages", () => ({
  useArquivarEtapa: () => ({ mutate, isPending: false }),
}));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (texto: string) => texto }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const etapa = (id: string, extra: Partial<Stage> = {}) =>
  ({ id, name: id, is_won: false, is_lost: false, ...extra }) as Stage;

function Quadro({ alvo }: { alvo: Stage }) {
  const { pedir, janela } = useExcluirColuna("funil", [alvo, etapa("outra")]);
  return (
    <>
      <button onClick={() => pedir(alvo)}>pedir</button>
      {janela}
    </>
  );
}

describe("excluir coluna no quadro", () => {
  beforeEach(() => {
    mutate.mockReset();
  });

  it("coluna sem uso do assistente vai direto ao servidor, sem janela", async () => {
    render(<Quadro alvo={etapa("vazia")} />);
    await userEvent.click(screen.getByText("pedir"));
    expect(mutate).toHaveBeenCalledWith({ stageId: "vazia", destinoId: null }, expect.anything());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("com negócios, pergunta o destino e só libera depois da escolha", async () => {
    mutate.mockImplementation((_pedido, opcoes) =>
      opcoes.onError(
        new ApiError(422, "unprocessable_entity", { negocios: 3, precisa_destino: true }, "req"),
      ),
    );
    render(<Quadro alvo={etapa("cheia")} />);
    await userEvent.click(screen.getByText("pedir"));
    expect(screen.getByRole("dialog")).toHaveTextContent("3 negócios");
    expect(screen.getByTestId("excluir-coluna-confirmar")).toBeDisabled();
  });

  it("coluna usada pelo assistente confirma antes, mesmo vazia", async () => {
    render(<Quadro alvo={etapa("nova", { agent_stage_hint: "new" })} />);
    await userEvent.click(screen.getByText("pedir"));
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
