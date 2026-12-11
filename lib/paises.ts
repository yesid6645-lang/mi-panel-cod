// Países de Dropi. Solo Ecuador está confirmado con una llamada real; si otro
// país usa otra dirección, se corrige en Configuración → tienda.
export const PAISES: Record<string, { nombre: string; moneda: string; dropiUrl: string; tel: string }> = {
  EC: { nombre: "Ecuador", moneda: "USD", dropiUrl: "https://api.dropi.ec", tel: "593" },
  CO: { nombre: "Colombia", moneda: "COP", dropiUrl: "https://api.dropi.co", tel: "57" },
  PE: { nombre: "Perú", moneda: "PEN", dropiUrl: "https://api.dropi.pe", tel: "51" },
  CL: { nombre: "Chile", moneda: "CLP", dropiUrl: "https://api.dropi.cl", tel: "56" },
  MX: { nombre: "México", moneda: "MXN", dropiUrl: "https://api.dropi.mx", tel: "52" },
  PA: { nombre: "Panamá", moneda: "USD", dropiUrl: "https://api.dropi.pa", tel: "507" },
  GT: { nombre: "Guatemala", moneda: "GTQ", dropiUrl: "https://api.dropi.gt", tel: "502" },
  AR: { nombre: "Argentina", moneda: "ARS", dropiUrl: "https://api.dropi.ar", tel: "54" },
  PY: { nombre: "Paraguay", moneda: "PYG", dropiUrl: "https://api.dropi.com.py", tel: "595" },
};

/** Número completo para WhatsApp: agrega el código del país si el teléfono no lo trae. */
export function numeroWhatsapp(telefono: string, pais: string) {
  const codigo = PAISES[pais]?.tel ?? "";
  const t = telefono.replace(/\D/g, "").replace(/^0+/, "");
  return codigo && !t.startsWith(codigo) ? codigo + t : t;
}
