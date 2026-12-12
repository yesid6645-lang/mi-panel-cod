"use client";

import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";

export interface OpcionCampana {
  id: string;
  nombre: string;
  cuenta: string;
  activa: boolean;
  gasto: number;
  chats: number;
  gastoTexto: string;
  marcada: boolean;
  otroProducto?: string; // si hoy cuenta para otro producto
  porNombre?: boolean; // marcada porque el nombre coincide (no se eligió a mano)
}

function Guardar() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60">
      {pending ? "Guardando y recalculando con Meta…" : "Guardar y recalcular CPA / ROAS"}
    </button>
  );
}

/** Lista de campañas con buscador; las marcadas son las de este producto. */
export function SelectorCampanas({ opciones }: { opciones: OpcionCampana[] }) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "activas" | "gasto" | "marcadas">("gasto");
  const [marcadas, setMarcadas] = useState(() => new Set(opciones.filter((o) => o.marcada).map((o) => o.id)));
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return opciones
      .filter((o) => !t || o.nombre.toLowerCase().includes(t) || o.cuenta.toLowerCase().includes(t))
      .filter((o) => filtro === "todas" || (filtro === "activas" ? o.activa : filtro === "gasto" ? o.gasto > 0 || marcadas.has(o.id) : marcadas.has(o.id)));
  }, [opciones, q, filtro, marcadas]);
  const cambiar = (id: string) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const campo = "rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm";
  return (
    <div className="space-y-3">
      {/* Las marcadas que el filtro esconde también se envían */}
      {[...marcadas].filter((id) => !visibles.some((o) => o.id === id)).map((id) => <input key={id} type="hidden" name="campanas" value={id} />)}
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar campaña o cuenta…" className={`${campo} min-w-56 flex-1`} />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)} className={campo}>
          <option value="gasto">Con gasto este mes</option>
          <option value="activas">Solo activas</option>
          <option value="marcadas">Solo las marcadas</option>
          <option value="todas">Todas</option>
        </select>
      </div>
      <div className="text-xs text-gray-500">{marcadas.size} {marcadas.size === 1 ? "campaña marcada" : "campañas marcadas"} · mostrando {visibles.length} de {opciones.length}</div>
      <div className="max-h-[28rem] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 bg-white">
        {visibles.length === 0 && <div className="p-6 text-center text-sm text-gray-500">No hay campañas con ese filtro.</div>}
        {visibles.map((o) => {
          const on = marcadas.has(o.id);
          return (
            <label key={o.id} className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm hover:bg-gray-50 ${on ? "bg-blue-50/60" : ""}`}>
              <input type="checkbox" name="campanas" value={o.id} checked={on} onChange={() => cambiar(o.id)} className="mt-1" />
              <span className="flex-1">
                <span className="font-medium">{o.nombre}</span>
                <span className="block text-xs text-gray-500">
                  {o.cuenta} · {o.activa ? <span className="text-emerald-600">activa</span> : "pausada"}
                  {o.porNombre && on && <span className="text-amber-600"> · se había asignado por el nombre</span>}
                  {o.otroProducto && <span className="text-amber-600"> · hoy cuenta para {o.otroProducto}{on ? " (se moverá aquí)" : ""}</span>}
                </span>
              </span>
              <span className="text-right text-xs text-gray-500">
                <span className="block font-medium text-gray-800">{o.gastoTexto}</span>
                {o.chats} chats
              </span>
            </label>
          );
        })}
      </div>
      <Guardar />
    </div>
  );
}
