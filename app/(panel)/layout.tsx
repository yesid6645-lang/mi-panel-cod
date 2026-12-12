import Link from "next/link";
import { leerConfig } from "@/lib/db";
import { usuarioActual } from "@/lib/auth";
import { salir } from "@/app/login/acciones";
import { SelectorTienda } from "@/components/SelectorTienda";
import { Vigilante } from "@/components/Vigilante";
import { cookies } from "next/headers";
import { COOKIE_TIENDA } from "@/lib/tiendas";
import { diasParaVencer, DIAS_AVISO } from "@/lib/meta";
import { PAISES } from "@/lib/paises";

type ItemMenu = { href: string; label: string; pronto?: boolean };

const MENU: { seccion: string; items: ItemMenu[] }[] = [
  { seccion: "Principal", items: [{ href: "/", label: "Dashboard" }, { href: "/general", label: "Vista general" }] },
  {
    seccion: "E-commerce",
    items: [
      { href: "/productos", label: "Productos" },
      { href: "/costos", label: "Costos por producto" },
      { href: "/direcciones", label: "Confirmación de direcciones" },
      { href: "/logistica", label: "Gestión logística" },
      { href: "/mapa", label: "Mapa logístico" },
    ],
  },
  { seccion: "Herramientas", items: [{ href: "/configuracion", label: "Tiendas y conexiones" }, { href: "/bloqueados", label: "Clientes bloqueados" }] },
];

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  // Recordatorio: el permiso de Meta dura ~60 días
  let db: Awaited<ReturnType<typeof leerConfig>>;
  try {
    db = await leerConfig();
  } catch (e) {
    return (
      <div className="mx-auto max-w-xl space-y-3 p-8">
        <h1 className="text-xl font-semibold">No se pudo conectar con la base de datos</h1>
        <p className="rounded-xl bg-red-50 p-4 font-mono text-sm text-red-700">{(e as Error).message}</p>
        <p className="text-sm text-gray-600">
          Revisa las variables de Supabase en Netlify. En <a href="/diagnostico" className="text-blue-600 underline">/diagnostico</a> ves cuál falla.
        </p>
      </div>
    );
  }
  const dias = diasParaVencer(db.meta);
  const aviso =
    dias === null ? null : dias < 0 ? "Tu conexión con Meta venció: la pauta no se está actualizando." : dias <= DIAS_AVISO ? `Tu conexión con Meta vence en ${dias} días.` : null;
  const usuario = await usuarioActual();
  const elegida = (await cookies()).get(COOKIE_TIENDA)?.value;
  const activa = db.tiendas.find((t) => t.id === elegida) ?? db.tiendas[0];
  const nuevas = activa?.contadores?.novedadesNuevas ?? 0;
  return (
    <div className="min-h-screen md:flex">
        <aside className="border-b border-gray-200 bg-white p-4 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
          <div className="mb-4 text-lg font-bold">CRM Service</div>
          <SelectorTienda tiendas={db.tiendas.map((t) => ({ id: t.id, nombre: t.nombre, nuevas: t.contadores?.novedadesNuevas ?? 0 }))} />
          <nav className="flex gap-4 overflow-x-auto md:block md:space-y-6">
            {MENU.map((s) => (
              <div key={s.seccion}>
                <div className="etiqueta mb-2 hidden md:block">{s.seccion}</div>
                <div className="flex gap-1 md:block md:space-y-1">
                  {s.items.map((i) =>
                    i.pronto ? (
                      // Pantallas aún no construidas: se ven pero no se pueden abrir
                      <span key={i.href} className="flex cursor-default items-center justify-between whitespace-nowrap rounded-lg px-3 py-2 text-sm text-gray-400">
                        {i.label}
                        <span className="ml-2 text-[10px]">pronto</span>
                      </span>
                    ) : (
                      <Link key={i.href} href={i.href} className="flex items-center justify-between whitespace-nowrap rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-100">
                        {i.label}
                        {i.href === "/logistica" && nuevas > 0 && (
                          <span className="ml-2 rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white" title="Novedades nuevas sin atender">{nuevas}</span>
                        )}
                      </Link>
                    ),
                  )}
                </div>
              </div>
            ))}
          </nav>
          <Vigilante tiendaId={activa?.id} />
          {usuario && (
            <form action={salir} className="mt-6 border-t border-gray-100 pt-4 text-xs text-gray-500">
              <div className="truncate">{usuario}</div>
              <button className="mt-1 text-blue-600 hover:underline">Cerrar sesión</button>
            </form>
          )}
        </aside>
        <main className="min-w-0 flex-1 p-4 md:p-8">
          {activa && db.tiendas.length > 1 && (
            <div className="mx-auto mb-4 flex max-w-7xl flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-2 text-sm text-blue-900">
              <span>🏪 Estás viendo <b>{activa.nombre}</b> · {PAISES[activa.pais]?.nombre ?? activa.pais} · {activa.moneda}. Todo lo de esta pantalla es solo de esta tienda.</span>
              <span className="text-xs text-blue-700">Cambia de tienda en el menú (Tienda activa)</span>
            </div>
          )}
          {aviso && (
            <Link href="/configuracion" className="mx-auto mb-6 block max-w-7xl rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              ⚠️ {aviso} <b>Renovar ahora →</b>
            </Link>
          )}
          {children}
        </main>
    </div>
  );
}
