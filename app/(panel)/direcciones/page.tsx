import Link from "next/link";
import { leerTienda } from "@/lib/tiendas";
import { leer, leerConfig } from "@/lib/db";
import { NIVEL_RIESGO } from "@/lib/riesgo";
import { BotonBloquear } from "@/components/BotonBloquear";
import { bloqueadosDe } from "@/lib/riesgo";
import { pedidosPorValidar, type FilaDireccion } from "@/lib/direcciones";
import { REGIONES, linkGoogleMaps, mensajePedirDatos, type Semaforo } from "@/lib/validacion";
import { numeroWhatsapp, textoHoras } from "@/lib/paises";
import { dinero, pct } from "@/lib/formato";
import { HistorialGestion } from "@/components/HistorialGestion";
import { VerificarMapa } from "@/components/VerificarMapa";
import { ConsultarHuella } from "@/components/ConsultarHuella";
import { BotonActualizar } from "@/components/BotonActualizar";
import { corregirDireccion, decidir } from "./acciones";
import type { EstadoValidacion } from "@/lib/types";

export const dynamic = "force-dynamic";

const LUZ: Record<Semaforo, { punto: string; caja: string; nombre: string }> = {
  verde: { punto: "bg-emerald-500", caja: "bg-emerald-50 text-emerald-700", nombre: "Lista para despachar" },
  amarillo: { punto: "bg-amber-400", caja: "bg-amber-50 text-amber-700", nombre: "Revisar" },
  rojo: { punto: "bg-red-500", caja: "bg-red-50 text-red-700", nombre: "No despachar así" },
};

const DECISION: Record<EstadoValidacion, string> = {
  pendiente: "Por validar",
  validada: "✅ Validada",
  pedir_datos: "⚠️ Pidiendo datos",
  no_despachar: "❌ No despachar",
};

const BANDEJAS = [
  ["pendiente", "Por validar"],
  ["rojo", "🔴 Rojos"],
  ["amarillo", "🟡 Amarillos"],
  ["verde", "🟢 Verdes"],
  ["pedir_datos", "Pidiendo datos"],
  ["validada", "Validadas"],
  ["no_despachar", "No despachar"],
] as const;

type Params = { bandeja?: string; q?: string };

export default async function Direcciones({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const hace90 = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const { db, tienda } = await leerTienda(hace90);
  const pais = tienda?.pais ?? "GT";
  const { bloqueados: todos, tiendas } = await leerConfig();
  // Historial del cliente: solo tiendas del mismo país (otro país es otro negocio y otros clientes)
  const delPais = new Set(tiendas.filter((t) => t.pais === pais).map((t) => t.id));
  const historial = (await leer(undefined, new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10))).pedidos.filter((p) => delPais.has(p.tiendaId));
  const bloqueados = bloqueadosDe(todos, tienda?.id);
  const filas = pedidosPorValidar({ volty: db.pedidosVolty ?? [], shopify: db.pedidosShopify ?? [], historial, gestiones: db.gestiones ?? {}, pais, bloqueados });
  const base = filas.filter((f) => !sp.q || [f.volty.cliente, f.volty.telefono, f.volty.referencia, f.ciudad, f.direccion].some((x) => x?.toLowerCase().includes(sp.q!.toLowerCase())));
  const pend = base.filter((f) => f.ficha.estado === "pendiente");
  const de: Record<string, FilaDireccion[]> = {
    pendiente: pend,
    rojo: pend.filter((f) => f.evaluacion.semaforo === "rojo"),
    amarillo: pend.filter((f) => f.evaluacion.semaforo === "amarillo"),
    verde: pend.filter((f) => f.evaluacion.semaforo === "verde"),
    pedir_datos: base.filter((f) => f.ficha.estado === "pedir_datos"),
    validada: base.filter((f) => f.ficha.estado === "validada"),
    no_despachar: base.filter((f) => f.ficha.estado === "no_despachar"),
  };
  const bandeja = BANDEJAS.some(([k]) => k === sp.bandeja) ? sp.bandeja! : "pendiente";
  const lista = de[bandeja];
  const sinDireccion = pend.filter((f) => !f.direccion);
  const sinMapa = pend.filter((f) => f.direccion && !f.ficha.geo);
  const sinHuella = pend.filter((f) => !f.ficha.huellaDropi || f.ficha.huellaDropi.error);
  const conDropi = !!tienda?.dropiMcp?.accessToken;
  const huellaMala = pend.filter((f) => f.evaluacion.huella.nivel === "mala" || (f.ficha.huellaDropi?.devolucion ?? 0) >= 50);
  const noForza = pend.filter((f) => f.volty.transportadora && !/forza/i.test(f.volty.transportadora));
  const hoy = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="etiqueta">Antes de despachar</div>
          <h1 className="text-2xl font-semibold">Confirmación de direcciones</h1>
          <p className="max-w-2xl text-sm text-gray-500">
            Pedidos confirmados en VoltyChat que aún no se despachan a Dropi. Revisa cobertura de Forza, que la dirección tenga lo que pide su región, la huella del cliente y el mapa. Despacha solo los validados.
          </p>
        </div>
        <BotonActualizar tiendaId={tienda?.id} desde={hoy.slice(0, 8) + "01"} hasta={hoy} />
      </header>

      {!tienda?.shopify?.dominio && (
        <p className="tarjeta p-4 text-sm text-amber-700">Conecta Shopify en Tiendas y conexiones: de ahí sale la dirección que escribió el cliente.</p>
      )}

      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Por validar", String(pend.length), "", dinero(pend.reduce((a, f) => a + f.volty.total, 0))],
          ["🔴 No despachar así", String(de.rojo.length), de.rojo.length ? "text-red-600" : "", dinero(de.rojo.reduce((a, f) => a + f.volty.total, 0)) + " en riesgo"],
          ["🟡 Revisar", String(de.amarillo.length), de.amarillo.length ? "text-amber-600" : "", ""],
          ["🟢 Listos", String(de.verde.length), "text-emerald-600", ""],
          ["Riesgo alto", String(pend.filter((f) => f.riesgo.nivel === "alto").length), pend.some((f) => f.riesgo.nivel === "alto") ? "text-red-600" : "", `${huellaMala.length} con huella mala`],
          ["Sin Forza / sin dirección", `${noForza.length} / ${sinDireccion.length}`, noForza.length || sinDireccion.length ? "text-amber-600" : "", "otra transportadora · no está en Shopify"],
        ].map(([t, v, c, n]) => (
          <div key={t} className="tarjeta p-4">
            <div className="text-xs text-gray-500">{t}</div>
            <div className={`text-xl font-semibold ${c}`}>{v}</div>
            {n && <div className="text-[11px] text-gray-400">{n}</div>}
          </div>
        ))}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {BANDEJAS.map(([k, l]) => (
          <Link key={k} href={`/direcciones?bandeja=${k}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`} className={`rounded-xl border px-4 py-2 text-sm ${bandeja === k ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white"}`}>
            {l} {de[k].length}
          </Link>
        ))}
        <span className="ml-auto flex flex-wrap gap-2">
          {conDropi ? (
            <ConsultarHuella tiendaId={tienda!.id} texto={`🧬 Huella Dropi de los ${sinHuella.length} pendientes`} items={sinHuella.map((f) => ({ id: f.id, telefono: f.volty.telefono }))} />
          ) : (
            <Link href="/configuracion" className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-700">🧬 Conectar huella Dropi</Link>
          )}
          <VerificarMapa texto={`🗺️ Buscar en el mapa los ${sinMapa.length} pendientes`} items={sinMapa.map((f) => ({ id: f.id, direccion: f.direccion, ciudad: f.ciudad, departamento: f.departamento }))} />
        </span>
      </div>

      <form action="/direcciones" className="flex gap-2">
        <input type="hidden" name="bandeja" value={bandeja} />
        <input name="q" defaultValue={sp.q} placeholder="Buscar cliente, teléfono, pedido, municipio o dirección…" className="min-w-64 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm" />
        <button className="rounded-xl bg-gray-900 px-4 py-2 text-sm text-white">Buscar</button>
      </form>

      <div className="space-y-3">
        {lista.length === 0 && <div className="tarjeta p-8 text-center text-sm text-emerald-600">✓ No hay pedidos en esta bandeja.</div>}
        {lista.map((f) => <PanelDireccion key={f.id} f={f} pais={pais} tiendaId={tienda?.id ?? ""} conDropiPanel={conDropi} />)}
      </div>

      <p className="text-xs text-gray-400">
        Regiones según la guía de logística de Guatemala: {Object.values(REGIONES).map((r) => `${r.nombre}: ${r.descripcion}`).join(" · ")} El mapa usa OpenStreetMap (gratis); con una clave de Google Maps usaría Google.
      </p>
    </div>
  );
}

function PanelDireccion({ f, pais, tiendaId, conDropiPanel }: { f: FilaDireccion; pais: string; tiendaId: string; conDropiPanel: boolean }) {
  const e = f.evaluacion;
  const luz = LUZ[e.semaforo];
  const h = e.huella;
  const tel = numeroWhatsapp(f.volty.telefono, pais);
  const campo = "w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm";
  const g = f.ficha.geo;
  return (
    <details className={`tarjeta group overflow-hidden ${e.semaforo === "rojo" && f.ficha.estado === "pendiente" ? "border-red-300" : ""}`}>
      <summary className="grid cursor-pointer list-none gap-2 p-4 md:grid-cols-[auto_1.2fr_1.6fr_auto_auto] md:items-center">
        <span className="flex flex-col gap-1">
          <span className={`flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${luz.caja}`}>
            <span className={`h-2 w-2 rounded-full ${luz.punto}`} />
            {f.ficha.estado === "pendiente" ? luz.nombre : DECISION[f.ficha.estado]}
          </span>
          <span className={`w-fit rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${NIVEL_RIESGO[f.riesgo.nivel].color}`} title="Puntaje de riesgo de devolución">
            Riesgo {f.riesgo.puntaje}/100
          </span>
        </span>
        <div>
          <div className="font-medium">{f.volty.cliente || "Sin nombre"}</div>
          <div className="text-xs text-gray-500">{f.ciudad}{f.departamento ? `, ${f.departamento}` : ""}{e.region ? ` · ${REGIONES[e.region].nombre}` : ""}</div>
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm">{f.direccion || <span className="text-red-600">Sin dirección (no está en Shopify)</span>}</div>
          <div className="text-xs text-gray-500">
            VoltyChat #{f.volty.numero}{f.volty.referencia ? ` · ${f.volty.referencia}` : ""} · {dinero(f.volty.total)} · {f.volty.transportadora || "sin transportadora"}
            {h.nivel === "mala" && <span className="font-semibold text-red-600"> · huella mala</span>}
          </div>
        </div>
        <span className="text-xs text-gray-500">
          {f.ficha.huellaDropi?.encontrada && <span className={`mr-2 rounded-full px-2 py-0.5 ${(f.ficha.huellaDropi.devolucion ?? 0) >= 50 ? "bg-red-100 text-red-700" : (f.ficha.huellaDropi.devolucion ?? 0) >= 25 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>Dropi: {f.ficha.huellaDropi.riesgo} · {f.ficha.huellaDropi.devolucion}% dev.</span>}
          hace {textoHoras(f.horas)}
        </span>
        <span className="text-xs text-blue-600 group-open:hidden">Revisar ▾</span>
      </summary>

      <div className="grid gap-5 border-t border-gray-100 bg-gray-50/40 p-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-3 text-sm">
          <div className={`rounded-xl p-3 ${NIVEL_RIESGO[f.riesgo.nivel].color.replace(/text-\S+/, "")}`}>
            <div className="flex items-center justify-between">
              <span className="etiqueta">Puntaje de riesgo de devolución</span>
              <span className="text-2xl font-bold">{f.riesgo.puntaje}<span className="text-sm font-normal text-gray-500">/100</span></span>
            </div>
            <div className="text-sm font-semibold">{NIVEL_RIESGO[f.riesgo.nivel].nombre}: {f.riesgo.accion}</div>
            <ul className="mt-1 space-y-0.5 text-xs text-gray-700">
              {f.riesgo.factores.map((x, i) => <li key={i}>+{x.puntos} · {x.texto}</li>)}
              {!f.riesgo.factores.length && <li>Sin señales de riesgo.</li>}
            </ul>
          </div>

          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Lo que revisó el CRM</div>
            <ul className="space-y-1">
              {e.revisiones.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LUZ[r.nivel].punto}`} />
                  <span>{r.texto}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Dirección {f.corregida ? "(corregida en el CRM)" : "(como la escribió en Shopify)"}</div>
            <div>{f.direccion || "—"}</div>
            <div className="text-gray-500">{f.ciudad}{f.departamento ? `, ${f.departamento}` : ""}</div>
            {f.shopify?.nota && <div className="mt-1 text-xs text-gray-500">Nota del pedido: {f.shopify.nota}</div>}
            {e.region && <div className={`mt-2 rounded-lg px-2 py-1 text-xs ${REGIONES[e.region].color}`}>{REGIONES[e.region].nombre}: {REGIONES[e.region].descripcion}</div>}
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={linkGoogleMaps(f.direccion, f.ciudad, f.departamento)} target="_blank" rel="noreferrer" className="rounded-xl border border-gray-200 px-3 py-2 hover:bg-gray-50">📍 Ver en Google Maps</a>
              <VerificarMapa texto={g ? "🔁 Buscar de nuevo en el mapa" : "🗺️ Buscar en el mapa"} items={[{ id: f.id, direccion: f.direccion, ciudad: f.ciudad, departamento: f.departamento }]} />
            </div>
            {g && (
              <div className="mt-2 text-xs text-gray-500">
                {g.error ? `Mapa: ${g.error}` : g.direccionGoogle ? <>Mapa ({g.fuente === "google" ? "Google" : "OpenStreetMap"}): {g.direccionGoogle}{g.lat ? <> · <a className="text-blue-600 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${g.lat},${g.lng}`}>ver punto</a></> : null}</> : "El mapa no encontró la dirección."}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-white p-3">
            <div className="mb-1 flex items-center justify-between">
              <span className="etiqueta">Huella en Dropi (todas las tiendas)</span>
              {conDropiPanel && <ConsultarHuella tiendaId={tiendaId} texto={f.ficha.huellaDropi ? "🔁 Volver a consultar" : "🧬 Consultar"} items={[{ id: f.id, telefono: f.volty.telefono }]} />}
            </div>
            {!conDropiPanel ? (
              <div className="text-gray-500">Conecta la huella de Dropi en Tiendas y conexiones.</div>
            ) : !f.ficha.huellaDropi ? (
              <div className="text-gray-500">Aún no consultada.</div>
            ) : f.ficha.huellaDropi.error ? (
              <div className="text-red-500">{f.ficha.huellaDropi.error}</div>
            ) : !f.ficha.huellaDropi.encontrada ? (
              <div className="text-gray-500">Dropi no encontró huella para este teléfono.</div>
            ) : !f.ficha.huellaDropi.entrega && !f.ficha.huellaDropi.devolucion ? (
              <div className="text-gray-500">{f.ficha.huellaDropi.tipo} · {f.ficha.huellaDropi.riesgo}: sin pedidos terminados todavía (no hay datos suficientes).</div>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-center">
                <div><div className="text-sm font-semibold">{f.ficha.huellaDropi.tipo}</div><div className="text-[11px] text-gray-500">comprador</div></div>
                <div><div className={`text-sm font-semibold ${(f.ficha.huellaDropi.devolucion ?? 0) >= 50 ? "text-red-600" : ""}`}>{f.ficha.huellaDropi.riesgo}</div><div className="text-[11px] text-gray-500">riesgo</div></div>
                <div><div className="text-lg font-semibold text-emerald-600">{f.ficha.huellaDropi.entrega}%</div><div className="text-[11px] text-gray-500">entrega</div></div>
                <div><div className="text-lg font-semibold text-red-600">{f.ficha.huellaDropi.devolucion}%</div><div className="text-[11px] text-gray-500">devolución</div></div>
              </div>
            )}
            <p className="mt-1 text-[11px] text-gray-400">Dropi entrega porcentajes, no cantidades. Los porcentajes no suman 100: lo que falta son pedidos aún en camino.</p>
          </div>

          <div className="rounded-xl bg-white p-3">
            <div className="etiqueta mb-1">Huella en tus tiendas (cantidades)</div>
            {h.pedidos === 0 ? (
              <div className="text-gray-500">Cliente nuevo: sin pedidos anteriores.</div>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-center">
                <div><div className="text-lg font-semibold">{h.pedidos}</div><div className="text-[11px] text-gray-500">pedidos</div></div>
                <div><div className="text-lg font-semibold text-emerald-600">{h.entregados}</div><div className="text-[11px] text-gray-500">entregados</div></div>
                <div><div className="text-lg font-semibold text-red-600">{h.devueltos}</div><div className="text-[11px] text-gray-500">devueltos</div></div>
                <div><div className={`text-lg font-semibold ${h.nivel === "mala" ? "text-red-600" : ""}`}>{pct(h.tasaDevolucion)}</div><div className="text-[11px] text-gray-500">devolución</div></div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl bg-white p-3 text-sm">
            <div className="etiqueta mb-2">Decisión</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["validada", "✅ Dirección validada", "bg-emerald-600 text-white"],
                  ["pedir_datos", "⚠️ Pedir datos", "bg-amber-500 text-white"],
                  ["no_despachar", "❌ No despachar", "bg-red-600 text-white"],
                ] as const
              ).map(([k, l, c]) => (
                <form key={k} action={decidir}>
                  <input type="hidden" name="id" value={f.id} />
                  <input type="hidden" name="estado" value={k} />
                  <input type="hidden" name="tiendaId" value={tiendaId} />
                  <input type="hidden" name="numero" value={f.volty.numero} />
                  <input type="hidden" name="etiquetar" value="1" />
                  <button className={`rounded-xl px-3 py-2 ${c}`}>{l}</button>
                </form>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-400">Cada decisión deja también una etiqueta en el pedido de VoltyChat ("Dirección validada", "Revisar dirección" o "No despachar").</p>
            <a
              href={`https://wa.me/${tel}?text=${encodeURIComponent(mensajePedirDatos(f.volty.cliente, f.volty.productos, e.faltan))}`}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700 hover:bg-emerald-100"
            >
              💬 WhatsApp: pedir {e.faltan.length ? e.faltan.length + " datos que faltan" : "dirección completa"}
            </a>
          </div>

          <form action={corregirDireccion} className="grid gap-2 rounded-xl bg-white p-3 text-sm">
            <input type="hidden" name="id" value={f.id} />
            <div className="etiqueta">Corregir dirección (lo que mandó el cliente)</div>
            <textarea name="direccion" rows={2} defaultValue={f.direccion} className={campo} />
            <div className="grid grid-cols-2 gap-2">
              <input name="ciudad" defaultValue={f.ciudad} placeholder="Municipio" className={campo} />
              <input name="departamento" defaultValue={f.departamento} placeholder="Departamento" className={campo} />
            </div>
            <button className="rounded-lg bg-gray-900 px-4 py-2 text-white">Guardar y volver a revisar</button>
          </form>

          <BotonBloquear telefono={f.volty.telefono} nombre={f.volty.cliente} bloqueado={f.bloqueado} />
          <HistorialGestion id={f.id} gestion={f.gestion} pais={pais} />
        </div>
      </div>
    </details>
  );
}
