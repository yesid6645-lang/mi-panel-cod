import Link from "next/link";
import { leerTienda } from "@/lib/tiendas";
import { alertas, linkWhatsapp, diasEnEstado, REGLAS, type Alerta } from "@/lib/alertas";
import type { EstadoGestion, Gestion, GrupoEstado, Pedido } from "@/lib/types";
import { HistorialGestion } from "@/components/HistorialGestion";
import { PanelNovedad } from "@/components/PanelNovedad";
import { PanelConfirmacion } from "@/components/PanelConfirmacion";
import { pendientesConfirmar, ESTADOS_CONFIRMACION, MOTIVOS, type FilaConfirmar } from "@/lib/confirmaciones";
import { resumen } from "@/lib/metrics";
import { ventana } from "@/lib/periodo";
import { novedades, queFunciona, TIPOS_NOVEDAD, type FilaNovedad, type FilaRecupero } from "@/lib/novedades";
import { dinero } from "@/lib/formato";
import { BotonActualizar } from "@/components/BotonActualizar";
import { cambiarGestion } from "./acciones";
import { cruzar } from "@/lib/shopify";
import { conVolty, NOMBRE_ESTADO } from "@/lib/volty";
import { textoHoras, numeroWhatsapp } from "@/lib/paises";
import type { PedidoVolty } from "@/lib/types";
import type { PedidoShopify } from "@/lib/types";
import { hoySeEntrega, mensajeEntrega, type FilaEntrega } from "@/lib/entregas";
import { BotonAvisoEntrega } from "@/components/BotonAvisoEntrega";
import { HistorialGuia } from "@/components/HistorialGuia";

export const dynamic = "force-dynamic";

type Params = { tab?: string; bandeja?: string; q?: string; grupo?: string; transp?: string; fin?: string };

const GESTION: Record<EstadoGestion, [string, string]> = {
  nuevo: ["Nuevo", "bg-blue-500"],
  en_contacto: ["En contacto", "bg-cyan-500"],
  esperando: ["Esperando", "bg-amber-500"],
  resuelta: ["Gestión resuelta", "bg-emerald-500"],
};

const GRUPO: Record<GrupoEstado, [string, string]> = {
  pendiente: ["Por despachar", "text-gray-600"],
  transito: ["En tránsito", "text-blue-600"],
  oficina: ["En oficina", "text-amber-600"],
  entregado: ["Entregado", "text-emerald-600"],
  devolucion: ["Devolución", "text-red-500"],
  cancelado: ["Cancelado", "text-gray-400"],
};

const BANDEJAS = [
  ["porAtender", "Por atender"],
  ["esperando", "Esperando"],
  ["finalizada", "Finalizados"],
  ["todas", "Todos"],
] as const;

function coincide(p: Pedido, q: string) {
  const t = q.toLowerCase();
  return [p.guia, p.id, p.cliente, p.telefono, p.productoNombre, p.ciudad, p.estado].some((x) => x?.toLowerCase().includes(t));
}

const url = (sp: Params, cambios: Partial<Params>) => {
  const u = new URLSearchParams(Object.entries({ ...sp, ...cambios }).filter(([, v]) => v) as [string, string][]);
  return `/logistica?${u}`;
};

export default async function Logistica({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const tab = ["ordenes", "shopify", "confirmar", "alertas", "entregas", "funciona"].includes(sp.tab ?? "") ? sp.tab! : "novedades";
  // Alertas y órdenes: los últimos 90 días alcanzan (lo más viejo ya terminó)
  const { db, tienda } = await leerTienda(new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
  const hoy = new Date().toISOString().slice(0, 10);
  // VoltyChat: cada pedido de Dropi con su pedido en VoltyChat; si allá está en novedad, cuenta como novedad aquí
  const { pedidos, novedadesSinDropi: voltySinDropi } = conVolty(db.pedidos, db.pedidosVolty ?? []);
  // Las novedades tienen su propia pestaña; en Alertas quedan agencia, estancados y sin despachar
  const filasNovedad = novedades(pedidos, db.gestiones, tienda?.pais ?? "EC", Date.now(), tienda?.plazoNovedadHoras ?? 48);
  const todas = alertas(pedidos, db.gestiones).filter((a) => a.tipo !== "novedad" && !(a.tipo === null && a.gestion.novedad));
  const porConfirmar = pendientesConfirmar(db.pedidosVolty ?? [], db.pedidos, db.gestiones ?? {}, tienda?.pais ?? "EC");
  // CPA promedio de los últimos 30 días: lo que cuesta cada pedido que no se confirma
  const cpa = resumen(db.pedidos, db.pauta, ventana({ desde: hoy, hasta: hoy }, 30, 0)).cpa;
  // Pedidos de Shopify (últimos 30 días, no cancelados) que no aparecen en Dropi
  const hace30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const sinDropi = cruzar((db.pedidosShopify ?? []).filter((x) => !x.cancelado && x.creadoEn.slice(0, 10) >= hace30), db.pedidos)
    .filter((c) => !c.dropi)
    .map((c) => c.shopify)
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  const entregas = hoySeEntrega(pedidos, db.gestiones ?? {}, hoy);
  const transportadoras = [...new Set(db.pedidos.map((p) => p.transportadora).filter(Boolean))].sort();

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="etiqueta">E-commerce</div>
          <h1 className="text-2xl font-semibold">Gestión logística</h1>
          <p className="text-sm text-gray-500">Sigue tus pedidos y atiende las alertas.</p>
        </div>
        <BotonActualizar
          desde={new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)}
          hasta={hoy}
          tiendaId={tienda?.id} ultima={tienda?.ultimaActualizacion?.dropi && new Date(tienda.ultimaActualizacion.dropi).toLocaleString("es-CO", { timeZone: "America/Guayaquil" })}
        />
      </header>

      <nav className="flex gap-6 overflow-x-auto whitespace-nowrap border-b border-gray-200 text-sm">
        {[
          ["novedades", `Novedades (${filasNovedad.filter((f) => f.abierta).length}${filasNovedad.some((f) => f.nueva) ? ` · ${filasNovedad.filter((f) => f.nueva).length} nuevas` : ""})`],
          ["confirmar", `Por confirmar (${porConfirmar.filter((x) => x.etapa === "confirmar").length})`],
          ["entregas", `🚚 Hoy se entrega (${entregas.filter((e) => e.tipo === "reparto").length})`],
          ["alertas", `Alertas (${todas.filter((a) => a.bandeja !== "finalizada").length})`],
          ["funciona", "📊 Qué funciona"],
          ["ordenes", "Todas las órdenes"],
          ...(tienda?.shopify?.dominio ? [["shopify", `Shopify sin Dropi (${sinDropi.length})`]] : []),
        ].map(([k, l]) => (
          <Link key={k} href={url({}, { tab: k })} className={`-mb-px border-b-2 pb-3 ${tab === k ? "border-blue-600 font-medium text-blue-600" : "border-transparent text-gray-600"}`}>
            {l}
          </Link>
        ))}
      </nav>

      {tab === "alertas" && <Alertas todas={todas} sp={sp} transportadoras={transportadoras} pais={tienda?.pais ?? "EC"} gestiones={db.gestiones ?? {}} />}
      {tab === "novedades" && (
        <CentroNovedades filas={filasNovedad} sinDropi={voltySinDropi} pais={tienda?.pais ?? "EC"} sp={sp} transportadoras={transportadoras} />
      )}
      {tab === "confirmar" && (
        <CentroConfirmaciones filas={porConfirmar} pais={tienda?.pais ?? "EC"} sp={sp} conVoltyChat={!!tienda?.voltyToken} cpa={cpa} />
      )}
      {tab === "entregas" && <HoySeEntrega filas={entregas} pais={tienda?.pais ?? "EC"} sp={sp} transportadoras={transportadoras} />}
      {tab === "funciona" && <QueFunciona filas={filasNovedad} sp={sp} transportadoras={transportadoras} />}
      {tab === "ordenes" && <Ordenes pedidos={pedidos} sp={sp} transportadoras={transportadoras} />}
      {tab === "shopify" && <SinDropi pedidos={sinDropi} pais={tienda?.pais ?? "EC"} />}
    </div>
  );
}

function Filtros({ sp, transportadoras, conGrupo }: { sp: Params; transportadoras: string[]; conGrupo?: boolean }) {
  const campo = "rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm";
  return (
    <form className="flex flex-wrap gap-3" action="/logistica">
      <input type="hidden" name="tab" value={sp.tab ?? "alertas"} />
      {sp.bandeja && <input type="hidden" name="bandeja" value={sp.bandeja} />}
      {!conGrupo && sp.grupo && <input type="hidden" name="grupo" value={sp.grupo} />}
      <input name="q" defaultValue={sp.q} placeholder="Buscar guía, cliente, teléfono, producto, ciudad o estado…" className={`${campo} min-w-64 flex-1`} />
      {conGrupo && (
        <select name="grupo" defaultValue={sp.grupo ?? ""} className={campo}>
          <option value="">Todos los estados</option>
          {Object.entries(GRUPO).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )}
      <select name="transp" defaultValue={sp.transp ?? ""} className={campo}>
        <option value="">Todas las transportadoras</option>
        {transportadoras.map((t) => <option key={t}>{t}</option>)}
      </select>
      {conGrupo && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="fin" value="1" defaultChecked={sp.fin !== "0"} /> Incluir finalizados
        </label>
      )}
      <button className="rounded-xl bg-gray-900 px-4 py-2 text-sm text-white">Filtrar</button>
    </form>
  );
}

function Alertas({ todas, sp, transportadoras, pais, gestiones }: { todas: Alerta[]; sp: Params; transportadoras: string[]; pais: string; gestiones: Record<string, Gestion> }) {
  const bandeja = BANDEJAS.some(([k]) => k === sp.bandeja) ? sp.bandeja! : "porAtender";
  // Con filtros, los conteos de arriba también se recalculan
  todas = todas.filter((a) => !sp.q || coincide(a.pedido, sp.q)).filter((a) => !sp.transp || a.pedido.transportadora === sp.transp);
  const filtradas = todas.filter((a) => bandeja === "todas" || a.bandeja === bandeja);
  const cuenta = (e: EstadoGestion) => todas.filter((a) => a.tipo && a.gestion.estado === e).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span>● Alertas activas <b>{todas.filter((a) => a.tipo).length}</b></span>
        {(Object.keys(GESTION) as EstadoGestion[]).map((e) => (
          <span key={e} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${GESTION[e][1]}`} />{GESTION[e][0]} <b>{cuenta(e)}</b></span>
        ))}
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-gray-500" />Cerrada por Dropi <b>{todas.filter((a) => !a.tipo).length}</b></span>
      </div>

      <div className="flex flex-wrap gap-2">
        {BANDEJAS.map(([k, l]) => {
          const n = k === "todas" ? todas.length : todas.filter((a) => a.bandeja === k).length;
          return (
            <Link key={k} href={url(sp, { tab: "alertas", bandeja: k })} className={`rounded-xl border px-4 py-2 text-sm ${bandeja === k ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white"}`}>
              {l} {n}
            </Link>
          );
        })}
      </div>

      <Filtros sp={{ ...sp, tab: "alertas", bandeja }} transportadoras={transportadoras} />

      <div className="tarjeta divide-y divide-gray-100">
        {filtradas.length === 0 && <div className="p-8 text-center text-sm text-gray-500">✓ Todo bajo control: no hay pedidos en esta bandeja.</div>}
        {filtradas.map((a) => (
          <div key={a.pedido.id} className="grid gap-3 p-4 md:grid-cols-[1.2fr_1fr_1.4fr_auto] md:items-center">
            <div>
              <div className="font-medium">{a.pedido.cliente || "Sin nombre"}</div>
              <div className="text-sm text-blue-600">{a.pedido.telefono}</div>
              <div className="text-xs text-gray-400">{a.pedido.ciudad}</div>
            </div>
            <div>
              <div className="font-medium">#{a.pedido.guia ?? a.pedido.id}</div>
              <div className="text-sm text-gray-500">{a.pedido.productoNombre} · {dinero(a.pedido.total)}</div>
              <div className="text-xs text-gray-400">{a.pedido.transportadora}</div>
            </div>
            <div>
              <div className="text-sm font-medium">{a.pedido.estado}</div>
              <div className={`text-xs ${a.dias >= 4 ? "text-red-500" : "text-amber-600"}`}>{a.dias} días en este estado</div>
              <div className="text-xs text-gray-500">{a.tipo ? REGLAS[a.tipo].titulo : "Cerrada por Dropi"}</div>
              {a.tipo === "novedad" && a.pedido.novedad && <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{a.pedido.novedad}</div>}
              {a.pedido.volty && (
                <div className="mt-1 text-xs text-violet-700">
                  VoltyChat #{a.pedido.volty.numero}{a.pedido.volty.referencia ? ` · ${a.pedido.volty.referencia}` : ""} · {NOMBRE_ESTADO[a.pedido.volty.estado] ?? a.pedido.volty.estado}
                </div>
              )}

            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a href={linkWhatsapp(a.pedido, a.tipo, pais)} target="_blank" rel="noreferrer" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-100">
                WhatsApp
              </a>
              <form action={cambiarGestion} className="flex gap-1">
                <input type="hidden" name="id" value={a.pedido.id} />
                <select name="estado" defaultValue={a.gestion.estado} className="rounded-xl border border-gray-200 px-2 py-2 text-sm">
                  {(Object.keys(GESTION) as EstadoGestion[]).map((e) => <option key={e} value={e}>{GESTION[e][0]}</option>)}
                </select>
                <button className="rounded-xl border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50">Cambiar</button>
              </form>
            </div>
            <div className="grid gap-3 md:col-span-4 lg:grid-cols-2">
              <HistorialGuia pedido={a.pedido} />
              <HistorialGestion id={a.pedido.id} gestion={gestiones[a.pedido.id]} pais={pais} />
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-400">
        Reglas: novedad sin solucionar (en Dropi o en VoltyChat) · {REGLAS.oficina.dias}+ días en agencia · {REGLAS.estancado.dias}+ días sin movimiento en tránsito · {REGLAS.sinDespachar.dias}+ días sin despachar.
      </p>
    </div>
  );
}

function Ordenes({ pedidos, sp, transportadoras }: { pedidos: Pedido[]; sp: Params; transportadoras: string[] }) {
  const terminados: GrupoEstado[] = ["entregado", "devolucion", "cancelado"];
  const lista = pedidos
    .filter((p) => sp.fin !== "0" || !terminados.includes(p.grupo))
    .filter((p) => !sp.grupo || p.grupo === sp.grupo)
    .filter((p) => !sp.transp || p.transportadora === sp.transp)
    .filter((p) => !sp.q || coincide(p, sp.q))
    .sort((a, b) => (b.ultimoMovimiento ?? b.creadoEn).localeCompare(a.ultimoMovimiento ?? a.creadoEn));
  const visibles = lista.slice(0, 100);

  return (
    <div className="space-y-5">
      <Filtros sp={{ ...sp, tab: "ordenes" }} transportadoras={transportadoras} conGrupo />
      <p className="text-sm text-gray-500">Mostrando <b>{visibles.length}</b> de {lista.length} órdenes guardadas.</p>
      <div className="tarjeta overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs font-semibold uppercase text-gray-500">
              {["Cliente", "Guía y producto", "Estado de la orden", "Transportadora", "Total"].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {visibles.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3"><div className="font-medium">{p.cliente}</div><div className="text-gray-500">{p.telefono}</div></td>
                <td className="px-4 py-3"><div className="font-medium">#{p.guia ?? p.id}</div><div className="text-gray-500">{p.productoNombre}{p.unidades > 1 ? ` x${p.unidades}` : ""}</div></td>
                <td className="px-4 py-3">
                  <div className="font-medium">{p.estado}</div>
                  <div className={`text-xs ${GRUPO[p.grupo][1]}`}>{GRUPO[p.grupo][0]}</div>
                  {p.ultimoMovimiento && <div className="text-xs text-gray-400">Último movimiento: {p.ultimoMovimiento.slice(0, 16).replace("T", " ")} · {diasEnEstado(p)} días</div>}
                </td>
                <td className="px-4 py-3">{p.transportadora}<div className="text-xs text-gray-400">{p.ciudad}</div></td>
                <td className="px-4 py-3 tabular-nums">{dinero(p.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SinDropi({ pedidos, pais }: { pedidos: PedidoShopify[]; pais: string }) {
  const wa = (p: PedidoShopify) => {
    const numero = numeroWhatsapp(p.telefono, pais);
    const texto = `Hola ${p.cliente.split(" ")[0] || ""} 👋 Recibimos tu pedido ${p.numero} (${p.productos}). ¿Nos confirmas tu dirección para despacharlo hoy?`;
    return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Pedidos de Shopify de los últimos 30 días, no cancelados, que no encontramos en Dropi (ni por número de pedido ni por teléfono). Son ventas que se pueden estar perdiendo: confírmalos o súbelos a Dropi.
      </p>
      <div className="tarjeta divide-y divide-gray-100">
        {pedidos.length === 0 && <div className="p-8 text-center text-sm text-emerald-600">✓ Todos los pedidos de Shopify llegaron a Dropi.</div>}
        {pedidos.map((p) => (
          <div key={p.id} className="grid gap-2 p-4 md:grid-cols-[1fr_1.5fr_auto] md:items-center">
            <div>
              <div className="font-medium">{p.cliente || "Sin nombre"}</div>
              <div className="text-sm text-blue-600">{p.telefono}</div>
              <div className="text-xs text-gray-400">{p.ciudad}</div>
            </div>
            <div>
              <div className="font-medium">{p.numero} · {dinero(p.total)}</div>
              <div className="text-sm text-gray-500">{p.productos}</div>
              <div className="text-xs text-gray-400">{p.creadoEn.slice(0, 16).replace("T", " ")}</div>
            </div>
            <a href={wa(p)} target="_blank" rel="noreferrer" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-sm text-emerald-700 hover:bg-emerald-100">WhatsApp</a>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Hoy se entrega ---------------------------------------------------------

function HoySeEntrega({ filas, pais, sp, transportadoras }: { filas: FilaEntrega[]; pais: string; sp: Params; transportadoras: string[] }) {
  const base = filas.filter((f) => !sp.transp || f.pedido.transportadora === sp.transp).filter((f) => !sp.q || coincide(f.pedido, sp.q));
  const bandeja = sp.bandeja === "oficina" ? "oficina" : "reparto";
  const de = { reparto: base.filter((f) => f.tipo === "reparto"), oficina: base.filter((f) => f.tipo === "oficina") };
  const lista = de[bandeja];
  const sinAvisar = lista.filter((f) => !f.avisado);
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["En reparto hoy", String(de.reparto.length), ""],
          ["Plata que sale a cobrar", dinero(de.reparto.reduce((a, f) => a + f.pedido.total, 0)), "text-emerald-600"],
          ["Sin avisar", String(base.filter((f) => !f.avisado).length), base.some((f) => !f.avisado) ? "text-amber-600" : "text-emerald-600"],
          ["En oficina (por retirar)", `${de.oficina.length} · ${dinero(de.oficina.reduce((a, f) => a + f.pedido.total, 0))}`, de.oficina.length ? "text-amber-600" : ""],
        ].map(([t, v, c]) => (
          <div key={t} className="tarjeta p-4">
            <div className="text-xs text-gray-500">{t}</div>
            <div className={`text-xl font-semibold ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-gray-500">
        Avísale a cada cliente que su pedido llega hoy y que tenga lista la plata: es la forma más barata de bajar devoluciones por “no estaba” o “no tenía el dinero”.
        Al tocar el botón se abre WhatsApp con el mensaje y queda anotado en el historial del pedido.
      </p>
      <div className="flex flex-wrap gap-2">
        {(["reparto", "oficina"] as const).map((k) => (
          <Link key={k} href={url(sp, { tab: "entregas", bandeja: k })} className={`rounded-xl border px-4 py-2 text-sm ${bandeja === k ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white"}`}>
            {k === "reparto" ? "🚚 Sale hoy con el mensajero" : "🏢 En oficina"} {de[k].length}
          </Link>
        ))}
      </div>
      <Filtros sp={{ ...sp, tab: "entregas", bandeja }} transportadoras={transportadoras} />
      {sinAvisar.length > 0 && <div className="text-sm text-amber-700">Faltan {sinAvisar.length} por avisar en esta lista.</div>}
      <div className="tarjeta divide-y divide-gray-100">
        {lista.length === 0 && <div className="p-8 text-center text-sm text-gray-500">No hay pedidos en esta lista. Toca “Actualizar” para traer lo último de Dropi.</div>}
        {lista.map((f) => {
          const p = f.pedido;
          const link = `https://wa.me/${numeroWhatsapp(p.telefono, pais)}?text=${encodeURIComponent(mensajeEntrega(f, dinero(p.total)))}`;
          return (
            <div key={p.id} className={`grid gap-3 p-4 md:grid-cols-[1.2fr_1fr_1.2fr_auto] md:items-center ${f.avisado ? "opacity-70" : ""}`}>
              <div>
                <div className="font-medium">{p.cliente || "Sin nombre"}</div>
                <div className="text-sm text-blue-600">{p.telefono}</div>
                <div className="text-xs text-gray-400">{p.ciudad}{p.provincia ? `, ${p.provincia}` : ""}</div>
              </div>
              <div>
                <div className="font-medium">{dinero(p.total)}</div>
                <div className="text-sm text-gray-500">{p.productoNombre}{p.unidades > 1 ? ` x${p.unidades}` : ""}</div>
                <div className="text-xs text-gray-400">Guía {p.guia ?? "—"} · {p.transportadora}</div>
              </div>
              <div>
                <div className="text-sm">{p.estado}</div>
                <div className="text-xs text-gray-500">Hace {diasEnEstado(p)} días en este estado</div>
              </div>
              <BotonAvisoEntrega id={p.id} link={link} avisado={f.avisado} tipo={f.tipo} />
              <div className="md:col-span-4"><HistorialGuia pedido={p} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Qué funciona para recuperar novedades --------------------------------

function TablaRecupero({ titulo, filas }: { titulo: string; filas: FilaRecupero[] }) {
  const mejor = Math.max(...filas.filter((f) => f.total >= 3).map((f) => f.tasa ?? 0), 0);
  return (
    <section className="tarjeta overflow-hidden">
      <h2 className="border-b border-gray-100 px-4 py-3 font-semibold">{titulo}</h2>
      {filas.length === 0 ? (
        <div className="p-4 text-sm text-gray-500">Aún no hay datos.</div>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr><th className="px-4 py-2"></th><th className="px-2 py-2 text-right">Terminadas</th><th className="px-2 py-2 text-right">Entregadas</th><th className="px-2 py-2 text-right">Devueltas</th><th className="px-2 py-2 text-right">% recuperado</th><th className="px-4 py-2 text-right">Plata salvada</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filas.map((f) => (
              <tr key={f.clave}>
                <td className="px-4 py-2">{f.nombre}{f.total >= 3 && f.tasa === mejor && mejor > 0 ? " 🏆" : ""}</td>
                <td className="px-2 py-2 text-right">{f.total}</td>
                <td className="px-2 py-2 text-right text-emerald-600">{f.entregadas}</td>
                <td className="px-2 py-2 text-right text-red-500">{f.devueltas}</td>
                <td className={`px-2 py-2 text-right font-semibold ${f.tasa == null ? "" : f.tasa >= 60 ? "text-emerald-600" : f.tasa >= 40 ? "text-amber-600" : "text-red-600"}`}>{f.tasa == null ? "—" : `${f.tasa.toFixed(0)}%`}</td>
                <td className="px-4 py-2 text-right">{dinero(f.plataRecuperada)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function QueFunciona({ filas, sp, transportadoras }: { filas: FilaNovedad[]; sp: Params; transportadoras: string[] }) {
  const base = filas.filter((f) => !sp.transp || f.pedido.transportadora === sp.transp).filter((f) => !sp.q || coincide(f.pedido, sp.q));
  const q = queFunciona(base);
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-500">
        De las novedades que ya terminaron (se entregaron o se devolvieron), cuántas se lograron salvar según el tipo, la solución, quién la llevó y qué tan rápido se atendió.
        Así sabes qué hacer primero. 🏆 marca lo que mejor funciona (con 3 o más casos).
      </p>
      <Filtros sp={{ ...sp, tab: "funciona" }} transportadoras={transportadoras} />
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Novedades terminadas", String(q.terminadas), ""],
          ["Recuperadas (entregadas)", String(q.general?.entregadas ?? 0), "text-emerald-600"],
          ["% de recuperación", q.general?.tasa == null ? "—" : `${q.general.tasa.toFixed(0)}%`, ""],
          ["Plata salvada", dinero(q.general?.plataRecuperada ?? 0), "text-emerald-600"],
        ].map(([t, v, c]) => (
          <div key={t} className="tarjeta p-4">
            <div className="text-xs text-gray-500">{t}</div>
            <div className={`text-xl font-semibold ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      {q.terminadas === 0 && (
        <div className="tarjeta p-6 text-sm text-gray-500">Todavía no hay novedades terminadas desde que el CRM empezó a registrarlas. Ve llenando la ficha (tipo, solución, responsable) y aquí se verá qué funciona.</div>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <TablaRecupero titulo="¿Gestionarla sirve?" filas={q.gestionadas} />
        <TablaRecupero titulo="Qué tan rápido se atendió" filas={q.rapidez} />
        <TablaRecupero titulo="Por solución aplicada" filas={q.solucion} />
        <TablaRecupero titulo="Por tipo de novedad" filas={q.tipo} />
        <TablaRecupero titulo="Por responsable" filas={q.responsable} />
        <TablaRecupero titulo="Por transportadora" filas={q.transportadora} />
      </div>
    </div>
  );
}

// ---- Centro de novedades ---------------------------------------------------

const BANDEJAS_NOVEDAD = [
  ["abiertas", "Abiertas"],
  ["nuevas", "Nuevas sin atender"],
  ["porVencer", "⏳ Plazo por vencer"],
  ["plazoVencido", "⛔ Plazo vencido"],
  ["vencidas", "Próxima acción vencida"],
  ["cerradas", "Cerradas"],
] as const;

function CentroNovedades({ filas, sinDropi, pais, sp, transportadoras }: { filas: FilaNovedad[]; sinDropi: PedidoVolty[]; pais: string; sp: Params; transportadoras: string[] }) {
  const bandeja = BANDEJAS_NOVEDAD.some(([k]) => k === sp.bandeja) ? sp.bandeja! : "abiertas";
  // Los filtros (transportadora, búsqueda) cambian también las cifras de arriba; el tipo se aplica a la lista
  const filtradas = filas.filter((f) => !sp.transp || f.pedido.transportadora === sp.transp).filter((f) => !sp.q || coincide(f.pedido, sp.q));
  const abiertas = filtradas.filter((f) => f.abierta);
  const cerradas = filtradas.filter((f) => !f.abierta || f.ficha.estado === "solucionada" || f.ficha.estado === "devolucion");
  const de: Record<string, FilaNovedad[]> = {
    abiertas,
    nuevas: abiertas.filter((f) => f.nueva),
    porVencer: abiertas.filter((f) => f.porVencer).sort((a, b) => (a.horasRestantes ?? 0) - (b.horasRestantes ?? 0)),
    plazoVencido: abiertas.filter((f) => f.plazoVencido),
    vencidas: abiertas.filter((f) => f.vencida),
    cerradas,
  };
  const lista = de[bandeja].filter((f) => !sp.grupo || f.ficha.tipo === sp.grupo);

  // Tiempo hasta la primera acción (de las que ya tienen alguna)
  const primeras = filtradas
    .map((f) => {
      const h = f.gestion?.historial?.[0]?.fecha;
      return h ? (Date.parse(h) - Date.parse(f.ficha.detectada)) / 3600e3 : null;
    })
    .filter((x): x is number => x !== null && x >= 0);
  const promedioPrimera = primeras.length ? primeras.reduce((a, b) => a + b, 0) / primeras.length : null;
  const porTipo = (Object.keys(TIPOS_NOVEDAD) as (keyof typeof TIPOS_NOVEDAD)[])
    .map((t) => [t, abiertas.filter((f) => f.ficha.tipo === t).length] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const responsables = (process.env.CORREOS_PERMITIDOS ?? "").split(",").map((c) => c.trim()).filter(Boolean);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
        {[
          ["Abiertas", String(abiertas.length), ""],
          ["Nuevas sin atender", String(de.nuevas.length), de.nuevas.length ? "text-red-600" : "text-emerald-600"],
          ["⏳ Plazo por vencer (<12 h)", `${de.porVencer.length} · ⛔ ${de.plazoVencido.length} vencidas`, de.porVencer.length || de.plazoVencido.length ? "text-red-600" : "text-emerald-600"],
          ["Próxima acción vencida", String(de.vencidas.length), de.vencidas.length ? "text-amber-600" : ""],
          ["En manos del cliente / transportadora", `${abiertas.filter((f) => f.ficha.estado === "esperando_cliente").length} / ${abiertas.filter((f) => f.ficha.estado === "esperando_transportadora").length}`, ""],
          ["Plata en novedad", dinero(abiertas.reduce((a, f) => a + f.pedido.total, 0)), ""],
          ["Primera atención (promedio)", textoHoras(promedioPrimera), ""],
        ].map(([t, v, c]) => (
          <div key={t} className="tarjeta p-4">
            <div className="text-xs text-gray-500">{t}</div>
            <div className={`text-xl font-semibold ${c}`}>{v}</div>
          </div>
        ))}
      </div>

      {porTipo.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="py-1 text-gray-500">Por tipo:</span>
          {porTipo.map(([t, n]) => (
            <Link key={t} href={url(sp, { tab: "novedades", grupo: sp.grupo === t ? undefined : t })} className={`rounded-full border px-3 py-1 ${sp.grupo === t ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 bg-white"}`}>
              {TIPOS_NOVEDAD[t].nombre} · <b>{n}</b>
            </Link>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {BANDEJAS_NOVEDAD.map(([k, l]) => (
          <Link key={k} href={url(sp, { tab: "novedades", bandeja: k })} className={`rounded-xl border px-4 py-2 text-sm ${bandeja === k ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white"}`}>
            {l} {de[k].length}
          </Link>
        ))}
      </div>

      <Filtros sp={{ ...sp, tab: "novedades", bandeja }} transportadoras={transportadoras} />

      <div className="space-y-3">
        {lista.length === 0 && <div className="tarjeta p-8 text-center text-sm text-emerald-600">✓ No hay novedades en esta bandeja.</div>}
        {lista.map((f) => <PanelNovedad key={f.pedido.id} f={f} pais={pais} responsables={responsables} />)}
      </div>

      {sinDropi.length > 0 && bandeja === "abiertas" && (
        <section className="tarjeta space-y-2 p-4">
          <h2 className="font-semibold">Novedades en VoltyChat que no encontramos en Dropi ({sinDropi.length})</h2>
          <p className="text-xs text-gray-500">El teléfono no coincide con ningún pedido de Dropi de esas fechas: revísalas en VoltyChat.</p>
          {sinDropi.map((v) => (
            <div key={v.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm">
              <span><b>VoltyChat #{v.numero}</b>{v.referencia ? ` · Shopify ${v.referencia}` : ""} · {v.cliente}</span>
              <span className="text-gray-600">{v.transportadora} · {v.ciudad} · {v.creadoEn.slice(0, 10)}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

// ---- Centro de pedidos sin confirmar --------------------------------------

const BANDEJAS_CONFIRMAR = [
  ["todos", "Por confirmar"],
  ["sin_contactar", "Sin contactar"],
  ["esperando", "Contactados sin respuesta"],
  ["vencidas", "Próxima acción vencida"],
  ["sinGuia", "Confirmados sin guía"],
] as const;

function CentroConfirmaciones({ filas, pais, sp, conVoltyChat, cpa }: { filas: FilaConfirmar[]; pais: string; sp: Params; conVoltyChat: boolean; cpa: number | null }) {
  const bandeja = BANDEJAS_CONFIRMAR.some(([k]) => k === sp.bandeja) ? sp.bandeja! : "todos";
  // Filtros (producto, búsqueda): cambian también las cifras de arriba
  const filtradas = filas
    .filter((f) => !sp.grupo || f.producto === sp.grupo)
    .filter((f) => !sp.q || [f.cliente, f.telefono, f.numero, f.productos, f.ciudad].some((x) => x?.toLowerCase().includes(sp.q!.toLowerCase())));
  const pendientes = filtradas.filter((f) => f.etapa === "confirmar");
  const de: Record<string, FilaConfirmar[]> = {
    todos: pendientes,
    sin_contactar: pendientes.filter((f) => f.ficha.estado === "sin_contactar"),
    esperando: pendientes.filter((f) => f.ficha.estado === "contactado" || f.ficha.estado === "esperando_respuesta"),
    vencidas: pendientes.filter((f) => f.vencida),
    sinGuia: filtradas.filter((f) => f.etapa === "sinGuia"),
  };
  const lista = de[bandeja];
  const plata = pendientes.reduce((a, f) => a + f.total, 0);
  const conHoras = pendientes.filter((f) => f.horas !== null);
  const esperaPromedio = conHoras.length ? conHoras.reduce((a, f) => a + (f.horas ?? 0), 0) / conHoras.length : null;
  const intentosPromedio = pendientes.length ? pendientes.reduce((a, f) => a + f.intentos, 0) / pendientes.length : null;
  const productos = [...new Set(filas.filter((f) => f.etapa === "confirmar").map((f) => f.producto))]
    .map((p) => [p, filas.filter((f) => f.etapa === "confirmar" && f.producto === p).length] as const)
    .sort((a, b) => b[1] - a[1]);
  const motivos = (Object.keys(MOTIVOS) as (keyof typeof MOTIVOS)[])
    .map((m) => [m, pendientes.filter((f) => f.ficha.motivo === m).length] as const)
    .filter(([, n]) => n > 0);
  const responsables = (process.env.CORREOS_PERMITIDOS ?? "").split(",").map((c) => c.trim()).filter(Boolean);

  return (
    <div className="space-y-5">
      {!conVoltyChat && (
        <p className="tarjeta p-4 text-sm text-amber-700">Conecta VoltyChat en Tiendas y conexiones para ver todos los pedidos por confirmar con la hora exacta en que entraron. Ahora se muestran los de Dropi.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Por confirmar", String(pendientes.length), ""],
          ["Plata detenida", dinero(plata), ""],
          ["CPA en riesgo", cpa ? dinero(cpa * pendientes.length) : "—", cpa ? "text-red-600" : "", cpa ? `${pendientes.length} × CPA ${dinero(cpa)}` : "conecta Meta para calcularlo"],
          ["Sin contactar", String(de.sin_contactar.length), de.sin_contactar.length ? "text-red-600" : "text-emerald-600"],
          ["Más de 24 horas", String(pendientes.filter((f) => (f.horas ?? 0) >= 24).length), ""],
          ["Espera promedio", textoHoras(esperaPromedio), "", `${intentosPromedio === null ? "—" : intentosPromedio.toFixed(1)} intentos por pedido`],
        ].map(([t, v, c, nota]) => (
          <div key={t} className="tarjeta p-4">
            <div className="text-xs text-gray-500">{t}</div>
            <div className={`text-xl font-semibold ${c}`}>{v}</div>
            {nota && <div className="text-[11px] text-gray-400">{nota}</div>}
          </div>
        ))}
      </div>

      {productos.length > 1 && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="py-1 text-gray-500">Por producto:</span>
          {productos.map(([p, n]) => (
            <Link key={p} href={url(sp, { tab: "confirmar", grupo: sp.grupo === p ? undefined : p })} className={`rounded-full border px-3 py-1 ${sp.grupo === p ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 bg-white"}`}>
              {p} · <b>{n}</b>
            </Link>
          ))}
        </div>
      )}
      {motivos.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="py-1 text-gray-500">Por qué no confirman:</span>
          {motivos.map(([m, n]) => <span key={m} className="rounded-full border border-gray-200 bg-white px-3 py-1">{MOTIVOS[m]} · <b>{n}</b></span>)}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {BANDEJAS_CONFIRMAR.map(([k, l]) => (
          <Link key={k} href={url(sp, { tab: "confirmar", bandeja: k })} className={`rounded-xl border px-4 py-2 text-sm ${bandeja === k ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white"}`}>
            {l} {de[k].length}
          </Link>
        ))}
      </div>

      <form action="/logistica" className="flex flex-wrap gap-2">
        <input type="hidden" name="tab" value="confirmar" />
        <input type="hidden" name="bandeja" value={bandeja} />
        <input name="q" defaultValue={sp.q} placeholder="Buscar cliente, teléfono, pedido, producto o ciudad…" className="min-w-64 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm" />
        <select name="grupo" defaultValue={sp.grupo ?? ""} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
          <option value="">Todos los productos</option>
          {productos.map(([p]) => <option key={p} value={p}>{p}</option>)}
        </select>
        <button className="rounded-xl bg-gray-900 px-4 py-2 text-sm text-white">Filtrar</button>
      </form>

      <div className="space-y-3">
        {lista.length === 0 && <div className="tarjeta p-8 text-center text-sm text-emerald-600">✓ No hay pedidos en esta bandeja.</div>}
        {lista.map((f) => <PanelConfirmacion key={f.id} f={f} pais={pais} responsables={responsables} />)}
      </div>
      <p className="text-xs text-gray-400">
        Colores de espera: verde menos de 4 h · amarillo 4 a 24 h · rojo más de 24 h. Estados: {Object.values(ESTADOS_CONFIRMACION).map((e) => e.nombre).join(" · ")}.
      </p>
    </div>
  );
}
