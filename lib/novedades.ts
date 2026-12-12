import type { EstadoNovedad, FichaNovedad, Gestion, Pedido, SolucionNovedad, TipoNovedad } from "./types";
import { esNovedad } from "./alertas";
import { horasDesde } from "./paises";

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
}

/**
 * Las novedades de la tienda: las que siguen abiertas y las que ya se
 * gestionaron (para el historial), con su ficha.
 */
export function novedades(pedidos: Pedido[], gestiones: Record<string, Gestion> = {}, pais = "EC", ahora = Date.now()): FilaNovedad[] {
  const filas: FilaNovedad[] = [];
  for (const p of pedidos) {
    const g = gestiones[p.id];
    const abierta = esNovedad(p);
    if (!abierta && !g?.novedad) continue;
    const ficha: FichaNovedad = g?.novedad ?? { detectada: p.estadoDesde ?? p.ultimoMovimiento ?? p.creadoEn, estado: "nueva" };
    const tipo = ficha.tipo ?? sugerirTipo(p);
    const atendida = !!g?.historial?.length || ficha.estado !== "nueva";
    filas.push({
      pedido: p,
      gestion: g,
      ficha: { ...ficha, tipo, estado: !abierta && ficha.estado === "nueva" ? "solucionada" : ficha.estado },
      abierta,
      nueva: abierta && !atendida,
      horasDesdeDetectada: horasDesde(ficha.detectada, pais, ahora),
      vencida: abierta && !!ficha.proximaAccion && Date.parse(ficha.proximaAccion) < ahora,
    });
  }
  // Primero las nuevas, luego las vencidas, luego las más viejas
  return filas.sort((a, b) => Number(b.nueva) - Number(a.nueva) || Number(b.vencida) - Number(a.vencida) || (b.horasDesdeDetectada ?? 0) - (a.horasDesdeDetectada ?? 0));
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
