import { agregarNota } from "@/app/(panel)/logistica/acciones";
import type { EstadoGestion, Gestion, TipoNota } from "@/lib/types";
import { PAISES } from "@/lib/paises";

export const TIPOS: Record<TipoNota, string> = {
  llamada_contesto: "📞 Llamada · contestó",
  llamada_no_contesto: "📵 Llamada · no contestó",
  whatsapp: "💬 WhatsApp enviado",
  descuento: "🏷️ Descuento ofrecido",
  confirmo: "✅ Confirmó",
  cancelo: "❌ Canceló",
  reprogramado: "📅 Entrega reprogramada",
  direccion_corregida: "📍 Dirección corregida",
  solicitud_transportadora: "🚚 Solicitud a la transportadora/Dropi",
  cambio_novedad: "🔁 Cambio en la novedad",
  nota: "📝 Nota",
};

const ESTADOS: Record<EstadoGestion, string> = {
  nuevo: "Nuevo",
  en_contacto: "En contacto",
  esperando: "Esperando",
  resuelta: "Resuelta",
};

/** Fecha en la hora de la tienda: "11/12 16:06". */
function fecha(iso: string, pais: string) {
  const d = new Date(Date.parse(iso) + (PAISES[pais]?.utc ?? -5) * 3600e3).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`;
}

/**
 * Historial de lo que se hizo con el cliente de un pedido (llamadas,
 * WhatsApp, descuentos…), con un formulario para agregar la siguiente acción.
 */
export function HistorialGestion({ id, gestion, pais, abierto = false }: { id: string; gestion?: Gestion; pais: string; abierto?: boolean }) {
  const historial = [...(gestion?.historial ?? (gestion?.nota ? [{ fecha: gestion.actualizado, tipo: "nota" as const, texto: gestion.nota }] : []))].reverse();
  const ultima = historial[0];
  const campo = "rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm";
  return (
    <details open={abierto} className="group rounded-xl border border-gray-100 bg-gray-50/60 text-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="font-medium">
          Historial ({historial.length})
          {ultima && <span className="ml-2 font-normal text-gray-500">· {TIPOS[ultima.tipo]} {fecha(ultima.fecha, pais)}</span>}
        </span>
        <span className="text-xs text-blue-600 group-open:hidden">+ Agregar gestión</span>
      </summary>
      <div className="space-y-3 border-t border-gray-100 p-3">
        {historial.length > 0 && (
          <ol className="space-y-2 border-l-2 border-gray-200 pl-3">
            {historial.map((n, i) => (
              <li key={i}>
                <div className="text-xs text-gray-500">
                  {fecha(n.fecha, pais)}
                  {n.autor && ` · ${n.autor.split("@")[0]}`}
                </div>
                <div>
                  <b className="font-medium">{TIPOS[n.tipo]}</b>
                  {n.texto && <span className="text-gray-700"> — {n.texto}</span>}
                </div>
              </li>
            ))}
          </ol>
        )}
        <form action={agregarNota} className="flex flex-wrap gap-2">
          <input type="hidden" name="id" value={id} />
          <select name="tipo" defaultValue="llamada_no_contesto" className={campo}>
            {(Object.keys(TIPOS) as TipoNota[]).map((t) => <option key={t} value={t}>{TIPOS[t]}</option>)}
          </select>
          <input name="texto" placeholder="Detalle (ej. le ofrecí 10% de descuento)" className={`${campo} min-w-48 flex-1`} />
          <select name="estado" defaultValue="" className={campo} title="Estado de la gestión">
            <option value="">Estado: {ESTADOS[gestion?.estado ?? "nuevo"]} (sin cambio)</option>
            {(Object.keys(ESTADOS) as EstadoGestion[]).map((e) => <option key={e} value={e}>→ {ESTADOS[e]}</option>)}
          </select>
          <button className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm text-white">Agregar</button>
        </form>
      </div>
    </details>
  );
}
