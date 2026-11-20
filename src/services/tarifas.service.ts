import api from "../api/axios";
import type { CatalogosTarifas, DatosTarifa, RespuestaTarifa, RutaSinTarifa, Tarifa } from "../types/tarifa";

// ============================================================================
// RUTAS Y TARIFAS
// ============================================================================
//   GET    /tarifas/catalogos
//   GET    /tarifas?id_zona&buscar
//   GET    /tarifas/sin-tarifa?id_zona
//   POST   /tarifas                (zona + CEDIS + tipo de unidad)
//   PUT    /tarifas/:id            (monto, vigencia, observaciones)
//   PATCH  /tarifas/:id/terminar   { vigente_hasta }
//   DELETE /tarifas/:id
// ============================================================================

const BASE = "/tarifas";

const filtros = (id_zona: number | null) => (id_zona ? { id_zona } : undefined);

export const getCatalogos = async (): Promise<CatalogosTarifas> => {
    const { data } = await api.get<CatalogosTarifas>(`${BASE}/catalogos`);
    return data;
};

export const getTarifas = async (id_zona: number | null): Promise<Tarifa[]> => {
    const { data } = await api.get<Tarifa[]>(BASE, { params: filtros(id_zona) });
    return Array.isArray(data) ? data : [];
};

export const getSinTarifa = async (id_zona: number | null): Promise<RutaSinTarifa[]> => {
    const { data } = await api.get<RutaSinTarifa[]>(`${BASE}/sin-tarifa`, { params: filtros(id_zona) });
    return Array.isArray(data) ? data : [];
};

export const crear = async (datos: DatosTarifa) => {
    const { data } = await api.post<RespuestaTarifa>(BASE, datos);
    return data;
};

export const corregir = async (id: number, datos: Omit<DatosTarifa, "id_zona" | "id_cc" | "tipo_unidad">) => {
    const { data } = await api.put<RespuestaTarifa>(`${BASE}/${id}`, datos);
    return data;
};

export const terminar = async (id: number, vigente_hasta: string) => {
    const { data } = await api.patch<RespuestaTarifa>(`${BASE}/${id}/terminar`, { vigente_hasta });
    return data;
};

export const eliminar = async (id: number) => {
    const { data } = await api.delete<RespuestaTarifa>(`${BASE}/${id}`);
    return data;
};
