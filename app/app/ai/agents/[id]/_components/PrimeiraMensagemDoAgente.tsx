"use client";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMessageTemplates } from "@/hooks/inbox/useMessageTemplates";
import { useT } from "@/hooks/i18n/useT";

export interface PrimeiraMensagemValue {
  ativa: boolean;
  template_id?: string | null;
  resumo_do_audio?: string;
  reenviar_resumo?: boolean;
  reenviar_apos_minutos?: number;
}

interface Props {
  value: PrimeiraMensagemValue | undefined;
  onChange: (v: PrimeiraMensagemValue) => void;
  disabled?: boolean;
}

const PADRAO: PrimeiraMensagemValue = {
  ativa: false,
  template_id: null,
  resumo_do_audio: "",
  reenviar_resumo: false,
  reenviar_apos_minutos: 120,
};

/**
 * "Primeira mensagem" do agente: uma Resposta rápida (em geral um áudio de
 * boas-vindas) que sai ANTES de a IA falar, em conversa nova. Depois dela a IA
 * espera o cliente responder. A regra do motor mora em
 * `lib/agent-engine/agent/primeira-mensagem.ts`.
 */
export function PrimeiraMensagemDoAgente({ value, onChange, disabled }: Props) {
  const t = useT();
  const v = { ...PADRAO, ...(value ?? {}) };
  const mudar = (parcial: Partial<PrimeiraMensagemValue>) => onChange({ ...v, ...parcial });

  return (
    <div className="space-y-2 rounded-md border border-border/60 p-3" data-testid="primeira-mensagem">
      <div className="flex items-center gap-2">
        <Switch
          id="primeira_mensagem_ativa"
          checked={v.ativa}
          onCheckedChange={(ativa) => mudar({ ativa })}
          disabled={disabled}
        />
        <Label htmlFor="primeira_mensagem_ativa">{t("Enviar uma mensagem pronta antes da IA falar")}</Label>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          "Em conversa nova, o cliente recebe primeiro a Resposta rápida que você escolher (um áudio de boas-vindas, por exemplo). Depois a IA espera o cliente responder e só então conversa.",
        )}
      </p>

      {v.ativa && (
        <div className="space-y-3 pt-1">
          <EscolhaDaResposta
            valor={v.template_id ?? null}
            onEscolher={(id) => mudar({ template_id: id })}
            disabled={disabled}
          />

          <div className="space-y-1">
            <Label htmlFor="primeira_mensagem_resumo">{t("O que essa mensagem diz")}</Label>
            <Textarea
              id="primeira_mensagem_resumo"
              rows={3}
              maxLength={2000}
              value={v.resumo_do_audio ?? ""}
              onChange={(e) => mudar({ resumo_do_audio: e.target.value })}
              disabled={disabled}
              placeholder={t("Escreva, com suas palavras, o que o áudio fala.")}
            />
            <p className="text-xs text-muted-foreground">
              {t("A IA lê isso para saber o que o cliente já ouviu e não repetir.")}
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Switch
                id="primeira_mensagem_reenviar"
                checked={v.reenviar_resumo === true}
                onCheckedChange={(reenviar_resumo) => mudar({ reenviar_resumo })}
                disabled={disabled}
              />
              <Label htmlFor="primeira_mensagem_reenviar">
                {t("Se o cliente não responder, mandar um resumo em texto")}
              </Label>
            </div>
            {v.reenviar_resumo === true && (
              <div className="flex items-center gap-2 pl-10">
                <span className="text-xs text-muted-foreground">{t("Esperar")}</span>
                <Input
                  type="number"
                  min={15}
                  max={2880}
                  className="h-8 w-24"
                  value={v.reenviar_apos_minutos ?? 120}
                  onChange={(e) => mudar({ reenviar_apos_minutos: Number(e.target.value) })}
                  disabled={disabled}
                  aria-label={t("Minutos de espera")}
                />
                <span className="text-xs text-muted-foreground">{t("minutos (de 15 a 2880)")}</span>
              </div>
            )}
            {v.reenviar_resumo === true && (v.resumo_do_audio ?? "").trim() === "" && (
              <p className="pl-10 text-xs text-destructive">
                {t("Escreva o que a mensagem diz acima: sem isso, não há o que resumir.")}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * O seletor mora num componente à parte, montado só com o recurso ligado: a
 * lista de Respostas rápidas é uma consulta ao servidor, e quem não usa a
 * primeira mensagem não deve pagá-la (nem a tela do agente depender dela).
 */
function EscolhaDaResposta({
  valor,
  onEscolher,
  disabled,
}: {
  valor: string | null;
  onEscolher: (id: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const modelos = useMessageTemplates();
  const lista = modelos.data ?? [];
  return (
    <div className="space-y-1">
      <Label>{t("Qual Resposta rápida enviar")}</Label>
      <Select value={valor ?? ""} onValueChange={onEscolher} disabled={disabled}>
        <SelectTrigger data-testid="primeira-mensagem-resposta">
          <SelectValue placeholder={t("Escolha uma Resposta rápida")} />
        </SelectTrigger>
        <SelectContent>
          {lista.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {valor == null && (
        <p className="text-xs text-destructive">
          {t("Sem escolher a Resposta rápida, a primeira mensagem não é enviada.")}
        </p>
      )}
    </div>
  );
}
