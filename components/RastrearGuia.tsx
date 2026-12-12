"use client";

import { useState } from "react";

/** Copia la guía y abre la página de rastreo de la transportadora (Forza no acepta la guía en el link). */
export function RastrearGuia({ guia, url, nombre }: { guia: string; url: string; nombre: string }) {
  const [copiada, setCopiada] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(guia);
          setCopiada(true);
        } catch {
          // Sin permiso de portapapeles: igual se abre la página
        }
        window.open(url, "_blank", "noopener");
      }}
      className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs hover:bg-gray-50"
      title="Copia la guía y abre la página de rastreo: solo pega con Cmd + V"
    >
      {copiada ? `✓ Guía copiada · pégala en ${nombre}` : `🔎 Rastrear en ${nombre}`}
    </button>
  );
}
