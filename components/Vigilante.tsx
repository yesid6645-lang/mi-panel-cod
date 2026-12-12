"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const CADA_MINUTOS = 10;
const CLAVE_VISTAS = "novedades-vistas";

type Nueva = { id: string; cliente: string; ciudad: string; tipo: string };

function leerVistas(): Set<string> | null {
  try {
    const t = localStorage.getItem(CLAVE_VISTAS);
    return t ? new Set(JSON.parse(t)) : null;
  } catch {
    return null;
  }
}
function guardarVistas(ids: Set<string>) {
  try {
    localStorage.setItem(CLAVE_VISTAS, JSON.stringify([...ids].slice(-2000)));
  } catch {
    // sin almacenamiento local: se vuelve a avisar en la próxima visita
  }
}

/** Un "ding" corto sin archivos de audio. */
function sonar() {
  try {
    const ctx = new AudioContext();
    for (const [i, f] of [880, 1320].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.3);
    }
  } catch {
    // el navegador no deja sonar sin un clic previo
  }
}

/**
 * Mientras el CRM esté abierto: cada 10 minutos actualiza Dropi y VoltyChat de
 * la tienda activa y, si aparece una novedad nueva, avisa con notificación del
 * navegador, sonido y un aviso en pantalla.
 */
export function Vigilante({ tiendaId }: { tiendaId?: string }) {
  const router = useRouter();
  const [permiso, setPermiso] = useState<NotificationPermission | "no">("default");
  const [avisos, setAvisos] = useState<Nueva[]>([]);
  const [ultima, setUltima] = useState<string | null>(null);
  const corriendo = useRef(false);

  useEffect(() => {
    setPermiso(typeof Notification === "undefined" ? "no" : Notification.permission);
  }, []);

  useEffect(() => {
    if (!tiendaId) return;
    async function revisar(sincronizar: boolean) {
      if (corriendo.current) return;
      corriendo.current = true;
      try {
        if (sincronizar) {
          const hoy = new Date().toISOString().slice(0, 10);
          for (const fuente of ["dropi", "volty"])
            await fetch("/api/actualizar", { method: "POST", body: JSON.stringify({ tiendaId, desde: hoy.slice(0, 8) + "01", hasta: hoy, fuente }) }).catch(() => null);
        }
        const r = await fetch(`/api/vigilancia?tienda=${encodeURIComponent(tiendaId!)}`);
        if (!r.ok) return;
        const datos: { nuevas: Nueva[] } = await r.json();
        const vistas = leerVistas();
        // La primera vez solo se recuerdan: no se avisa de lo que ya estaba
        const recientes = vistas ? datos.nuevas.filter((n) => !vistas.has(n.id)) : [];
        guardarVistas(new Set([...(vistas ?? []), ...datos.nuevas.map((n) => n.id)]));
        if (recientes.length) {
          setAvisos((a) => [...recientes, ...a].slice(0, 5));
          sonar();
          if (typeof Notification !== "undefined" && Notification.permission === "granted")
            new Notification(recientes.length === 1 ? "🚨 Nueva novedad" : `🚨 ${recientes.length} novedades nuevas`, {
              body: recientes.slice(0, 3).map((n) => `${n.cliente} · ${n.ciudad} · ${n.tipo}`).join("\n"),
              tag: "novedades",
            });
        }
        if (sincronizar) router.refresh();
        setUltima(new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }));
      } finally {
        corriendo.current = false;
      }
    }
    revisar(false);
    const t = setInterval(() => revisar(true), CADA_MINUTOS * 60e3);
    return () => clearInterval(t);
  }, [tiendaId, router]);

  async function activar() {
    if (typeof Notification === "undefined") return;
    setPermiso(await Notification.requestPermission());
    sonar();
  }

  return (
    <>
      <div className="mt-4 rounded-xl border border-gray-100 p-3 text-xs text-gray-500">
        {permiso === "granted" ? (
          <div>🔔 Avisos de novedades activos</div>
        ) : permiso === "no" ? (
          <div>Este navegador no permite notificaciones</div>
        ) : (
          <button onClick={activar} className="font-medium text-blue-600 hover:underline">🔔 Activar avisos de novedades</button>
        )}
        <div className="mt-1">Revisa Dropi y VoltyChat cada {CADA_MINUTOS} min{ultima ? ` · última ${ultima}` : ""}</div>
      </div>
      {avisos.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 w-80 space-y-2">
          {avisos.map((n) => (
            <a key={n.id} href="/logistica?tab=novedades&bandeja=nuevas" className="block rounded-xl border border-red-200 bg-white p-3 text-sm shadow-lg">
              <div className="font-semibold text-red-600">🚨 Nueva novedad</div>
              <div>{n.cliente} · {n.ciudad}</div>
              <div className="text-xs text-gray-500">{n.tipo}</div>
            </a>
          ))}
          <button onClick={() => setAvisos([])} className="w-full rounded-lg bg-gray-900 py-1.5 text-xs text-white">Cerrar avisos</button>
        </div>
      )}
    </>
  );
}
