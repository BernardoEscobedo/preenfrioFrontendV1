import api from "../api/axios";
import type { DatosMotivo, RespuestaMotivo, RespuestaMotivos } from "../types/motivo";

// ============================================================================
// MOTIVOS DE DESVIACIÓN
// ============================================================================
//   GET    /motivos-desviacion
//   POST   /motivos-desviacion              { nivel, nombre, padres }
//   PUT    /motivos-desviacion/:id          { nombre, padres }
//   PUT    /motivos-desviacion/:id/hijos    { hijos }  enlazar existentes
//   PATCH  /motivos-desviacion/:id/estado   { estado }
//   DELETE /motivos-desviacion/:id
// ============================================================================

const BASE = "/motivos-desviacion";

export const getMotivos = async (): Promise<RespuestaMotivos> => {
    const { data } = await api.get<RespuestaMotivos>(BASE);
    return { motivos: Array.isArray(data?.motivos) ? data.motivos : [], puede_editar: Boolean(data?.puede_editar) };
};

export const crear = async (datos: DatosMotivo) => (await api.post<RespuestaMotivo>(BASE, datos)).data;

export const actualizar = async (id: number, datos: DatosMotivo) => (await api.put<RespuestaMotivo>(`${BASE}/${id}`, datos)).data;

export const enlazarHijos = async (id: number, hijos: number[]) =>
    (await api.put<RespuestaMotivo>(`${BASE}/${id}/hijos`, { hijos })).data;

export const cambiarEstado = async (id: number, estado: 0 | 1) =>
    (await api.patch<RespuestaMotivo>(`${BASE}/${id}/estado`, { estado })).data;

export const eliminar = async (id: number) => (await api.delete<RespuestaMotivo>(`${BASE}/${id}`)).data;
