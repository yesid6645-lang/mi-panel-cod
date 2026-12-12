// Modelo interno. Todo lo que llega de Dropi y Meta se traduce a estas formas,
// así las pantallas y las fórmulas no dependen de cómo responde cada API.

export type GrupoEstado =
  | "pendiente" // creado, aún sin guía o sin despachar
  | "transito" // en ruta con la transportadora
  | "oficina" // en oficina/agencia esperando retiro
  | "entregado"
  | "devolucion"
  | "cancelado";

/** Un movimiento de la guía: estado o novedad que reportó la transportadora, con su foto si la hay. */
export interface MovimientoGuia {
  fecha: string; // hora local de la tienda, como la manda Dropi
  texto: string;
  foto?: string; // URL de la foto de evidencia del mensajero
}

export interface Pedido {
  id: string; // `${tiendaId}-${id de Dropi}`: los ids de Dropi se repiten entre países
  tiendaId: string;
  guia?: string;
  creadoEn: string; // ISO
  productoId: string;
  productoNombre: string;
  variante: string; // p. ej. "BELANI FORDYCE x2"
  unidades: number;
  total: number; // lo que paga el cliente, en la moneda de la tienda
  costoProducto: number; // costo de proveedor del pedido completo
  costoDropi?: number; // costoProducto tal como vino de Dropi, antes de aplicar tus costos
  otrosCostos?: number; // empaque, comisión de recaudo, etc. (de los costos del producto)
  flete: number; // flete de ida
  costoDevolucion: number; // flete de devolución (solo cuenta si se devuelve)
  fees: number; // Fénix, Confío u otros cobros que aplique Dropi
  estado: string; // texto tal cual lo da Dropi
  grupo: GrupoEstado;
  transportadora: string;
  ciudad: string;
  provincia?: string;
  direccion?: string; // dirección de entrega que tiene Dropi
  novedad?: string; // texto de la novedad que reporta la transportadora, si hay
  novedadResuelta?: boolean; // Dropi o la transportadora la marcó como solucionada
  movimientos?: MovimientoGuia[]; // historial de la guía (lo que reporta la transportadora, vía Dropi)
  volty?: { numero: number; estado: string; referencia?: string }; // su pedido en VoltyChat, si se cruzó
  origen?: string; // de dónde llegó a Dropi (SHOPIFY, LUCIDBOT…)
  origenId?: string; // id del pedido en esa tienda (para cruzar con Shopify)
  cliente: string;
  telefono: string;
  ultimoMovimiento?: string; // ISO
  estadoDesde?: string; // ISO: desde cuándo está en el estado actual
}

export interface PautaDia {
  fecha: string; // YYYY-MM-DD
  tiendaId: string;
  productoId: string;
  gasto: number; // en la moneda de la tienda (convertido si la cuenta paga en otra)
  conversaciones: number;
}

/** Costos que tú defines para que la utilidad sea real (Dropi no los conoce). */
export interface CostosProducto {
  costoUnitario?: number; // reemplaza el precio de proveedor que manda Dropi
  extraPorPedido?: number; // empaque, Fénix, Confío u otros fijos por pedido
  comisionPct?: number; // % sobre el valor del pedido (p. ej. comisión de recaudo)
  costoDevolucion?: number; // reemplaza el flete perdido por cada devolución
}

export interface Producto {
  id: string; // `${tiendaId}-${id de Dropi}`
  tiendaId: string;
  nombre: string;
  // Campañas de Meta asignadas a mano en Configuración (ids). Si está vacío se
  // usan las palabras: el nombre de campaña contiene alguna de palabrasMeta.
  campanasMeta?: string[];
  // true si las campañas se eligieron desde el producto: entonces solo cuentan esas (no se adivina por nombre)
  campanasManual?: boolean;
  palabrasMeta: string[];
  costos?: CostosProducto;
}

export interface CuentaMeta {
  id: string; // act_XXXX
  nombre: string;
  moneda: string;
}

/** Conexión hecha con "Conectar Meta" (inicio de sesión con Facebook). */
export interface ConexionMeta {
  token: string;
  expira: string; // ISO; el token de usuario dura ~60 días
  usuario?: string;
  cuentas: CuentaMeta[];
}

export type EstadoGestion = "nuevo" | "en_contacto" | "esperando" | "resuelta";

/** Seguimiento que tú le das a un pedido con alerta (no viene de Dropi). */
export type TipoNota =
  | "llamada_contesto"
  | "llamada_no_contesto"
  | "whatsapp"
  | "descuento"
  | "confirmo"
  | "cancelo"
  | "reprogramado"
  | "direccion_corregida"
  | "solicitud_transportadora"
  | "cambio_novedad" // cambio en la ficha de la novedad (tipo, solución, estado…)
  | "nota";

export type TipoNovedad =
  | "direccion" // dirección errada o incompleta
  | "ausente" // cliente ausente o no contesta
  | "rechazo" // el cliente no lo quiere recibir
  | "sin_dinero" // no tiene el dinero
  | "reprogramar" // pide otra fecha
  | "zona" // zona de difícil acceso o sin cobertura
  | "oficina" // debe recoger en oficina
  | "daño" // paquete dañado, perdido o siniestro
  | "otro";

export type SolucionNovedad =
  | "reprogramar"
  | "corregir_direccion"
  | "recoge_oficina"
  | "descuento"
  | "cambio_destinatario"
  | "reclamo_transportadora"
  | "devolver"
  | "otra";

export type EstadoNovedad = "nueva" | "en_gestion" | "esperando_cliente" | "esperando_transportadora" | "solucionada" | "devolucion";

/** Ficha de una novedad: lo que la operación decide y hace con ella. */
export interface FichaNovedad {
  detectada: string; // ISO: cuándo la vio el CRM por primera vez
  estado: EstadoNovedad;
  tipo?: TipoNovedad;
  solucion?: SolucionNovedad;
  responsable?: string;
  proximaAccion?: string; // ISO: cuándo volver a revisarla
  cerrada?: string; // ISO: cuándo se marcó solucionada o devolución
}

/** Una acción hecha con el cliente: queda en el historial del pedido. */
export interface NotaGestion {
  fecha: string; // ISO
  autor?: string; // correo de quien la escribió
  tipo: TipoNota;
  texto?: string;
}

export type EstadoConfirmacion = "sin_contactar" | "contactado" | "esperando_respuesta" | "confirmado" | "cancelado";

export type MotivoNoConfirma =
  | "no_contesta"
  | "numero_errado"
  | "ya_no_quiere"
  | "precio"
  | "sin_dinero"
  | "duplicado"
  | "broma"
  | "fuera_cobertura"
  | "otro";

/** Ficha de un pedido sin confirmar: en qué va el contacto y por qué no confirma. */
export interface FichaConfirmacion {
  estado: EstadoConfirmacion;
  motivo?: MotivoNoConfirma;
  responsable?: string;
  proximaAccion?: string; // ISO
}

export type EstadoValidacion = "pendiente" | "validada" | "pedir_datos" | "no_despachar";

/** Revisión de la dirección antes de despachar a Dropi. */
export interface FichaValidacion {
  estado: EstadoValidacion;
  direccion?: string; // dirección corregida a mano (reemplaza la de Shopify)
  ciudad?: string;
  departamento?: string;
  geo?: import("./validacion").Geocodificacion; // última búsqueda en el mapa
  huellaDropi?: HuellaDropi; // última consulta de huella en Dropi
  por?: string;
  fecha?: string;
}

export interface Gestion {
  estado: EstadoGestion;
  confirmacion?: FichaConfirmacion;
  validacion?: FichaValidacion;
  nota?: string; // última nota (versiones anteriores)
  historial?: NotaGestion[];
  novedad?: FichaNovedad;
  actualizado: string; // ISO
}

/** Pedido tal como está en Shopify, para compararlo con Dropi. */
export interface PedidoShopify {
  id: string; // `${tiendaId}-${id numérico de Shopify}`
  tiendaId: string;
  numero: string; // "#1001"
  creadoEn: string; // ISO
  total: number;
  cancelado: boolean;
  cliente: string;
  telefono: string;
  ciudad: string;
  productos: string; // "Belani x2, Gummys"
  direccion1?: string; // dirección de envío tal como la escribió el cliente
  direccion2?: string; // complemento (referencia, apto…)
  provincia?: string; // departamento
  nota?: string; // nota del pedido
}

/** Pedido como lo ve VoltyChat (bot de confirmación y seguimiento por WhatsApp). */
export interface PedidoVolty {
  id: string; // `${tiendaId}-v${numero}`
  tiendaId: string;
  numero: number; // número del pedido en VoltyChat
  referencia?: string; // número de Shopify, p. ej. "#1232"
  estado: string; // pendiente_confirmacion, confirmado, en_transito, novedad, entregado…
  creadoEn: string;
  total: number;
  telefono: string;
  cliente: string;
  ciudad: string;
  transportadora: string;
  productos: string;
}

/** Sesión con el conector oficial de Dropi (https://mcp.dropi.co/mcp), con inicio de sesión de Dropi. */
export interface ConexionDropiMcp {
  clientId: string; // registrado automáticamente en Dropi
  redirect?: string; // dirección de regreso con la que se registró (si cambia el dominio, se registra de nuevo)
  accessToken?: string;
  refreshToken?: string;
  vence?: string; // ISO
  conectado?: string; // ISO
}

/** Huella de Dropi de un comprador (todas las tiendas de Dropi). Sin conteos: Dropi no los entrega. */
export interface HuellaDropi {
  fecha: string;
  encontrada: boolean;
  tipo?: string; // buyer_type, tal cual lo da Dropi
  riesgo?: string; // risk_label, tal cual
  entrega?: number; // % de probabilidad de entrega
  devolucion?: number; // % de probabilidad de devolución
  error?: string;
}

/** Cifras de VoltyChat de un rango (sin datos de clientes). */
export interface ResumenVolty {
  desde: string;
  hasta: string;
  porEstado: Record<string, number>; // pedidos por estado de hoy
  ventasPorEstado?: Record<string, number>; // plata por estado (los cancelados vienen en 0)
  kpis?: Record<string, number>; // totales y tasas de VoltyChat (pedidos, despachados, tasa_entrega…)
  canceladosValor?: number; // lo que sumaban los pedidos cancelados
  moneda?: string;
  conversacionesNuevas: number;
  sinLeer: number;
}

export interface ConexionShopify {
  dominio: string; // tienda.myshopify.com
  token?: string; // shpat_… (app creada en el admin)
  clientId?: string; // app del Dev Dashboard (credenciales de cliente)
  clientSecret?: string;
}

/** Una tienda = un país, con su propia cuenta de Dropi y sus cuentas publicitarias. */
export interface Tienda {
  id: string;
  nombre: string;
  pais: string; // código ISO, ver PAISES
  moneda: string; // moneda en la que Dropi cobra (USD, COP…)
  dropiUrl: string;
  dropiToken?: string; // token de Dropi → Mis integraciones; nunca se muestra en pantalla
  cuentasMeta: string[]; // ids act_XXXX de esta tienda
  shopify?: ConexionShopify;
  voltyToken?: string; // llave vc_live_… de VoltyChat → Configuración → API REST
  dropiMcp?: ConexionDropiMcp; // conector oficial de Dropi (huella de compradores)
  plazoNovedadHoras?: number; // horas que da la transportadora para resolver una novedad antes de devolver
  voltyResumen?: ResumenVolty; // cifras del período, de la última actualización
  contadores?: { novedadesNuevas: number; novedadesAbiertas: number; actualizado: string }; // para el menú y las notificaciones
  tasaPauta?: number; // unidades de la moneda de la pauta por 1 de la tienda (p. ej. 3900 COP por USD)
  tasaUsd?: number; // unidades de la moneda de la tienda por 1 USD, para la vista general
  ultimaActualizacion?: { dropi?: string; meta?: string; shopify?: string; volty?: string };
}

/** Cliente que no se le vuelve a despachar sin revisar (vale para todas las tiendas). */
export interface Bloqueado {
  telefono: string; // últimos 8 dígitos
  tiendaId?: string; // tienda donde se bloqueó (cada tienda tiene su lista)
  nombre?: string;
  motivo: string;
  por?: string;
  fecha: string;
}

export interface BaseDatos {
  tiendas: Tienda[];
  productos: Producto[];
  pedidos: Pedido[];
  pauta: PautaDia[];
  pedidosShopify?: PedidoShopify[];
  pedidosVolty?: PedidoVolty[];
  gestiones?: Record<string, Gestion>; // por id de pedido
  meta?: ConexionMeta;
  bloqueados?: Bloqueado[];
}

export interface Periodo {
  desde: string; // YYYY-MM-DD inclusive
  hasta: string; // YYYY-MM-DD inclusive
}
