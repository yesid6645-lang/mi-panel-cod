"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { consultarHuella } from "@/app/(panel)/direcciones/acciones";

/** Consulta la huella de Dropi de uno o varios pedidos, de a uno, mostrando el avance. */
export function ConsultarHuella({ items, tiendaId, texto }: { items: { id: string; telefono: string }[]; tiendaId: string; texto: string }) {
  const router = useRouter();
  const [hechos, setHechos] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!items.length) return null;
  async function correr() {
    setError(null);
    for (let i = 0; i < items.length; i++) {
      setHechos(i);
      const e = await consultarHuella(items[i].id, tiendaId, items[i].telefono).catch((x) => (x as Error).message);
      if (e) {
        setError(e);
        break;
      }
    }
    setHechos(null);
    router.refresh();
  }
  return (
    <span className="inline-flex flex-col">
      <button type="button" onClick={correr} disabled={hechos !== null} className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-700 hover:bg-orange-100 disabled:opacity-60">
        {hechos !== null ? `Consultando huella… ${hechos + 1}/${items.length}` : texto}
      </button>
      {error && <span className="mt-1 max-w-xs text-xs text-red-500">{error}</span>}
    </span>
  );
}
