"use client";

import { useTransition } from "react";
import { agregarNota } from "@/app/(panel)/logistica/acciones";

/** Abre WhatsApp con el aviso de entrega y lo deja anotado en el historial del pedido. */
export function BotonAvisoEntrega({ id, link, avisado, tipo }: { id: string; link: string; avisado: boolean; tipo: string }) {
  const [enviando, start] = useTransition();
  return (
    <button
      type="button"
      disabled={enviando}
      onClick={() => {
        window.open(link, "_blank", "noopener");
        const f = new FormData();
        f.set("id", id);
        f.set("tipo", "whatsapp");
        f.set("texto", `Aviso de entrega (${tipo === "reparto" ? "sale hoy con el mensajero" : "está en oficina"})`);
        start(() => agregarNota(f));
      }}
      className={`rounded-xl border px-3 py-2 text-sm ${avisado ? "border-gray-200 bg-white text-gray-500" : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}
    >
      {enviando ? "Anotando…" : avisado ? "✓ Avisado · reenviar" : "💬 Avisar por WhatsApp"}
    </button>
  );
}
