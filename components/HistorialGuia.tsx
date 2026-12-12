import type { Pedido } from "@/lib/types";
import { RastrearGuia } from "./RastrearGuia";

// Estados normales del viaje: lo demás (incidencias, reprogramaciones…) se resalta
const NORMAL = /^(GENERADA|SOLICITADO|RECOLECTADO|EN TR[AÁ]NSITO|EN RUTA|EN REPARTO|EN INVENTARIO|RECIBIDO EN EXPRESS CENTER|GUIA GENERADA|PREPARADO.*|PENDIENTE.*)$/i;
const BUENO = /ENTREGAD|SOLUCION APROBADA/i;
const MALO = /DEVOL|DEVUELT|CANCELAD|RETORNAD/i;

/** Páginas de rastreo por transportadora. */
export const RASTREO: Record<string, { nombre: string; url: string }> = {
  FORZA: { nombre: "Forza", url: "https://rastreo.forzadelivery.com/" },
};

const fechaCorta = (f: string) => f.replace("T", " ").slice(0, 16);

/**
 * Línea de tiempo de la guía tal como la reporta la transportadora (vía Dropi),
 * con las fotos de evidencia del mensajero.
 */
export function HistorialGuia({ pedido, abierto = false }: { pedido: Pedido; abierto?: boolean }) {
  const movs = pedido.movimientos ?? [];
  const rastreo = RASTREO[pedido.transportadora.toUpperCase()];
  const fotos = movs.filter((m) => m.foto).length;
  return (
    <details open={abierto} className="rounded-xl bg-white p-3 text-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
        <span className="etiqueta">📜 Historial de la guía ({movs.length}{fotos ? ` · 📷 ${fotos}` : ""})</span>
        {pedido.guia && rastreo && <RastrearGuia guia={pedido.guia} url={rastreo.url} nombre={rastreo.nombre} />}
      </summary>
      {movs.length === 0 ? (
        <p className="mt-2 text-xs text-gray-500">Dropi aún no trae movimientos de esta guía. Dale a ↻ Actualizar para traerlos.</p>
      ) : (
        <ol className="mt-3 space-y-0">
          {[...movs].reverse().map((m, i) => {
            const color = BUENO.test(m.texto) ? "bg-emerald-500" : MALO.test(m.texto) ? "bg-red-500" : NORMAL.test(m.texto.trim()) ? "bg-gray-300" : "bg-amber-500";
            const destacado = color === "bg-amber-500" || color === "bg-red-500";
            return (
              <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
                <span className="flex flex-col items-center">
                  <span className={`mt-1 h-2.5 w-2.5 rounded-full ${color}`} />
                  {i < movs.length - 1 && <span className="w-px flex-1 bg-gray-200" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block ${destacado ? "font-medium text-amber-800" : ""} ${color === "bg-red-500" ? "text-red-700" : ""}`}>{m.texto}</span>
                  <span className="block text-xs text-gray-400">{fechaCorta(m.fecha)}{i === 0 ? " · último" : ""}</span>
                  {m.foto && (
                    <a href={m.foto} target="_blank" rel="noreferrer" className="mt-1 inline-block" title="Ver la foto en grande">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.foto} alt={`Evidencia: ${m.texto}`} loading="lazy" className="h-24 w-24 rounded-lg border border-gray-200 object-cover" />
                    </a>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </details>
  );
}
