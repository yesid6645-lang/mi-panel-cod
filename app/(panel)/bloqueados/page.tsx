import { leerConfig } from "@/lib/db";
import { leerTienda } from "@/lib/tiendas";
import { bloqueadosDe } from "@/lib/riesgo";
import { bloquear, desbloquear } from "./acciones";

export const dynamic = "force-dynamic";

export default async function Bloqueados() {
  const { tienda } = await leerTienda("9999-12-31");
  const lista = bloqueadosDe((await leerConfig()).bloqueados, tienda?.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const campo = "rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm";
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <div className="etiqueta">Herramientas</div>
        <h1 className="text-2xl font-semibold">Clientes bloqueados</h1>
        <p className="text-sm text-gray-500">Solo para <b>{tienda?.nombre}</b> (cada tienda tiene su lista): si un cliente bloqueado vuelve a pedir, el pedido sale en rojo en Confirmación de direcciones.</p>
      </header>
      <form action={bloquear} className="tarjeta flex flex-wrap gap-2 p-4">
        <input name="telefono" required placeholder="Teléfono" className={campo} />
        <input name="nombre" placeholder="Nombre (opcional)" className={campo} />
        <input name="motivo" required placeholder="Motivo" className={`${campo} min-w-48 flex-1`} />
        <button className="rounded-xl bg-red-600 px-4 py-2 text-sm text-white">Bloquear</button>
      </form>
      <div className="tarjeta divide-y divide-gray-100">
        {lista.length === 0 && <p className="p-6 text-center text-sm text-gray-400">No hay clientes bloqueados.</p>}
        {lista.map((b) => (
          <div key={b.telefono} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div>
              <div className="font-medium">{b.nombre ?? "Sin nombre"} · <span className="font-mono">{b.telefono}</span></div>
              <div className="text-gray-500">{b.motivo} · {b.fecha.slice(0, 10)}{b.por ? ` · ${b.por.split("@")[0]}` : ""}</div>
            </div>
            <form action={desbloquear}>
              <input type="hidden" name="telefono" value={b.telefono} />
              <button className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs hover:bg-gray-50">Desbloquear</button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}
