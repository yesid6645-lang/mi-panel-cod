import type { HuellaDropi, Pedido } from "./types";
import { COBERTURA_FORZA_GT } from "./cobertura/forza-gt";
import { ultimos8 } from "./shopify";

// Confirmación de direcciones antes de despachar: cobertura de Forza, que la
// dirección tenga lo que pide su región (guía de logística de Guatemala),
// huella del cliente y, con clave de Google Maps, que la dirección exista y
// caiga en el municipio que dijo el cliente.

export const normal = (t = "") =>
  t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

// ---- Regiones (Presentación Logística Guatemala) ----------------------------

export type Region = "alta" | "media" | "baja";

const REGION_DEPTO: Record<string, Region> = {
  guatemala: "alta", sacatepequez: "alta", escuintla: "alta", chimaltenango: "alta",
  quetzaltenango: "alta", suchitepequez: "alta", retalhuleu: "alta", "san marcos": "alta",
  huehuetenango: "media", "santa rosa": "media", chiquimula: "media", jutiapa: "media",
  izabal: "media", peten: "media", "el progreso": "media",
  "alta verapaz": "baja", "baja verapaz": "baja", jalapa: "baja", quiche: "baja",
  "el quiche": "baja", solola: "baja", totonicapan: "baja", zacapa: "baja",
};

export const REGIONES: Record<Region, { nombre: string; color: string; descripcion: string }> = {
  alta: { nombre: "Alta prioridad", color: "bg-red-50 text-red-700", descripcion: "Ciudades: hay direcciones formales, pero la zona y el municipio son obligatorios." },
  media: { nombre: "Prioridad media", color: "bg-amber-50 text-amber-700", descripcion: "Semiurbano: calles sin número; aldea o cantón y referencia de entrada." },
  baja: { nombre: "Prioridad baja", color: "bg-emerald-50 text-emerald-700", descripcion: "Rural: sin direcciones; todo depende de referencias visuales." },
};

export const regionDe = (departamento?: string): Region | null => REGION_DEPTO[normal(departamento)] ?? null;

/** Lo que la dirección debe tener según su región, con cómo detectarlo en el texto. */
// `obligatorio`: si falta, el semáforo queda en rojo (la guía dice que es indispensable)
const REQUISITOS: Record<Region, { clave: string; nombre: string; patron: RegExp; obligatorio?: boolean }[]> = {
  alta: [
    { clave: "nomenclatura", nombre: "Calle/avenida con número (ej. 15 Av 4-22)", patron: /\b\d+\s*(a|av|ave|avenida|calle|c|cl|ca)\b|\b(calle|avenida|av|diagonal|calzada|boulevard|blvd)\b.*\d|\d+\s*-\s*\d+/ },
    { clave: "zona", nombre: "Zona", patron: /\bzona\s*\d+|\bz\s*\d+\b/, obligatorio: true },
    { clave: "referencia", nombre: "Edificio o referencia", patron: /\b(edificio|edif|apto|apartamento|torre|casa|condominio|residencial|colonia|frente|cerca|a la par|esquina|porton|contiguo|atras|enfrente|referencia|color|local|oficina)\b/ },
  ],
  media: [
    { clave: "lugar", nombre: "Aldea, cantón, colonia o barrio", patron: /\b(aldea|canton|caserio|colonia|barrio|lotificacion|residencial|sector|finca|parcelamiento|zona)\b/ },
    { clave: "entrada", nombre: "Referencia de entrada", patron: /\b(frente|cerca|a la par|entrada|camino|calle|despues|antes|metros|cuadras|esquina|contiguo|enfrente|escuela|iglesia|parque|cancha|gasolinera|tienda|municipalidad)\b/ },
    { clave: "inmueble", nombre: "Detalle de la casa", patron: /\b(casa|color|nivel|niveles|porton|block|lamina|techo|reja|muro|verde|azul|blanca|rosada|amarilla|celeste|roja|gris)\b/ },
  ],
  baja: [
    { clave: "punto", nombre: "Punto de referencia", obligatorio: true, patron: /\b(metros|cuadras|frente|cerca|a la par|municipalidad|iglesia|escuela|parque|cancha|gasolinera|cementerio|mercado|puesto de salud|centro de salud|tienda|abarroteria|farmacia)\b/ },
    { clave: "visual", nombre: "Descripción visual de la casa", patron: /\b(casa|color|block|lamina|techo|porton|nivel|niveles|verde|azul|blanca|rosada|amarilla|celeste|roja|gris|madera|adobe)\b/ },
    { clave: "crucial", nombre: "Detalle crucial (tienda, árbol, nombre del lugar)", patron: /\b(tienda|arbol|ceiba|rotulo|letrero|nombre|abarroteria|molino|taller|antena|poste|puente)\b/ },
  ],
};

// ---- Cobertura Forza --------------------------------------------------------

/** El municipio está en la matriz de Forza (comparando sin tildes ni mayúsculas). */
export function coberturaForza(ciudad?: string, departamento?: string) {
  const c = normal(ciudad).replace(/^ciudad de /, "");
  const d = normal(departamento);
  // Igual, o el municipio seguido de algo más ("guatemala zona 10"); no por contener la palabra
  // (si no, "Santa María Chiquimula" se confundiría con "Chiquimula")
  const enLista = COBERTURA_FORZA_GT.filter((x) => normal(x.municipio) === c || (c.startsWith(normal(x.municipio) + " ") && normal(x.municipio).length > 4));
  const exacto = enLista.find((x) => !d || normal(x.departamento) === d);
  return {
    cubre: !!exacto,
    dias: exacto?.dias,
    // El municipio existe en la matriz pero en otro departamento: posible error del cliente
    otroDepartamento: !exacto && enLista.length ? enLista[0].departamento : undefined,
  };
}

// ---- Huella propia (historial en tus tiendas) -------------------------------

export interface Huella {
  pedidos: number;
  entregados: number;
  devueltos: number;
  cancelados: number;
  enCurso: number;
  tasaDevolucion: number | null; // devueltos / terminados
  nivel: "nuevo" | "buena" | "regular" | "mala";
}

/** Cómo le ha ido a este teléfono en todas tus tiendas. */
export function huella(telefono: string, pedidos: Pedido[], excluirId?: string): Huella {
  const k = ultimos8(telefono);
  const suyos = k.length === 8 ? pedidos.filter((p) => p.id !== excluirId && ultimos8(p.telefono) === k) : [];
  const entregados = suyos.filter((p) => p.grupo === "entregado").length;
  const devueltos = suyos.filter((p) => p.grupo === "devolucion").length;
  const cancelados = suyos.filter((p) => p.grupo === "cancelado").length;
  const terminados = entregados + devueltos;
  const tasa = terminados ? devueltos / terminados : null;
  return {
    pedidos: suyos.length,
    entregados,
    devueltos,
    cancelados,
    enCurso: suyos.length - entregados - devueltos - cancelados,
    tasaDevolucion: tasa,
    nivel: !suyos.length ? "nuevo" : devueltos >= 2 || (tasa !== null && tasa >= 0.5) ? "mala" : devueltos === 1 ? "regular" : "buena",
  };
}

// ---- Google Maps ------------------------------------------------------------

export interface Geocodificacion {
  fecha: string;
  fuente?: "google" | "osm";
  encontrada: boolean;
  precision?: string; // ROOFTOP, RANGE_INTERPOLATED, GEOMETRIC_CENTER, APPROXIMATE
  direccionGoogle?: string;
  municipio?: string;
  departamento?: string;
  lat?: number;
  lng?: number;
  coincideDepartamento?: boolean;
  coincideMunicipio?: boolean;
  error?: string;
}

const parecido = (a?: string, b?: string) => !!a && !!b && (normal(a).includes(normal(b)) || normal(b).includes(normal(a)));

/** Link para abrir la dirección en Google Maps (gratis, se revisa a mano). */
export const linkGoogleMaps = (direccion: string, ciudad: string, departamento: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([direccion, ciudad, departamento, "Guatemala"].filter(Boolean).join(", "))}`;

/**
 * Busca la dirección y revisa que caiga en el municipio y departamento del
 * cliente. Con GOOGLE_MAPS_KEY usa Google; sin ella, OpenStreetMap (gratis,
 * sin clave, máximo 1 consulta por segundo).
 */
export async function geocodificar(direccion: string, ciudad: string, departamento: string): Promise<Geocodificacion> {
  return process.env.GOOGLE_MAPS_KEY?.trim() ? geocodificarGoogle(direccion, ciudad, departamento) : geocodificarOsm(direccion, ciudad, departamento);
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function nominatim(q: string): Promise<any | null> {
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, countrycodes: "gt", format: "jsonv2", addressdetails: "1", limit: "1", "accept-language": "es" })}`;
  // La política de OpenStreetMap pide identificar la app
  const res = await fetch(url, { headers: { "User-Agent": "CRM-Service/1.0 (panel interno de pedidos)" } });
  if (!res.ok) throw new Error(`OpenStreetMap respondió ${res.status}`);
  const lista: any[] = await res.json();
  return lista[0] ?? null;
}

async function geocodificarOsm(direccion: string, ciudad: string, departamento: string): Promise<Geocodificacion> {
  const fecha = new Date().toISOString();
  try {
    // 1) La dirección completa; 2) si no aparece, solo municipio + departamento (para saber si existen juntos)
    let r = direccion ? await nominatim([direccion, ciudad, departamento, "Guatemala"].filter(Boolean).join(", ")) : null;
    let soloMunicipio = false;
    if (!r) {
      await esperar(1100);
      r = await nominatim([ciudad, departamento, "Guatemala"].filter(Boolean).join(", "));
      soloMunicipio = true;
    }
    if (!r) return { fecha, fuente: "osm", encontrada: false };
    const a = r.address ?? {};
    const municipio = a.city ?? a.town ?? a.municipality ?? a.village ?? a.county ?? a.hamlet;
    const depto = a.state;
    const precisa = !soloMunicipio && !["city", "town", "municipality", "county", "state", "administrative"].includes(r.addresstype ?? r.type);
    return {
      fecha,
      fuente: "osm",
      encontrada: !soloMunicipio,
      precision: precisa ? "ROOFTOP" : "APPROXIMATE",
      direccionGoogle: r.display_name,
      municipio,
      departamento: depto,
      lat: Number(r.lat),
      lng: Number(r.lon),
      coincideDepartamento: depto ? parecido(depto, departamento) : undefined,
      coincideMunicipio: municipio ? parecido(municipio, ciudad) || parecido(a.county, ciudad) : undefined,
    };
  } catch (e) {
    return { fecha, fuente: "osm", encontrada: false, error: (e as Error).message };
  }
}

async function geocodificarGoogle(direccion: string, ciudad: string, departamento: string): Promise<Geocodificacion> {
  const clave = process.env.GOOGLE_MAPS_KEY!.trim();
  const fecha = new Date().toISOString();
  const q = new URLSearchParams({
    address: [direccion, ciudad, departamento, "Guatemala"].filter(Boolean).join(", "),
    components: "country:GT",
    language: "es",
    key: clave,
  });
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${q}`);
  const json: any = await res.json().catch(() => ({}));
  if (json.status === "ZERO_RESULTS") return { fecha, fuente: "google", encontrada: false };
  if (json.status !== "OK") return { fecha, fuente: "google", encontrada: false, error: `${json.status ?? res.status} ${json.error_message ?? ""}`.trim() };
  const r = json.results[0];
  const comp = (tipo: string) => r.address_components.find((c: any) => c.types.includes(tipo))?.long_name as string | undefined;
  const municipio = comp("locality") ?? comp("administrative_area_level_2");
  const depto = comp("administrative_area_level_1");
  return {
    fecha,
    fuente: "google",
    encontrada: true,
    precision: r.geometry.location_type,
    direccionGoogle: r.formatted_address,
    municipio,
    departamento: depto,
    lat: r.geometry.location.lat,
    lng: r.geometry.location.lng,
    coincideDepartamento: parecido(depto, departamento),
    coincideMunicipio: parecido(municipio, ciudad),
  };
}

// ---- Evaluación -------------------------------------------------------------

export type Semaforo = "verde" | "amarillo" | "rojo";

export interface Revision {
  nivel: Semaforo;
  texto: string;
}

export interface Evaluacion {
  semaforo: Semaforo;
  region: Region | null;
  faltan: string[]; // lo que hay que pedirle al cliente
  revisiones: Revision[];
  cobertura: ReturnType<typeof coberturaForza>;
  huella: Huella;
}

/** Revisa una dirección antes de despachar y dice qué tan segura es. */
export function evaluar(o: {
  direccion: string;
  ciudad: string;
  departamento: string;
  transportadora?: string;
  telefono: string;
  pedidos: Pedido[];
  excluirId?: string;
  geo?: Geocodificacion;
  huellaDropi?: HuellaDropi;
}): Evaluacion {
  const r: Revision[] = [];
  const texto = normal(o.direccion);
  const region = regionDe(o.departamento);

  // Transportadora: solo Forza
  if (o.transportadora && !/forza/i.test(o.transportadora)) r.push({ nivel: "rojo", texto: `Va con ${o.transportadora}: la regla es despachar solo con Forza.` });

  // Cobertura
  const cobertura = coberturaForza(o.ciudad, o.departamento);
  if (cobertura.cubre) r.push({ nivel: "verde", texto: `Forza cubre ${o.ciudad} (${cobertura.dias}).` });
  else if (cobertura.otroDepartamento) r.push({ nivel: "rojo", texto: `${o.ciudad} está en ${cobertura.otroDepartamento}, no en ${o.departamento || "el departamento indicado"}: confirma con el cliente.` });
  else r.push({ nivel: "amarillo", texto: `${o.ciudad || "El municipio"} no está en la matriz de Forza: confirma la cobertura antes de despachar.` });

  // Dirección según la región
  const faltan: string[] = [];
  if (!o.direccion.trim()) r.push({ nivel: "rojo", texto: "No hay dirección." });
  else if (texto.length < 15) r.push({ nivel: "rojo", texto: "La dirección es demasiado corta." });
  if (region) {
    let grave = false;
    for (const q of REQUISITOS[region])
      if (!q.patron.test(texto)) {
        faltan.push(q.nombre);
        if (q.obligatorio) grave = true;
      }
    r.push(
      faltan.length === 0
        ? { nivel: "verde", texto: `Tiene lo que pide la región (${REGIONES[region].nombre}).` }
        : { nivel: grave || faltan.length >= 2 ? "rojo" : "amarillo", texto: `Falta: ${faltan.join(", ")}.` },
    );
  } else r.push({ nivel: "amarillo", texto: `No se reconoce el departamento "${o.departamento || "—"}".` });

  // Huella
  const h = huella(o.telefono, o.pedidos, o.excluirId);
  if (h.nivel === "mala") r.push({ nivel: "rojo", texto: `Huella mala: ${h.devueltos} devoluciones de ${h.entregados + h.devueltos} pedidos terminados.` });
  else if (h.nivel === "regular") r.push({ nivel: "amarillo", texto: `Ya devolvió 1 pedido (${h.entregados} entregados).` });
  else if (h.nivel === "buena") r.push({ nivel: "verde", texto: `Cliente con ${h.entregados} pedidos entregados.` });

  // Huella de Dropi (todas las tiendas de Dropi). Sin pedidos terminados = sin datos, no es riesgo
  const hd = o.huellaDropi;
  if (hd?.encontrada && !hd.error && (hd.entrega || hd.devolucion)) {
    const dev = hd.devolucion ?? 0;
    const txt = `Huella Dropi: ${hd.riesgo ?? "—"} · ${hd.tipo ?? ""} · ${hd.entrega ?? 0}% entrega, ${dev}% devolución.`;
    r.push({ nivel: dev >= 50 ? "rojo" : dev >= 25 ? "amarillo" : "verde", texto: txt });
  }

  // Mapa (Google u OpenStreetMap)
  const g = o.geo;
  const mapa = g?.fuente === "google" ? "Google Maps" : "El mapa";
  if (g && !g.error) {
    if (g.coincideDepartamento === false) r.push({ nivel: "rojo", texto: `${mapa} ubica ${g.encontrada ? "la dirección" : o.ciudad} en ${g.departamento}, no en ${o.departamento}.` });
    else if (g.coincideMunicipio === false) r.push({ nivel: "amarillo", texto: `${mapa} la ubica en ${g.municipio ?? "otro municipio"}, no en ${o.ciudad}.` });
    else if (g.encontrada) r.push({ nivel: g.precision === "APPROXIMATE" ? "amarillo" : "verde", texto: `${mapa} la encuentra en ${g.municipio ?? o.ciudad}${g.precision === "APPROXIMATE" ? " (ubicación aproximada: revísala en Google Maps)" : ""}.` });
    else if (g.municipio) r.push({ nivel: "amarillo", texto: `${mapa} no encuentra la dirección exacta, pero ${o.ciudad} sí está en ${g.departamento ?? o.departamento}. Revísala en Google Maps.` });
    else r.push({ nivel: "amarillo", texto: `${mapa} no encuentra la dirección ni el municipio: revísala en Google Maps.` });
  }

  const semaforo: Semaforo = r.some((x) => x.nivel === "rojo") ? "rojo" : r.some((x) => x.nivel === "amarillo") ? "amarillo" : "verde";
  return { semaforo, region, faltan, revisiones: r, cobertura, huella: h };
}

/** Mensaje de WhatsApp que pide exactamente lo que falta. */
export function mensajePedirDatos(cliente: string, producto: string, faltan: string[]) {
  const nombre = cliente.split(" ")[0] || "";
  const lista = faltan.length ? faltan.map((f) => `• ${f}`).join("\n") : "• Dirección completa con una referencia";
  return `Hola ${nombre} 👋 Para que tu pedido de ${producto.toLowerCase()} te llegue sin problema, ¿nos ayudas con estos datos de tu dirección?\n${lista}\n¡Gracias! 🚚`;
}
