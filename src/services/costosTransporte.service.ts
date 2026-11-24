import api from "../api/axios";
import type {
    CatalogosCosto,
    DatosCosto,
    DespachoPendiente,
    FleteCosto,
    RespuestaCosto,
    ResumenCosto
} from "../types/costoTransporte";

// ============================================================================
// COSTOS DE TRANSPORTE · endpoints
// ============================================================================
//   GET    /costos-transporte/catalogos
//   GET    /costos-transporte/resumen
//   GET    /costos-transporte/pendientes?desde&hasta&buscar
//   GET    /costos-transporte/fletes?estado&desde&hasta&buscar
//   POST   /costos-transporte/despachos/:id/flete
//   PATCH  /costos-transporte/despachos/:id/cita
//   POST   /costos-transporte/no-planeado
//   PUT    /costos-transporte/fletes/:id
//   DELETE /costos-transporte/fletes/:id
// ============================================================================

const BASE = "/costos-transporte";

export interface FiltrosCosto {
    desde?: string;
    hasta?: string;
    buscar?: string;
    estado?: string;
}

const params = (f: FiltrosCosto) => {
    const p: Record<string, string> = {};
    if (f.desde) p.desde = f.desde;
    if (f.hasta) p.hasta = f.hasta;
    if (f.buscar?.trim()) p.buscar = f.buscar.trim();
    if (f.estado) p.estado = f.estado;
    return p;
};

export const getCatalogos = async () => (await api.get<CatalogosCosto>(`${BASE}/catalogos`)).data;

export const getResumen = async () => (await api.get<ResumenCosto>(`${BASE}/resumen`)).data;

export const getPendientes = async (f: FiltrosCosto) => {
    const { data } = await api.get<DespachoPendiente[]>(`${BASE}/pendientes`, { params: params(f) });
    return Array.isArray(data) ? data : [];
};

export const getFletes = async (f: FiltrosCosto) => {
    const { data } = await api.get<FleteCosto[]>(`${BASE}/fletes`, { params: params(f) });
    return Array.isArray(data) ? data : [];
};

export const capturarDespacho = async (id_despacho: number, datos: DatosCosto) =>
    (await api.post<RespuestaCosto>(`${BASE}/despachos/${id_despacho}/flete`, datos)).data;

export const guardarCita = async (id_despacho: number, cita: string | null, orden_venta: string | null) =>
    (await api.patch<RespuestaCosto>(`${BASE}/despachos/${id_despacho}/cita`, { cita, orden_venta })).data;

export const capturarNoPlaneado = async (datos: DatosCosto) => (await api.post<RespuestaCosto>(`${BASE}/no-planeado`, datos)).data;

export const corregir = async (id_flete: number, datos: DatosCosto) =>
    (await api.put<RespuestaCosto>(`${BASE}/fletes/${id_flete}`, datos)).data;

export const cancelar = async (id_flete: number) => (await api.delete<RespuestaCosto>(`${BASE}/fletes/${id_flete}`)).data;
