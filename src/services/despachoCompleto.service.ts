import api from "../api/axios";
import type {
    ClienteDisponible,
    DespachoCompletoPayload,
    FrutaDisponible,
    RespuestaDespachoCompleto,
    SesionEvidencia,
    SolicitudEvidencia
} from "../types/despachoNuevo";

// ============================================================================
// DESPACHO EN UN PASO · endpoints
// ============================================================================
//   GET  /despachos/clientes-disponibles     destinos con fruta RECIBIDA en cámara
//   GET  /despachos/clientes-directo         destinos con fruta directa (sin recibir)
//   GET  /despachos/tarimas?id_cc&todos      tarimas de bloque + granel + directo
//   POST /despacho-evidencias/sesion         una sesión de carga por foto/video
//   POST /despachos/completo                 registra y CIERRA (con evidencias)
// ============================================================================

const num = (v: number | string | null | undefined) => Number(v ?? 0);

/**
 * Destinos con fruta en cámara y/o directa, combinados en una lista.
 *   con_directo  → además tiene fruta directa de finca
 *   solo_directo → SOLO tiene fruta directa (nada recibido): se pinta amarillo
 */
export const getClientesDisponibles = async (): Promise<ClienteDisponible[]> => {
    const [camara, directo] = await Promise.all([
        api.get<ClienteDisponible[]>("/despachos/clientes-disponibles"),
        api.get<ClienteDisponible[]>("/despachos/clientes-directo").catch(() => ({ data: [] as ClienteDisponible[] }))
    ]);
    const m = new Map<number, ClienteDisponible>();
    for (const c of Array.isArray(camara.data) ? camara.data : []) m.set(c.id_cc, { ...c, solo_directo: false });
    for (const c of Array.isArray(directo.data) ? directo.data : []) {
        const a = m.get(c.id_cc);
        if (!a) {
            m.set(c.id_cc, { ...c, con_directo: true, solo_directo: true });
            continue;
        }
        a.procesos = num(a.procesos) + num(c.procesos);
        a.tarimas_disponibles = num(a.tarimas_disponibles) + num(c.tarimas_disponibles);
        a.cajas_disponibles = num(a.cajas_disponibles) + num(c.cajas_disponibles);
        a.con_directo = true;
        if (c.fecha_entrega_proxima && (!a.fecha_entrega_proxima || c.fecha_entrega_proxima < a.fecha_entrega_proxima))
            a.fecha_entrega_proxima = c.fecha_entrega_proxima;
    }
    // Primero lo recibido; al final lo que solo es directo
    return [...m.values()].sort((a, b) => Number(Boolean(a.solo_directo)) - Number(Boolean(b.solo_directo)));
};

export const getFruta = async (id_cc: number, todos: boolean): Promise<FrutaDisponible> => {
    const { data } = await api.get<FrutaDisponible>("/despachos/tarimas", {
        params: todos ? { id_cc, todos: 1 } : { id_cc }
    });
    return {
        bloques: data?.bloques ?? [],
        sin_bloque: data?.sin_bloque ?? { lotes: 0, cajas: 0 },
        granel: data?.granel ?? [],
        directo: data?.directo ?? []
    };
};

/** Sesión de carga de UNA evidencia del asistente (inocuidad o carga). */
export const sesionEvidencia = async (solicitud: SolicitudEvidencia) => {
    const { data } = await api.post<SesionEvidencia>("/despacho-evidencias/sesion", solicitud);
    return data;
};

export const confirmarDespacho = async (payload: DespachoCompletoPayload) => {
    const { data } = await api.post<RespuestaDespachoCompleto>("/despachos/completo", payload);
    return data;
};
