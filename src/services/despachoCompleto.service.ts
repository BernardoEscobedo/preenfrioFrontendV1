import api from "../api/axios";
import type {
    ClienteDisponible,
    DespachoCompletoPayload,
    FrutaDisponible,
    RespuestaDespachoCompleto
} from "../types/despachoNuevo";

// ============================================================================
// DESPACHO EN UN PASO · endpoints
// ============================================================================
//   GET  /despachos/clientes-disponibles     destinos con fruta en cámara
//   GET  /despachos/clientes-directo         destinos con fruta directa
//   GET  /despachos/tarimas?id_cc&todos      tarimas de bloque + directo
//   POST /despachos/completo                 registra y CIERRA (operativo+)
// ============================================================================

const num = (v: number | string | null | undefined) => Number(v ?? 0);

/** Destinos con fruta en cámara y/o directa, combinados en una lista. */
export const getClientesDisponibles = async (): Promise<ClienteDisponible[]> => {
    const [camara, directo] = await Promise.all([
        api.get<ClienteDisponible[]>("/despachos/clientes-disponibles"),
        api.get<ClienteDisponible[]>("/despachos/clientes-directo").catch(() => ({ data: [] as ClienteDisponible[] }))
    ]);
    const m = new Map<number, ClienteDisponible>();
    for (const c of Array.isArray(camara.data) ? camara.data : []) m.set(c.id_cc, { ...c });
    for (const c of Array.isArray(directo.data) ? directo.data : []) {
        const a = m.get(c.id_cc);
        if (!a) {
            m.set(c.id_cc, { ...c, con_directo: true });
            continue;
        }
        a.procesos = num(a.procesos) + num(c.procesos);
        a.tarimas_disponibles = num(a.tarimas_disponibles) + num(c.tarimas_disponibles);
        a.cajas_disponibles = num(a.cajas_disponibles) + num(c.cajas_disponibles);
        a.con_directo = true;
        if (c.fecha_entrega_proxima && (!a.fecha_entrega_proxima || c.fecha_entrega_proxima < a.fecha_entrega_proxima))
            a.fecha_entrega_proxima = c.fecha_entrega_proxima;
    }
    return [...m.values()];
};

export const getFruta = async (id_cc: number, todos: boolean): Promise<FrutaDisponible> => {
    const { data } = await api.get<FrutaDisponible>("/despachos/tarimas", {
        params: todos ? { id_cc, todos: 1 } : { id_cc }
    });
    return {
        bloques: data?.bloques ?? [],
        sin_bloque: data?.sin_bloque ?? { lotes: 0, cajas: 0 },
        directo: data?.directo ?? []
    };
};

export const confirmarDespacho = async (payload: DespachoCompletoPayload) => {
    const { data } = await api.post<RespuestaDespachoCompleto>("/despachos/completo", payload);
    return data;
};
