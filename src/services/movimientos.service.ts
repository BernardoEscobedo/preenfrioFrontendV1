import api from "../api/axios";
import type {
    CamaraStock,
    Movimiento,
    NuevoTraslado,
    RespuestaReversa,
    RespuestaTraslado,
    RespuestaTrasladoBloque,
    Trasladable,
    TrasladoBloque
} from "../types/movimiento";

// ============================================================================
// MOVIMIENTOS · endpoints
// ============================================================================
//   GET  /ocupaciones/tablero?tipo_camara=1|2|3   stock por cámara
//                                                 (3 = cajas temporales abiertas)
//   GET  /tarimas?id_camara=                      bloques de la cámara o caja
//   POST /movimientos/bloque                      trasladar bloque (supervisor+)
//   GET  /movimientos/trasladables?id_camara=     fruta dentro (suelta y en bloque)
//   POST /movimientos                             traslado suelto (supervisor+)
//   GET  /movimientos?fecha_desde&fecha_hasta&tipo_movimiento
//   POST /movimientos/:id/revertir { motivo }     reversa (supervisor+)
// ============================================================================

/**
 * Stock de preenfríos, conservaciones y CAJAS TEMPORALES abiertas en una sola
 * lista. La caja funciona como una cámara más: es origen (bloques y fruta sin
 * bloque) y destino de los traslados.
 */
export const getStock = async (): Promise<CamaraStock[]> => {
    const [pre, con, cajas] = await Promise.all([
        api.get<{ camaras: CamaraStock[] }>("/ocupaciones/tablero", { params: { tipo_camara: 1 } }),
        api.get<{ camaras: CamaraStock[] }>("/ocupaciones/tablero", { params: { tipo_camara: 2 } }),
        // Solo las cajas abiertas (las cerradas quedan con estado 0)
        api
            .get<{ camaras: CamaraStock[] }>("/ocupaciones/tablero", { params: { tipo_camara: 3, solo_operativas: 1 } })
            .catch(() => ({ data: { camaras: [] as CamaraStock[] } }))
    ]);
    return [...(pre.data?.camaras ?? []), ...(con.data?.camaras ?? []), ...(cajas.data?.camaras ?? [])];
};

export const trasladarBloque = async (datos: TrasladoBloque) => {
    const { data } = await api.post<RespuestaTrasladoBloque>("/movimientos/bloque", datos);
    return data;
};

export const getTrasladables = async (id_camara?: number | null) => {
    const { data } = await api.get<Trasladable[]>("/movimientos/trasladables", {
        params: id_camara ? { id_camara } : undefined
    });
    return Array.isArray(data) ? data : [];
};

export interface FiltrosBitacora {
    fecha_desde?: string;
    fecha_hasta?: string;
    tipo_movimiento?: 1 | 2 | 3 | null;
    buscar?: string;
}

export const getMovimientos = async (f: FiltrosBitacora) => {
    const params: Record<string, string | number> = {};
    if (f.fecha_desde) params.fecha_desde = f.fecha_desde;
    if (f.fecha_hasta) params.fecha_hasta = f.fecha_hasta;
    if (f.tipo_movimiento) params.tipo_movimiento = f.tipo_movimiento;
    if (f.buscar) params.buscar = f.buscar;
    const { data } = await api.get<Movimiento[]>("/movimientos", { params });
    return Array.isArray(data) ? data : [];
};

export const trasladar = async (datos: NuevoTraslado) => {
    const { data } = await api.post<RespuestaTraslado>("/movimientos", { ...datos, tipo_movimiento: 2 });
    return data;
};

export const revertir = async (id_movimiento: number, motivo: string) => {
    const { data } = await api.post<RespuestaReversa>(`/movimientos/${id_movimiento}/revertir`, { motivo });
    return data;
};
