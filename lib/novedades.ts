import type { EstadoNovedad, FichaNovedad, Gestion, Pedido, SolucionNovedad, TipoNovedad } from "./types";
import { esNovedad } from "./alertas";
import { horasDesde, PAISES } from "./paises";

// Fechas de Dropi vienen sin zona (hora local del país) y las del CRM en ISO con Z: se pasan las dos a UTC real
const comoUtcMs = (f: string, pais: string) =>
  /Z|[+-]\d\d:?\d\d$/.test(f) ? Date.parse(f) : Date.parse(f + "Z") - (PAISES[pais]?.utc ?? -5) * 3600e3;

// Centro de novedades: qué tipo de problema es, qué se hizo, quién lo lleva y
// cuándo volver a revisarlo. La ficha vive en la gestión del pedido.

export const TIPOS_NOVEDAD: Record<TipoNovedad, { nombre: string; mensaje: string }> = {
  direccion: {
    nombre: "📍 Dirección errada o incompleta",
    mensaje: "La transportadora no pudo ubicar tu dirección para entregar tu pedido de {producto}. ¿Nos ayudas con la dirección completa, un punto de referencia y un número alterno?",
  },
  ausente: {
    nombre: "🚪 Cliente ausente / no contesta",
    mensaje: "La transportadora pasó a entregar tu pedido de {producto} pero no logró contactarte. ¿En qué horario y en qué dirección te queda mejor recibirlo?",
  },
  rechazo: {
    nombre: "✋ Rechazó el pedido",
    mensaje: "Vimos que no se pudo entregar tu pedido de {producto}. ¿Pasó algo con el pedido? Queremos ayudarte para que lo recibas.",
  },
  sin_dinero: {
    nombre: "💵 No tenía el dinero",
    mensaje: "Tu pedido de {producto} por {total} sigue reservado para ti. ¿Qué día te queda mejor para recibirlo y pagarlo contra entrega?",
  },
  reprogramar: {
    nombre: "📅 Pide otra fecha",
    mensaje: "Con gusto reprogramamos la entrega de tu pedido de {producto}. ¿Qué día y en qué horario te queda mejor?",
  },
  zona: {
    nombre: "🗺️ Zona difícil / sin cobertura",
    mensaje: "La transportadora no llega hasta tu dirección con tu pedido de {producto}. ¿Puedes recibirlo en otra dirección cercana o recogerlo en la oficina más cercana?",
  },
  oficina: {
    nombre: "🏢 Debe recoger en oficina",
    mensaje: "Tu pedido de {producto} está en la oficina de {transportadora} en {ciudad}, listo para que lo recojas. ¿Cuándo puedes pasar por él?",
  },
  daño: {
    nombre: "📦 Dañado, perdido o siniestro",
    mensaje: "Hubo un inconveniente con el envío de tu pedido de {producto}. Ya lo estamos resolviendo con la transportadora y te avisamos apenas tengamos novedades.",
  },
  otro: {
    nombre: "❓ Otro",
    mensaje: "Te escribimos por tu pedido de {producto}: la transportadora reportó una novedad. ¿Nos ayudas a confirmar tus datos para entregártelo?",
  },
};

export const SOLUCIONES: Record<SolucionNovedad, string> = {
  reprogramar: "Reprogramar la entrega",
  corregir_direccion: "Corregir la dirección",
  recoge_oficina: "El cliente recoge en oficina",
  descuento: "Ofrecer descuento",
  cambio_destinatario: "Cambiar quien recibe",
  reclamo_transportadora: "Reclamo a la transportadora / Dropi",
  devolver: "Dejar que se devuelva",
  otra: "Otra",
};

export const ESTADOS_NOVEDAD: Record<EstadoNovedad, { nombre: string; color: string }> = {
  nueva: { nombre: "Nueva sin atender", color: "bg-red-100 text-red-700" },
  en_gestion: { nombre: "En gestión", color: "bg-blue-100 text-blue-700" },
  esperando_cliente: { nombre: "Esperando al cliente", color: "bg-amber-100 text-amber-700" },
  esperando_transportadora: { nombre: "Esperando a la transportadora", color: "bg-violet-100 text-violet-700" },
  solucionada: { nombre: "Solucionada", color: "bg-emerald-100 text-emerald-700" },
  devolucion: { nombre: "Se devolvió", color: "bg-gray-200 text-gray-600" },
};

const sinTildes = (t: string) => t.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Tipo sugerido a partir del texto de la transportadora (se puede cambiar a mano). */
export function sugerirTipo(p: Pedido): TipoNovedad {
  const t = sinTildes(`${p.estado} ${p.novedad ?? ""}`);
  if (/DIRECCION|NO EXISTE|NO SE (ENCUENTRA|UBICA|LOCALIZA)|NOMENCLATURA|INCOMPLETA/.test(t)) return "direccion";
  if (/AUSENTE|NO CONTESTA|NO HAY QUIEN|CERRADO|NO RESIDE/.test(t)) return "ausente";
  if (/RECHAZ|NO (LO )?(QUIERE|ACEPTA)|DESISTE/.test(t)) return "rechazo";
  if (/DINERO|PAGO|NO TIENE/.test(t)) return "sin_dinero";
  if (/REPROGRAM|OTRA FECHA|OTRO DIA/.test(t)) return "reprogramar";
  if (/ZONA|COBERTURA|DIFICIL ACCESO|PELIGROSA|RESTRINGIDA/.test(t)) return "zona";
  if (/OFICINA|AGENCIA|RETIRO/.test(t)) return "oficina";
  if (/DANAD|PERDID|EXTRAVIAD|SINIESTR|ROBO/.test(t)) return "daño";
  return "otro";
}

export interface FilaNovedad {
  pedido: Pedido;
  gestion?: Gestion;
  ficha: FichaNovedad;
  abierta: boolean; // Dropi/VoltyChat aún la reportan como novedad
  nueva: boolean; // nadie la ha atendido
  horasDesdeDetectada: number | null;
  vencida: boolean; // pasó la hora de la próxima acción
  /** Horas que quedan del plazo de la transportadora (negativo = ya se pasó). */
  horasRestantes: number | null;
  porVencer: boolean; // abierta y le quedan menos de 12 h del plazo
  plazoVencido: boolean; // abierta y ya se pasó el plazo
  /** Cómo terminó el pedido después de la novedad (según Dropi), si ya terminó. */
  resultado?: "entregado" | "devuelto";
  horasHastaCierre?: number | null; // de la novedad a la entrega o devolución
}

/**
 * Las novedades de la tienda: las que siguen abiertas y las que ya se
 * gestionaron (para el historial), con su ficha.
 */
export function novedades(pedidos: Pedido[], gestiones: Record<string, Gestion> = {}, pais = "EC", ahora = Date.now(), plazoHoras = 48): FilaNovedad[] {
  const filas: FilaNovedad[] = [];
  for (const p of pedidos) {
    const g = gestiones[p.id];
    const abierta = esNovedad(p);
    if (!abierta && !g?.novedad) continue;
    const ficha: FichaNovedad = g?.novedad ?? { detectada: p.estadoDesde ?? p.ultimoMovimiento ?? p.creadoEn, estado: "nueva" };
    const tipo = ficha.tipo ?? sugerirTipo(p);
    const atendida = !!g?.historial?.length || ficha.estado !== "nueva";
    const horas = horasDesde(ficha.detectada, pais, ahora);
    // Si el pedido ya terminó, la ficha se cierra sola con el resultado real (aunque se haya dejado "esperando…")
    const resultado = abierta ? undefined : p.grupo === "entregado" ? "entregado" : p.grupo === "devolucion" ? "devuelto" : undefined;
    const finRaw = resultado ? p.estadoDesde ?? p.ultimoMovimiento : undefined;
    const horasHastaCierre = finRaw ? (comoUtcMs(finRaw, pais) - comoUtcMs(ficha.detectada, pais)) / 3600e3 : null;
    const estadoFicha: EstadoNovedad = resultado === "entregado" ? "solucionada" : resultado === "devuelto" ? "devolucion" : !abierta && ficha.estado === "nueva" ? "solucionada" : ficha.estado;
    const restantes = horas == null ? null : Math.round((plazoHoras - horas) * 10) / 10;
    filas.push({
      pedido: p,
      gestion: g,
      ficha: { ...ficha, tipo, estado: estadoFicha },
      abierta,
      nueva: abierta && !atendida,
      horasDesdeDetectada: horas,
      vencida: abierta && !!ficha.proximaAccion && Date.parse(ficha.proximaAccion) < ahora,
      horasRestantes: abierta ? restantes : null,
      porVencer: abierta && restantes != null && restantes >= 0 && restantes < 12,
      plazoVencido: abierta && restantes != null && restantes < 0,
      resultado,
      horasHastaCierre: horasHastaCierre != null && horasHastaCierre >= 0 ? horasHastaCierre : null,
    });
  }
  // Primero las nuevas, luego las vencidas, luego las más viejas
  return filas.sort((a, b) => Number(b.nueva) - Number(a.nueva) || Number(b.porVencer) - Number(a.porVencer) || Number(b.vencida) - Number(a.vencida) || (b.horasDesdeDetectada ?? 0) - (a.horasDesdeDetectada ?? 0));
}

/** Mensaje de WhatsApp según el tipo de novedad. */
export function mensajeNovedad(tipo: TipoNovedad, p: Pedido, total: string) {
  const nombre = p.cliente.split(" ")[0] || "";
  return `Hola ${nombre} 👋 ` + TIPOS_NOVEDAD[tipo].mensaje
    .replace("{producto}", p.productoNombre.toLowerCase())
    .replace("{total}", total)
    .replace("{transportadora}", p.transportadora)
    .replace("{ciudad}", p.ciudad);
}

export interface FilaRecupero {
  clave: string;
  nombre: string;
  total: number; // novedades que ya terminaron (entregadas o devueltas)
  entregadas: number;
  devueltas: number;
  tasa: number | null; // % recuperado
  plataRecuperada: number;
}

/**
 * Qué funciona para recuperar novedades: de las que ya terminaron, cuántas se
 * entregaron, agrupadas por tipo, solución, responsable, transportadora y
 * por lo rápido que se atendieron.
 */
export function queFunciona(filas: FilaNovedad[]) {
  const terminadas = filas.filter((f) => f.pedido.grupo === "entregado" || f.pedido.grupo === "devolucion");
  const agrupar = (clave: (f: FilaNovedad) => string, nombre: (k: string) => string = (k) => k): FilaRecupero[] => {
    const m = new Map<string, FilaNovedad[]>();
    for (const f of terminadas) {
      const k = clave(f);
      m.set(k, [...(m.get(k) ?? []), f]);
    }
    return [...m.entries()]
      .map(([k, fs]) => {
        const ok = fs.filter((f) => f.pedido.grupo === "entregado");
        return {
          clave: k,
          nombre: nombre(k),
          total: fs.length,
          entregadas: ok.length,
          devueltas: fs.length - ok.length,
          tasa: fs.length ? (ok.length / fs.length) * 100 : null,
          plataRecuperada: ok.reduce((a, f) => a + f.pedido.total, 0),
        };
      })
      .sort((a, b) => b.total - a.total);
  };
  const primera = (f: FilaNovedad) => {
    const h = f.gestion?.historial?.[0]?.fecha;
    if (!h) return "sin";
    const horas = (Date.parse(h) - Date.parse(f.ficha.detectada)) / 3600e3;
    return horas < 2 ? "a" : horas < 12 ? "b" : horas < 24 ? "c" : "d";
  };
  const RAPIDEZ: Record<string, string> = { a: "Menos de 2 h", b: "De 2 a 12 h", c: "De 12 a 24 h", d: "Más de 24 h", sin: "Nunca se gestionó" };
  return {
    terminadas: terminadas.length,
    general: agrupar(() => "todas")[0],
    gestionadas: agrupar((f) => (f.gestion?.historial?.length ? "si" : "no"), (k) => (k === "si" ? "Con gestión (llamada, WhatsApp…)" : "Sin ninguna gestión")),
    rapidez: agrupar(primera, (k) => RAPIDEZ[k]).sort((a, b) => a.clave.localeCompare(b.clave)),
    tipo: agrupar((f) => f.ficha.tipo ?? "otro", (k) => TIPOS_NOVEDAD[k as TipoNovedad]?.nombre ?? k),
    solucion: agrupar((f) => f.ficha.solucion ?? "", (k) => (k ? SOLUCIONES[k as SolucionNovedad] ?? k : "Sin solución registrada")),
    responsable: agrupar((f) => f.ficha.responsable ?? "", (k) => k || "Sin responsable"),
    transportadora: agrupar((f) => f.pedido.transportadora || "—"),
  };
}
