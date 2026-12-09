"use client";
/**
 * "Excluir coluna" direto no quadro. É o MESMO arquivamento de Configurações ›
 * Funis (`useArquivarEtapa`): coluna vazia sai direto; com negócios, o servidor
 * responde quantos são e a janela pergunta para onde eles vão.
 */
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { useArquivarEtapa } from "@/hooks/pipelines/useStages";
import { ApiError } from "@/lib/api/types";
import type { Stage } from "@/lib/kanban/types";

type Pedido = {
  etapa: Stage;
  /** `null` = o servidor ainda não disse que há negócios na coluna. */
  negocios: number | null;
  destino: string | null;
};

export function useExcluirColuna(pipelineId: string, etapas: Stage[]) {
  const t = useT();
  const arquivar = useArquivarEtapa(pipelineId);
  const [pedido, setPedido] = useState<Pedido | null>(null);

  function excluir(etapa: Stage, destino: string | null) {
    arquivar.mutate(
      { stageId: etapa.id, destinoId: destino },
      {
        onSuccess: () => {
          setPedido(null);
          toast.success(`«${etapa.name}» ${t("saiu do quadro.")}`);
        },
        onError: (e) => {
          const d = e instanceof ApiError ? (e.details as Record<string, unknown>) : undefined;
          // Quem diz que falta o destino é o servidor, não uma conta daqui: o
          // quadro pode estar filtrado e mostrar menos cards do que a coluna tem.
          if (d?.precisa_destino === true && typeof d.negocios === "number") {
            setPedido({ etapa, negocios: d.negocios, destino: null });
            return;
          }
          setPedido(null);
          toast.error(
            e instanceof ApiError && (e.status === 409 || e.status === 422)
              ? t(e.message)
              : t("Não deu para salvar agora. Tente de novo em instantes."),
          );
        },
      },
    );
  }

  /** Coluna que o assistente usa pede confirmação mesmo vazia: ele perde o passo. */
  function pedir(etapa: Stage) {
    if (etapa.agent_stage_hint) setPedido({ etapa, negocios: null, destino: null });
    else excluir(etapa, null);
  }

  // Ganho e perda não recebem negócios daqui: mover para lá os daria como
  // vendidos ou perdidos.
  const destinos = pedido
    ? etapas.filter((e) => e.id !== pedido.etapa.id && !e.is_won && !e.is_lost)
    : [];

  const janela = pedido && (
    <Dialog open onOpenChange={(aberta) => !aberta && setPedido(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("Excluir coluna")} «{pedido.etapa.name}»
          </DialogTitle>
          <DialogDescription>
            {t("A coluna não volta pela tela. O histórico dos negócios continua guardado.")}
          </DialogDescription>
        </DialogHeader>

        {pedido.negocios !== null &&
          (destinos.length === 0 ? (
            <p className="text-sm">{t("Crie outra etapa antes de excluir esta coluna.")}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                {pedido.negocios} {pedido.negocios === 1 ? t("negócio") : t("negócios")}{" "}
                {pedido.negocios === 1
                  ? t("está nesta etapa. Para onde ele vai?")
                  : t("estão nesta etapa. Para onde eles vão?")}
              </p>
              <Select
                value={pedido.destino ?? ""}
                onValueChange={(destino) => setPedido({ ...pedido, destino })}
              >
                <SelectTrigger aria-label={t("Escolha a etapa")}>
                  <SelectValue placeholder={t("Escolha a etapa")} />
                </SelectTrigger>
                <SelectContent>
                  {destinos.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}

        {pedido.etapa.agent_stage_hint && (
          <p className="text-sm text-warning-fg">
            {t("O assistente usa esta etapa. Depois, escolha outra em Configurações › Funis.")}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setPedido(null)}>
            {t("Cancelar")}
          </Button>
          <Button
            data-testid="excluir-coluna-confirmar"
            disabled={arquivar.isPending || (pedido.negocios !== null && !pedido.destino)}
            onClick={() => excluir(pedido.etapa, pedido.destino)}
          >
            {pedido.negocios === null ? t("Excluir coluna") : t("Mover os negócios e excluir")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { pedir, janela };
}
