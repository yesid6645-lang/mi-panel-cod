"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { verificarEnMapa } from "@/app/(panel)/direcciones/acciones";

type Item = { id: string; direccion: string; ciudad: string; departamento: string };

/**
 * Busca direcciones en el mapa de a una (OpenStreetMap permite 1 consulta por
 * segundo), mostrando el avance. Sirve para un pedido o para todos los pendientes.
 */
export function VerificarMapa({ items, texto }: { items: Item[]; texto: string }) {
  const router = useRouter();
  const [hechos, setHechos] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function correr() {
    setError(null);
    for (let i = 0; i < items.length; i++) {
      setHechos(i);
      const it = items[i];
      const e = await verificarEnMapa(it.id, it.direccion, it.ciudad, it.departamento).catch((x) => (x as Error).message);
      if (e) setError(e);
      if (i < items.length - 1) await new Promise((r) => setTimeout(r, 1200));
    }
    setHechos(null);
    router.refresh();
  }

  if (!items.length) return null;
  return (
    <span className="inline-flex flex-col">
      <button type="button" onClick={correr} disabled={hechos !== null} className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700 hover:bg-blue-100 disabled:opacity-60">
        {hechos !== null ? `Buscando en el mapa… ${hechos + 1}/${items.length}` : texto}
      </button>
      {error && <span className="mt-1 text-xs text-red-500">{error}</span>}
    </span>
  );
}
