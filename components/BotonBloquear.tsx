import { bloquear, desbloquear } from "@/app/(panel)/bloqueados/acciones";
import type { Bloqueado } from "@/lib/types";
import { ultimos8 } from "@/lib/shopify";

const MOTIVOS = ["Devolvió varios pedidos", "Huella mala en Dropi", "No recibe / nunca contesta", "Pedido falso o broma", "Pide y cancela seguido"];

/** Bloquear o desbloquear al cliente desde cualquier pedido. */
export function BotonBloquear({ telefono, nombre, bloqueado }: { telefono: string; nombre: string; bloqueado?: Bloqueado }) {
  if (bloqueado)
    return (
      <form action={desbloquear} className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-2 text-sm text-red-700">
        <input type="hidden" name="telefono" value={bloqueado.telefono} />
        🚫 Bloqueado: {bloqueado.motivo}
        <button className="rounded-lg border border-red-200 bg-white px-2 py-1 text-xs">Desbloquear</button>
      </form>
    );
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-red-600">🚫 Bloquear cliente</summary>
      <form action={bloquear} className="mt-2 flex flex-wrap gap-2">
        <input type="hidden" name="telefono" value={ultimos8(telefono)} />
        <input type="hidden" name="nombre" value={nombre} />
        <select name="motivo" className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm">
          {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
        </select>
        <button className="rounded-lg bg-red-600 px-3 py-1.5 text-white">Bloquear</button>
      </form>
    </details>
  );
}
