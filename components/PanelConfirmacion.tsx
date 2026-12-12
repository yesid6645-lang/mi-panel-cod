import { guardarConfirmacion } from "@/app/(panel)/logistica/acciones";
import { ESTADOS_CONFIRMACION, MOTIVOS, MENSAJES, llenar, type FilaConfirmar } from "@/lib/confirmaciones";
import { numeroWhatsapp, PAISES, textoHoras } from "@/lib/paises";
import { dinero } from "@/lib/formato";
import type { EstadoConfirmacion, MotivoNoConfirma } from "@/lib/types";
import { HistorialGestion } from "./HistorialGestion";

function aLocal(iso: string | undefined, pais: string) {
  if (!iso) return "";
  return new Date(Date.parse(iso) + (PAISES[pais]?.utc ?? -5) * 3600e3).toISOString().slice(0, 16);
}

/** Color según cuánto lleva esperando: más de 4 h atención, más de 24 h urgente. */
export const nivelEspera = (h: number | null) =>
  h === null ? "bg-gray-100 text-gray-500" : h >= 24 ? "bg-red-50 text-red-600" : h >= 4 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700";

/** Un pedido sin confirmar: resumen en una línea y, al hacer clic, todo para gestionarlo. */
export function PanelConfirmacion({ f, pais, responsables }: { f: FilaConfirmar; pais: string; responsables: string[] }) {
  const est = ESTADOS_CONFIRMACION[f.ficha.estado];
  const tel = numeroWhatsapp(f.telefono, pais);
  const datos = { cliente: f.cliente, productos: f.productos, total: dinero(f.total) };
  const campo = "w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm";
  return (
    <details className={`tarjeta group overflow-hidden ${f.ficha.estado === "sin_contactar" && (f.horas ?? 0) >= 4 ? "border-red-300" : f.vencida ? "border-amber-300" : ""}`}>
      <summary className="grid cursor-pointer list-none gap-2 p-4 md:grid-cols-[auto_1.3fr_1.5fr_auto_auto] md:items-center">
        <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${est.color}`}>{est.nombre}</span>
        <div>
          <div className="font-medium">{f.cliente || "Sin nombre"}</div>
          <div className="text-xs text-gray-500">{f.ciudad} · {f.telefono}</div>
        </div>
        <div>
          <div className="text-sm font-medium">{f.productos} · {dinero(f.total)}</div>
          <div className="text-xs text-gray-500">
            {f.numero} · {f.intentos} {f.intentos === 1 ? "intento" : "intentos"}
            {f.ficha.motivo && ` · ${MOTIVOS[f.ficha.motivo]}`}
            {f.vencida && <span className="font-semibold text-red-600"> · ⏰ acción vencida</span>}
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-center text-sm font-medium ${nivelEspera(f.horas)}`}>hace {textoHoras(f.horas)}</span>
        <span className="text-xs text-blue-600 group-open:hidden">Gestionar ▾</span>
      </summary>

      <div className="grid gap-5 border-t border-gray-100 bg-gray-50/40 p-4 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-3 text-sm">
          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Pedido</div>
            <div><b>{f.productos}</b> · {dinero(f.total)}</div>
            <div className="text-gray-600">{f.numero}</div>
            <div className="text-gray-600">Estado en la tienda: {f.estadoTienda}</div>
          </div>
          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Cliente</div>
            <div className="font-medium">{f.cliente}</div>
            <div className="text-blue-600">{f.telefono}</div>
            <div className="text-gray-500">{f.ciudad}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`tel:+${tel}`} className="rounded-xl border border-gray-200 bg-white px-3 py-2 hover:bg-gray-50">📞 Llamar</a>
            {(
              [
                ["confirmar", "💬 Confirmar"],
                ["recordatorio", "🔁 Recordatorio"],
                ["descuento", "🎁 Ofrecer descuento"],
              ] as const
            ).map(([k, l]) => (
              <a key={k} href={`https://wa.me/${tel}?text=${encodeURIComponent(llenar(MENSAJES[k], datos))}`} target="_blank" rel="noreferrer" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700 hover:bg-emerald-100">
                {l}
              </a>
            ))}
          </div>
          <p className="text-xs text-gray-400">Cada botón de WhatsApp abre el chat con un mensaje distinto, listo para enviar.</p>
        </div>

        <div className="space-y-3">
          <form action={guardarConfirmacion} className="grid gap-3 rounded-xl bg-white p-3 text-sm sm:grid-cols-2">
            <input type="hidden" name="id" value={f.id} />
            <input type="hidden" name="pais" value={pais} />
            <div className="etiqueta sm:col-span-2">Seguimiento de la confirmación</div>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Estado</span>
              <select name="estadoConfirmacion" defaultValue={f.ficha.estado === "sin_contactar" ? "contactado" : f.ficha.estado} className={campo}>
                {(Object.keys(ESTADOS_CONFIRMACION) as EstadoConfirmacion[]).map((e) => <option key={e} value={e}>{ESTADOS_CONFIRMACION[e].nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Motivo si no confirma</span>
              <select name="motivo" defaultValue={f.ficha.motivo ?? ""} className={campo}>
                <option value="">Sin definir</option>
                {(Object.keys(MOTIVOS) as MotivoNoConfirma[]).map((m) => <option key={m} value={m}>{MOTIVOS[m]}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Responsable</span>
              <input name="responsable" list={`respc-${f.id}`} defaultValue={f.ficha.responsable} placeholder="Quién lo lleva" className={campo} />
              <datalist id={`respc-${f.id}`}>{responsables.map((r) => <option key={r} value={r} />)}</datalist>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Próxima acción</span>
              <input type="datetime-local" name="proximaAccion" defaultValue={aLocal(f.ficha.proximaAccion, pais)} className={campo} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs text-gray-500">Comentario</span>
              <textarea name="comentario" rows={2} placeholder="Ej. dice que confirma cuando le paguen el viernes" className={campo} />
            </label>
            <button className="rounded-lg bg-gray-900 px-4 py-2 text-white sm:col-span-2">Guardar seguimiento</button>
          </form>
          <HistorialGestion id={f.id} gestion={f.gestion} pais={pais} abierto />
        </div>
      </div>
    </details>
  );
}
