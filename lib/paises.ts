// Países de Dropi. Solo Ecuador está confirmado con una llamada real; si otro
// país usa otra dirección, se corrige en Configuración → tienda.
export const PAISES: Record<string, { nombre: string; moneda: string; dropiUrl: string; tel: string; utc: number }> = {
  EC: { nombre: "Ecuador", moneda: "USD", dropiUrl: "https://api.dropi.ec", tel: "593", utc: -5 },
  CO: { nombre: "Colombia", moneda: "COP", dropiUrl: "https://api.dropi.co", tel: "57", utc: -5 },
  PE: { nombre: "Perú", moneda: "PEN", dropiUrl: "https://api.dropi.pe", tel: "51", utc: -5 },
  CL: { nombre: "Chile", moneda: "CLP", dropiUrl: "https://api.dropi.cl", tel: "56", utc: -3 },
  MX: { nombre: "México", moneda: "MXN", dropiUrl: "https://api.dropi.mx", tel: "52", utc: -6 },
  PA: { nombre: "Panamá", moneda: "USD", dropiUrl: "https://api.dropi.pa", tel: "507", utc: -5 },
  GT: { nombre: "Guatemala", moneda: "GTQ", dropiUrl: "https://api.dropi.gt", tel: "502", utc: -6 },
  AR: { nombre: "Argentina", moneda: "ARS", dropiUrl: "https://api.dropi.ar", tel: "54", utc: -3 },
  PY: { nombre: "Paraguay", moneda: "PYG", dropiUrl: "https://api.dropi.com.py", tel: "595", utc: -3 },
};

/** Número completo para WhatsApp: agrega el código del país si el teléfono no lo trae. */
export function numeroWhatsapp(telefono: string, pais: string) {
  const codigo = PAISES[pais]?.tel ?? "";
  const t = telefono.replace(/\D/g, "").replace(/^0+/, "");
  return codigo && !t.startsWith(codigo) ? codigo + t : t;
}

/** Horas desde una fecha local de la tienda sin zona ("2026-12-11T16:06"), según el país. */
export function horasDesde(fechaLocal: string, pais: string, ahora = Date.now()) {
  if (!fechaLocal) return null;
  const conZona = /Z|[+-]\d\d:?\d\d$/.test(fechaLocal);
  const t = Date.parse(conZona ? fechaLocal : fechaLocal + "Z") - (conZona ? 0 : (PAISES[pais]?.utc ?? -5) * 3600e3);
  return Number.isNaN(t) ? null : Math.max(0, (ahora - t) / 3600e3);
}

export const textoHoras = (h: number | null) =>
  h === null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} días`;
