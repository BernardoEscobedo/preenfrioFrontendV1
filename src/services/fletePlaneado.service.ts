import api from "../api/axios";
import type {
    CatalogosFlete,
    DatosFlete,
    FleteBorrador,
    LineaFlete,
    RespuestaFlete,
    Tarifa
} from "../types/fletePlaneado";

// ============================================================================
// FLETE PLANEADO (BORRADOR) · COLIMA
// ============================================================================
//   GET    /fletes-planeados/catalogos
//   GET    /fletes-planeados/tarifa?id_cc&fecha&tipo_unidad
//   GET    /fletes-planeados/sin-flete?semana&fecha_empaque
//   GET    /fletes-planeados
//   POST   /fletes-planeados
//   PUT    /fletes-planeados/:id
//   DELETE /fletes-planeados/:id
// ============================================================================

const BASE = "/fletes-planeados";

export const getCatalogos = async (): Promise<CatalogosFlete> => {
    const { data } = await api.get<CatalogosFlete>(`${BASE}/catalogos`);
    return data;
};

export const getTarifa = async (id_cc: number, fecha: string, tipo_unidad: number): Promise<Tarifa | null> => {
    const { data } = await api.get<Tarifa | null>(`${BASE}/tarifa`, { params: { id_cc, fecha, tipo_unidad } });
    return data ?? null;
};

export const getSinFlete = async (filtros: { semana?: number | null; fecha_empaque?: string }) => {
    const params: Record<string, string | number> = {};
    if (filtros.semana) params.semana = filtros.semana;
    if (filtros.fecha_empaque) params.fecha_empaque = filtros.fecha_empaque;
    const { data } = await api.get<LineaFlete[]>(`${BASE}/sin-flete`, { params });
    return Array.isArray(data) ? data : [];
};

export const getBorradores = async (): Promise<FleteBorrador[]> => {
    const { data } = await api.get<FleteBorrador[]>(BASE);
    return Array.isArray(data) ? data : [];
};

export const crear = async (datos: DatosFlete) => {
    const { data } = await api.post<RespuestaFlete>(BASE, datos);
    return data;
};

export const actualizar = async (id_flete: number, datos: DatosFlete) => {
    const { data } = await api.put<RespuestaFlete>(`${BASE}/${id_flete}`, datos);
    return data;
};

export const cancelar = async (id_flete: number) => {
    const { data } = await api.delete<{ mensaje: string }>(`${BASE}/${id_flete}`);
    return data;
};
