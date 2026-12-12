import { guardarNovedad } from "@/app/(panel)/logistica/acciones";
import { ESTADOS_NOVEDAD, SOLUCIONES, TIPOS_NOVEDAD, mensajeNovedad, type FilaNovedad } from "@/lib/novedades";
import { numeroWhatsapp, PAISES, textoHoras } from "@/lib/paises";
import { NOMBRE_ESTADO } from "@/lib/volty";
import { dinero } from "@/lib/formato";
import type { EstadoNovedad, SolucionNovedad, TipoNovedad } from "@/lib/types";
import { HistorialGestion } from "./HistorialGestion";
import { HistorialGuia } from "./HistorialGuia";

/** ISO → valor de <input type="datetime-local"> en la hora de la tienda. */
function aLocal(iso: string | undefined, pais: string) {
  if (!iso) return "";
  return new Date(Date.parse(iso) + (PAISES[pais]?.utc ?? -5) * 3600e3).toISOString().slice(0, 16);
}

/**
 * Una novedad: el resumen en una línea y, al abrirla, todo lo necesario para
 * gestionarla: datos del pedido, acciones rápidas, ficha y línea de tiempo.
 */
export function PanelNovedad({ f, pais, responsables }: { f: FilaNovedad; pais: string; responsables: string[] }) {
  const p = f.pedido;
  const tipo = f.ficha.tipo ?? "otro";
  const est = ESTADOS_NOVEDAD[f.ficha.estado];
  const tel = numeroWhatsapp(p.telefono, pais);
  const campo = "w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm";
  return (
    <details className={`tarjeta group overflow-hidden ${f.nueva || f.plazoVencido ? "border-red-300" : f.vencida || f.porVencer ? "border-amber-300" : ""}`}>
      <summary className="grid cursor-pointer list-none gap-2 p-4 md:grid-cols-[auto_1.3fr_1.2fr_1fr_auto] md:items-center">
        <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${est.color}`}>{f.nueva ? "🔴 " : ""}{est.nombre}</span>
        <div>
          <div className="font-medium">{p.cliente || "Sin nombre"}</div>
          <div className="text-xs text-gray-500">{p.ciudad} · {p.transportadora}</div>
        </div>
        <div>
          <div className="text-sm font-medium">{TIPOS_NOVEDAD[tipo].nombre}</div>
          <div className="truncate text-xs text-gray-500">{p.novedad ?? p.estado}</div>
        </div>
        <div className="text-xs text-gray-500">
          <div>Hace <b className="text-gray-800">{textoHoras(f.horasDesdeDetectada)}</b></div>
          {f.resultado && (
            <div className={`font-semibold ${f.resultado === "entregado" ? "text-emerald-600" : "text-gray-600"}`}>
              {f.resultado === "entregado" ? "✅ Entregado tras la novedad" : "↩️ Se devolvió"}
              {f.horasHastaCierre != null && ` · en ${textoHoras(f.horasHastaCierre)}`}
            </div>
          )}
          {f.horasRestantes != null && (
            <div className={f.plazoVencido ? "font-semibold text-red-600" : f.porVencer ? "font-semibold text-amber-600" : ""}>
              {f.plazoVencido ? `⛔ Plazo vencido hace ${textoHoras(-f.horasRestantes)}` : `⏳ Quedan ${textoHoras(f.horasRestantes)} de plazo`}
            </div>
          )}
          {f.ficha.proximaAccion && (
            <div className={f.vencida ? "font-semibold text-red-600" : ""}>
              {f.vencida ? "⏰ Vencida: " : "Próxima: "}{aLocal(f.ficha.proximaAccion, pais).replace("T", " ")}
            </div>
          )}
        </div>
        <span className="text-xs text-blue-600 group-open:hidden">Gestionar ▾</span>
      </summary>

      <div className="grid gap-5 border-t border-gray-100 bg-gray-50/40 p-4 lg:grid-cols-[1fr_1.2fr]">
        {/* Datos del pedido y acciones rápidas */}
        <div className="space-y-3 text-sm">
          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Pedido</div>
            <div><b>{p.productoNombre}{p.unidades > 1 ? ` x${p.unidades}` : ""}</b> · {dinero(p.total)}</div>
            <div className="text-gray-600">Guía <span className="font-mono">{p.guia ?? "—"}</span> · {p.transportadora}</div>
            <div className="text-gray-600">Estado en Dropi: {p.estado}</div>
            {p.volty && <div className="text-violet-700">VoltyChat #{p.volty.numero}{p.volty.referencia ? ` · ${p.volty.referencia}` : ""} · {NOMBRE_ESTADO[p.volty.estado] ?? p.volty.estado}</div>}
            {p.novedad && <div className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-amber-800">⚠️ {p.novedad}</div>}
          </div>
          <HistorialGuia pedido={p} abierto />
          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Cliente</div>
            <div className="font-medium">{p.cliente}</div>
            <div className="text-blue-600">{p.telefono}</div>
            <div className="text-gray-600">{p.direccion ?? "Sin dirección registrada"}</div>
            <div className="text-gray-500">{p.ciudad}{p.provincia ? `, ${p.provincia}` : ""}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`tel:+${tel}`} className="rounded-xl border border-gray-200 bg-white px-3 py-2 hover:bg-gray-50">📞 Llamar</a>
            <a href={`https://wa.me/${tel}?text=${encodeURIComponent(mensajeNovedad(tipo, p, dinero(p.total)))}`} target="_blank" rel="noreferrer" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700 hover:bg-emerald-100">
              💬 WhatsApp ({TIPOS_NOVEDAD[tipo].nombre.split(" ").slice(1).join(" ")})
            </a>
          </div>
          <p className="text-xs text-gray-400">El mensaje de WhatsApp cambia según el tipo de novedad.</p>
        </div>

        {/* Ficha de la novedad */}
        <div className="space-y-3">
          <form action={guardarNovedad} className="grid gap-3 rounded-xl bg-white p-3 text-sm sm:grid-cols-2">
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="pais" value={pais} />
            <div className="etiqueta sm:col-span-2">Ficha de la novedad</div>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Tipo de novedad</span>
              <select name="tipoNovedad" defaultValue={tipo} className={campo}>
                {(Object.keys(TIPOS_NOVEDAD) as TipoNovedad[]).map((t) => <option key={t} value={t}>{TIPOS_NOVEDAD[t].nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Solución</span>
              <select name="solucion" defaultValue={f.ficha.solucion ?? ""} className={campo}>
                <option value="">Sin definir</option>
                {(Object.keys(SOLUCIONES) as SolucionNovedad[]).map((s) => <option key={s} value={s}>{SOLUCIONES[s]}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Estado</span>
              <select name="estadoNovedad" defaultValue={f.ficha.estado === "nueva" ? "en_gestion" : f.ficha.estado} className={campo}>
                {(Object.keys(ESTADOS_NOVEDAD) as EstadoNovedad[]).filter((e) => e !== "nueva").map((e) => <option key={e} value={e}>{ESTADOS_NOVEDAD[e].nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-gray-500">Responsable</span>
              <input name="responsable" list={`resp-${p.id}`} defaultValue={f.ficha.responsable} placeholder="Quién la lleva" className={campo} />
              <datalist id={`resp-${p.id}`}>{responsables.map((r) => <option key={r} value={r} />)}</datalist>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs text-gray-500">Próxima acción (te avisa cuando se venza)</span>
              <input type="datetime-local" name="proximaAccion" defaultValue={aLocal(f.ficha.proximaAccion, pais)} className={campo} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs text-gray-500">Comentario</span>
              <textarea name="comentario" rows={2} placeholder="Ej. el cliente pide entrega el sábado en la tarde" className={campo} />
            </label>
            <button className="rounded-lg bg-gray-900 px-4 py-2 text-white sm:col-span-2">Guardar ficha</button>
          </form>
          <HistorialGestion id={p.id} gestion={f.gestion} pais={pais} abierto />
        </div>
      </div>
    </details>
  );
}
