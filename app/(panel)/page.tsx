import Link from "next/link";
import { leerTienda } from "@/lib/tiendas";
import { resumen, serieDiaria, decision } from "@/lib/metrics";
import { periodoDesdeParams, mismoTramoMesAnterior, ventana } from "@/lib/periodo";
import { estadoActual } from "@/lib/analisis";
import { alertas } from "@/lib/alertas";
import { cruzar, resumenShopify } from "@/lib/shopify";
import { conVolty, embudo } from "@/lib/volty";
import type { ResumenVolty } from "@/lib/types";
import { ventasDelPeriodo } from "@/lib/metrics";
import { dinero, pct, veces, simboloMoneda } from "@/lib/formato";
import { Kpi } from "@/components/Kpi";
import { explicar } from "@/lib/explicaciones";
import { SelectorMes } from "@/components/SelectorMes";
import { BotonActualizar } from "@/components/BotonActualizar";
import { FacturacionDiaria } from "@/components/Graficas";
import { novedades } from "@/lib/novedades";
import { hoySeEntrega } from "@/lib/entregas";
import { pendientesConfirmar } from "@/lib/confirmaciones";
import { pedidosPorValidar } from "@/lib/direcciones";
import { leerConfig } from "@/lib/db";
import { bloqueadosDe } from "@/lib/riesgo";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes, periodo } = periodoDesdeParams(await searchParams);
  const { db, tienda } = await leerTienda(mismoTramoMesAnterior(periodo).desde);
  const r = resumen(db.pedidos, db.pauta, periodo);
  const previo = resumen(db.pedidos, db.pauta, mismoTramoMesAnterior(periodo));
  const serie = serieDiaria(db.pedidos, db.pauta, periodo);
  const e = estadoActual(db.pedidos, periodo);
  const vc = conVolty(db.pedidos, db.pedidosVolty ?? []);
  const dia = tienda ? await resumenDelDia(db, tienda, vc.pedidos) : null;
  const pendientes = alertas(vc.pedidos, db.gestiones).filter((a) => a.bandeja !== "finalizada").length + vc.novedadesSinDropi.length;

  const productos = db.productos.map((p) => {
    const ped = db.pedidos.filter((x) => x.productoId === p.id);
    const pau = db.pauta.filter((x) => x.productoId === p.id);
    const rp = resumen(ped, pau, periodo);
    return { p, r: rp, d: decision(rp, resumen(ped, pau, ventana(periodo, 7, 0))) };
  });
  const atencion = productos.filter((x) => x.d.decision === "PAUSAR" || x.d.decision === "OPTIMIZAR");
  const crecer = productos.filter((x) => x.d.decision === "ESCALAR");
  const t = e.total || 1;
  const enPeriodo = (iso: string) => iso.slice(0, 10) >= periodo.desde && iso.slice(0, 10) <= periodo.hasta;
  const shop = tienda?.shopify?.dominio
    ? resumenShopify(cruzar((db.pedidosShopify ?? []).filter((x) => enPeriodo(x.creadoEn)), db.pedidos))
    : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-gray-500">{tienda ? `${tienda.nombre} · ${tienda.moneda}` : "Crea tu primera tienda para empezar"}</p>
        </div>
        <SelectorMes mes={mes} base="/" />
        <BotonActualizar
          tiendaId={tienda?.id}
          desde={periodo.desde}
          hasta={periodo.hasta}
          ultima={tienda?.ultimaActualizacion?.dropi && new Date(tienda.ultimaActualizacion.dropi).toLocaleString("es-CO", { timeZone: "America/Bogota" })}
        />
      </header>

      {!tienda && (
        <div className="tarjeta border-blue-200 bg-blue-50 p-6 text-sm">
          <a href="/configuracion?nueva=1" className="inline-block rounded-xl bg-blue-600 px-4 py-2 font-medium text-white">Crear mi primera tienda</a>
        </div>
      )}

      {dia && <ResumenDia d={dia} />}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi ayuda={explicar("facturacion", r)} titulo="Facturación" valor={dinero(r.ingresos)} actual={r.ingresos} anterior={previo.ingresos} nota="lo que suman los pedidos del mes" />
        <Kpi ayuda={explicar("facturacionEntregada", r)} titulo="Facturación entregada" valor={dinero(r.facturacionEntregada)} actual={r.facturacionEntregada} anterior={previo.facturacionEntregada} nota="ya cobrado al cliente" />
        <Kpi ayuda={explicar("esperada", r)} titulo="Ganancia esperada" valor={dinero(r.esperada)} actual={r.esperada} anterior={previo.esperada} nota="si todo lo despachado se entrega" />
        <Kpi ayuda={explicar("confirmada", r)} titulo="Ganancia confirmada" valor={dinero(r.confirmada)} actual={r.confirmada} anterior={previo.confirmada} nota="solo entregados, menos pauta y devoluciones" />
        <Kpi ayuda={explicar("bruta", r)} titulo="Ganancia bruta" valor={dinero(r.bruta)} actual={r.bruta} anterior={previo.bruta} nota="antes de pauta y devoluciones" />
        <Kpi ayuda={explicar("ventas", r)} titulo="Ventas en Dropi" valor={String(r.ventas)} actual={r.ventas} anterior={previo.ventas} />
        <Kpi ayuda={explicar("pctDevolucion", r)} titulo="Tasa de devolución" valor={pct(r.pctDevolucion)} actual={r.pctDevolucion ?? 0} anterior={previo.pctDevolucion ?? 0} menorEsMejor />
        <Kpi ayuda={explicar("publicidad", r)} titulo="Publicidad" valor={dinero(r.publicidad)} nota={r.publicidad ? `ROAS ${veces(r.roas)} · CPA ${dinero(r.cpa)}` : "conecta Meta para ver la pauta"} />
      </section>

      {tienda && !tienda.voltyToken && (
        <div className="tarjeta flex flex-wrap items-center justify-between gap-3 border-violet-200 bg-violet-50 p-5 text-sm">
          <span>
            <b>Embudo de pedidos:</b> conecta VoltyChat para ver todos los pedidos que entraron (por confirmar, cancelados, en ruta…) con su plata, junto a lo que ya está en Dropi.
          </span>
          <Link href="/configuracion" className="rounded-xl bg-violet-600 px-4 py-2 text-white">Conectar VoltyChat</Link>
        </div>
      )}
      {tienda?.voltyToken && !tienda.voltyResumen?.kpis && (
        <div className="tarjeta p-5 text-sm text-gray-600">Embudo de VoltyChat: dale a <b>↻ Actualizar</b> (arriba a la derecha) para traer las cifras.</div>
      )}
      {tienda?.voltyToken && tienda.voltyResumen?.kpis && <EmbudoVolty r={tienda.voltyResumen} enDropi={r.ventas} enDropiValor={r.ingresos} periodo={periodo} />}

      <section className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="tarjeta p-5">
          <div className="etiqueta">Tendencia</div>
          <h2 className="mb-3 font-semibold">Facturación y ganancia por día</h2>
          <FacturacionDiaria datos={serie} simbolo={simboloMoneda()} />
        </div>
        <div className="tarjeta space-y-4 p-5">
          <div>
            <div className="etiqueta">Pedidos del mes</div>
            <div className="text-3xl font-semibold">{e.total}</div>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-gray-100">
            <div className="bg-emerald-500" style={{ width: `${(e.entregados / t) * 100}%` }} />
            <div className="bg-blue-500" style={{ width: `${(e.transito / t) * 100}%` }} />
            <div className="bg-amber-500" style={{ width: `${(e.oficina / t) * 100}%` }} />
            <div className="bg-red-500" style={{ width: `${(e.devoluciones / t) * 100}%` }} />
          </div>
          <ul className="space-y-2 text-sm">
            {[
              ["bg-emerald-500", "Entregados", e.entregados],
              ["bg-blue-500", "En camino", e.transito],
              ["bg-amber-500", "En oficina", e.oficina],
              ["bg-red-500", "Devueltos", e.devoluciones],
            ].map(([c, n, v]) => (
              <li key={n as string} className="flex justify-between">
                <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${c}`} />{n}</span>
                <b>{v}</b>
              </li>
            ))}
          </ul>
          <div className="rounded-xl bg-gray-50 p-3 text-sm">
            Por cobrar: <b>{dinero(r.facturacionEnCamino)}</b>
            <div className="text-xs text-gray-500">facturación de pedidos que siguen en camino u oficina</div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Lista titulo="Productos que requieren atención" vacio="✓ Todo bajo control" items={atencion.map(({ p, r: rp, d }) => ({ href: `/productos/${p.id}?mes=${mes}`, nombre: p.nombre, texto: d.motivo, etiqueta: d.decision, color: "bg-red-50 text-red-600", extra: `${pct(rp.pctDevolucion)} dev.` }))} />
        <Lista titulo="Productos listos para crecer" vacio="Aún no hay productos para escalar" items={crecer.map(({ p, r: rp }) => ({ href: `/productos/${p.id}?mes=${mes}`, nombre: p.nombre, texto: `${rp.ventas} ventas y ${dinero(rp.esperada)} de ganancia esperada`, etiqueta: "RENTABLE", color: "bg-emerald-50 text-emerald-700", extra: `${pct(rp.pctDevolucion)} dev.` }))} />
        <div className="tarjeta space-y-3 p-5">
          <div className="etiqueta">Logística</div>
          <h2 className="font-semibold">Pedidos por atender</h2>
          <div className={`text-3xl font-semibold ${pendientes ? "text-amber-600" : "text-emerald-600"}`}>{pendientes}</div>
          <p className="text-sm text-gray-500">en agencia, con novedad, estancados o sin despachar</p>
          <Link href="/logistica" className="inline-block rounded-xl border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50">Ir a Gestión logística →</Link>
        </div>
      </section>


      {shop && (
        <section className="tarjeta grid gap-4 p-5 md:grid-cols-4">
          <div>
            <div className="etiqueta">Shopify</div>
            <h2 className="font-semibold">Pedidos de la tienda vs. Dropi</h2>
            <p className="text-xs text-gray-500">Qué pedidos hechos en Shopify llegaron a Dropi</p>
          </div>
          <div><div className="text-xs text-gray-500">Pedidos en Shopify</div><div className="text-2xl font-semibold">{shop.pedidos}</div><div className="text-xs text-gray-400">{shop.cancelados} cancelados · {dinero(shop.facturacion)}</div></div>
          <div><div className="text-xs text-gray-500">Llegaron a Dropi</div><div className="text-2xl font-semibold text-emerald-600">{shop.conDropi}</div><div className="text-xs text-gray-400">{pct(shop.tasaPaso)} de los no cancelados</div></div>
          <div>
            <div className="text-xs text-gray-500">No llegaron a Dropi</div>
            <div className={`text-2xl font-semibold ${shop.sinDropi.length ? "text-red-500" : "text-emerald-600"}`}>{shop.sinDropi.length}</div>
            {shop.sinDropi.length > 0 && <Link href="/logistica?tab=shopify" className="text-xs text-blue-600 hover:underline">Ver cuáles →</Link>}
          </div>
        </section>
      )}
    </div>
  );
}

function Lista({ titulo, vacio, items }: { titulo: string; vacio: string; items: { href: string; nombre: string; texto: string; etiqueta: string; color: string; extra: string }[] }) {
  return (
    <div className="tarjeta space-y-3 p-5">
      <h2 className="font-semibold">{titulo}</h2>
      {items.length === 0 && <p className="py-6 text-center text-sm text-gray-400">{vacio}</p>}
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="block rounded-xl border border-gray-100 p-3 hover:bg-gray-50">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{i.nombre}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${i.color}`}>{i.etiqueta}</span>
          </div>
          <p className="text-xs text-gray-500">{i.texto} · {i.extra}</p>
        </Link>
      ))}
    </div>
  );
}

/** Todo lo que entró por VoltyChat, cuadrado contra lo que está en Dropi, con su plata. */
function EmbudoVolty({ r, enDropi, enDropiValor, periodo }: { r: ResumenVolty; enDropi: number; enDropiValor: number; periodo: { desde: string; hasta: string } }) {
  if (r.desde !== periodo.desde)
    return <div className="tarjeta p-5 text-sm text-gray-500">Embudo de VoltyChat: dale a <b>↻ Actualizar</b> para traer las cifras de este mes.</div>;
  const e = embudo(r);
  const k = r.kpis ?? {};
  const total = e.recibidos.pedidos || 1;
  const etapas = [
    ["Por confirmar", e.porConfirmar, "bg-amber-400", "Esperando que el cliente confirme"],
    ["Confirmados sin guía", e.sinGuia, "bg-sky-400", "Confirmados, aún sin despachar"],
    ["En ruta", e.enRuta, "bg-blue-500", "Con guía, en tránsito o reparto"],
    ["En novedad", e.novedad, "bg-orange-500", "Con novedad abierta"],
    ["Entregados", e.entregados, "bg-emerald-500", "Ya cobrados"],
    ["Devueltos", e.devueltos, "bg-red-500", "Se devolvieron"],
    ["Cancelados", e.cancelados, "bg-gray-400", "Cancelados antes de salir"],
  ] as const;
  const tasa = (x?: number) => (x == null ? "—" : `${String(x).replace(".", ",")}%`);
  return (
    <section className="tarjeta space-y-5 p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="etiqueta">Embudo de pedidos · VoltyChat</div>
          <h2 className="text-lg font-semibold">
            {e.recibidos.pedidos} pedidos recibidos · <span className="text-gray-600">{dinero(e.recibidos.valor)}</span>
          </h2>
          <p className="text-xs text-gray-500">
            {r.desde} → {r.hasta} · cada pedido con su estado de hoy · {r.conversacionesNuevas} chats nuevos{r.sinLeer ? ` · ${r.sinLeer} sin leer` : ""}
          </p>
        </div>
        <div className="rounded-xl bg-blue-50 px-4 py-2 text-sm">
          <b>{enDropi}</b> en Dropi · {dinero(enDropiValor)}
          <div className="text-xs text-gray-500">los que ya llegaron a Dropi (sin cancelados)</div>
        </div>
      </div>

      <div className="flex h-4 overflow-hidden rounded-full bg-gray-100">
        {etapas.map(([n, x, c]) => <div key={n} className={c} style={{ width: `${(x.pedidos / total) * 100}%` }} title={`${n}: ${x.pedidos}`} />)}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {etapas.map(([n, x, c, d]) => (
          <div key={n} className="rounded-xl border border-gray-100 p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500"><span className={`h-2 w-2 rounded-full ${c}`} />{n}</div>
            <div className="text-xl font-semibold">{x.pedidos} <span className="text-xs font-normal text-gray-400">{Math.round((x.pedidos / total) * 100)}%</span></div>
            <div className="text-sm text-gray-700">{dinero(x.valor)}</div>
            <div className="text-[11px] text-gray-400">{d}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-px overflow-hidden rounded-xl bg-gray-100 sm:grid-cols-4 lg:grid-cols-8">
        {[
          ["Tasa de confirmación", tasa(k.tasa_confirmacion), `${k.confirmados ?? "—"} confirmados`],
          ["Tasa de cancelación", tasa(k.tasa_cancelacion), `${k.cancelados ?? "—"} cancelados`],
          ["Despachados", String(k.despachados ?? "—"), "con guía o más adelante"],
          ["Tasa de entrega", tasa(k.tasa_entrega), `${k.entregados ?? "—"} de ${k.terminados ?? "—"} terminados`],
          ["Tasa de devolución", tasa(k.tasa_devolucion), `${k.devueltos ?? "—"} devueltos`],
          ["Tasa de novedad", tasa(k.tasa_novedad), `${k.tuvieron_novedad ?? "—"} tuvieron novedad`],
          ["Ticket promedio", k.ticket_promedio != null ? dinero(k.ticket_promedio) : "—", `${k.unidades ?? "—"} unidades`],
          ["Pedidos por chat", r.conversacionesNuevas ? `${Math.round((e.recibidos.pedidos / r.conversacionesNuevas) * 100)}%` : "—", "pedidos ÷ chats nuevos"],
        ].map(([t, v, s]) => (
          <div key={t} className="bg-white p-3">
            <div className="text-[11px] uppercase tracking-wide text-gray-500">{t}</div>
            <div className="text-lg font-semibold tabular-nums">{v}</div>
            <div className="text-[11px] text-gray-400">{s}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---- Resumen del día: lo que hay que hacer hoy, en un vistazo -------------

type Db = Awaited<ReturnType<typeof leerTienda>>["db"];
type TiendaT = NonNullable<Awaited<ReturnType<typeof leerTienda>>["tienda"]>;

async function resumenDelDia(db: Db, tienda: TiendaT, pedidos: Db["pedidos"]) {
  const pais = tienda.pais;
  const nov = novedades(pedidos, db.gestiones ?? {}, pais, Date.now(), tienda.plazoNovedadHoras ?? 48).filter((f) => f.abierta);
  const entregas = hoySeEntrega(pedidos, db.gestiones ?? {});
  const conf = pendientesConfirmar(db.pedidosVolty ?? [], db.pedidos, db.gestiones ?? {}, pais).filter((f) => f.etapa === "confirmar");
  const bloqueados = bloqueadosDe((await leerConfig()).bloqueados, tienda.id);
  const dir = pedidosPorValidar({ volty: db.pedidosVolty ?? [], shopify: db.pedidosShopify ?? [], historial: db.pedidos, gestiones: db.gestiones ?? {}, pais, bloqueados }).filter((f) => f.ficha.estado === "pendiente");
  return {
    novNuevas: nov.filter((f) => f.nueva).length,
    novPorVencer: nov.filter((f) => f.porVencer).length,
    novVencidas: nov.filter((f) => f.plazoVencido || f.vencida).length,
    novPlata: nov.reduce((a, f) => a + f.pedido.total, 0),
    reparto: entregas.filter((f) => f.tipo === "reparto"),
    oficina: entregas.filter((f) => f.tipo === "oficina"),
    sinAvisar: entregas.filter((f) => !f.avisado).length,
    confViejos: conf.filter((f) => (f.horas ?? 0) >= 24),
    confTotal: conf.length,
    dirPendientes: dir.length,
    dirRojos: dir.filter((f) => f.evaluacion.semaforo === "rojo" || f.riesgo.nivel === "alto").length,
  };
}

function ResumenDia({ d }: { d: Awaited<ReturnType<typeof resumenDelDia>> }) {
  const plata = (xs: { pedido?: { total: number }; total?: number }[]) => xs.reduce((a, x) => a + (x.pedido?.total ?? x.total ?? 0), 0);
  const items: { icono: string; titulo: string; valor: string; detalle: string; href: string; urgente: boolean }[] = [
    { icono: "🔴", titulo: "Novedades nuevas", valor: String(d.novNuevas), detalle: `${d.novPorVencer} por vencer · ${d.novVencidas} vencidas · ${dinero(d.novPlata)} en juego`, href: "/logistica?tab=novedades&bandeja=nuevas", urgente: d.novNuevas > 0 || d.novPorVencer > 0 || d.novVencidas > 0 },
    { icono: "🚚", titulo: "Hoy se entrega", valor: String(d.reparto.length), detalle: `${dinero(plata(d.reparto))} a cobrar · ${d.sinAvisar} sin avisar`, href: "/logistica?tab=entregas", urgente: d.sinAvisar > 0 },
    { icono: "🏢", titulo: "En oficina", valor: String(d.oficina.length), detalle: `${dinero(plata(d.oficina))} esperando que el cliente retire`, href: "/logistica?tab=entregas&bandeja=oficina", urgente: d.oficina.length > 0 },
    { icono: "⏳", titulo: "Por confirmar +24 h", valor: String(d.confViejos.length), detalle: `${d.confTotal} por confirmar en total · ${dinero(plata(d.confViejos))}`, href: "/logistica?tab=confirmar", urgente: d.confViejos.length > 0 },
    { icono: "📍", titulo: "Direcciones por validar", valor: String(d.dirPendientes), detalle: `${d.dirRojos} en rojo o riesgo alto`, href: "/direcciones", urgente: d.dirRojos > 0 },
  ];
  return (
    <section className="tarjeta space-y-4 border-blue-100 p-5">
      <div>
        <div className="etiqueta">☀️ Resumen del día</div>
        <h2 className="font-semibold">Lo que hay que hacer hoy</h2>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {items.map((i) => (
          <Link key={i.titulo} href={i.href} className={`rounded-xl border p-3 hover:shadow-sm ${i.urgente ? "border-amber-200 bg-amber-50/60" : "border-gray-100 bg-white"}`}>
            <div className="text-xs text-gray-500">{i.icono} {i.titulo}</div>
            <div className={`text-2xl font-semibold ${i.urgente ? "text-amber-700" : "text-emerald-600"}`}>{i.valor}</div>
            <div className="text-xs text-gray-500">{i.detalle}</div>
          </Link>
        ))}
      </div>
    </section>
  );
}
