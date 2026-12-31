import api from "../api/axios";
import type {
    AlertaRecepcion,
    CatalogosNoPlaneada,
    LineaEsperada,
    RecepcionLotePayload,
    RecepcionNoPlaneadaPayload,
    RespuestaLote,
    RespuestaNoPlaneada,
    ResumenAlertas,
    SesionEvidenciaRecepcion,
    SolicitudEvidenciaRecepcion
} from "../types/recepcion";

// ============================================================================
// RECEPCIONES · endpoints
// ============================================================================
// GET    /recepciones/esperadas               ?todas=1 ?semana ?id_camara
// POST   /recepciones/lote                    recibir un camión (con 4 fotos)
// POST   /recepciones/evidencias/sesion       una sesión de carga por foto
// GET    /recepciones/no-planeada/catalogos/:id  SKUs con lote sugerido y CEDIS
// POST   /recepciones/no-planeada             otra calidad o más cajas (4 fotos más)
// GET    /recepciones/alertas                 ?estado=1|2
// GET    /recepciones/alertas/resumen         contador
// PATCH  /recepciones/alertas/:id/atender     { comentario }
// PATCH  /recepciones/cierres/:id/reabrir     { motivo }
// ============================================================================

export const getEsperadas = async (filtros: { todas?: boolean; semana?: number | null } = {}) => {
    const params: Record<string, string | number> = {};
    if (filtros.todas) params.todas = 1;
    if (filtros.semana) params.semana = filtros.semana;
    const { data } = await api.get<LineaEsperada[]>("/recepciones/esperadas", { params });
    return Array.isArray(data) ? data : [];
};

export const recibirLote = async (payload: RecepcionLotePayload) => {
    const { data } = await api.post<RespuestaLote>("/recepciones/lote", payload);
    return data;
};

/** Sesión de carga de UNA foto de evidencia de recepción */
export const sesionEvidencia = async (solicitud: SolicitudEvidenciaRecepcion) => {
    const { data } = await api.post<SesionEvidenciaRecepcion>("/recepciones/evidencias/sesion", solicitud);
    return data;
};

export const getCatalogosNoPlaneada = async (id_produccion: number) => {
    const { data } = await api.get<CatalogosNoPlaneada>(`/recepciones/no-planeada/catalogos/${id_produccion}`);
    return { skus: data?.skus ?? [], cedis: data?.cedis ?? [] };
};

export const recibirNoPlaneado = async (payload: RecepcionNoPlaneadaPayload) => {
    const { data } = await api.post<RespuestaNoPlaneada>("/recepciones/no-planeada", payload);
    return data;
};

export const getAlertas = async (estado: 1 | 2 | null) => {
    const { data } = await api.get<AlertaRecepcion[]>("/recepciones/alertas", {
        params: estado ? { estado } : undefined
    });
    return Array.isArray(data) ? data : [];
};

export const getResumenAlertas = async () => {
    const { data } = await api.get<ResumenAlertas>("/recepciones/alertas/resumen");
    return data;
};

export const atenderAlerta = async (id_cierre: number, comentario: string) => {
    const { data } = await api.patch<{ mensaje: string }>(`/recepciones/alertas/${id_cierre}/atender`, { comentario });
    return data;
};

export const reabrirLinea = async (id_cierre: number, motivo: string) => {
    const { data } = await api.patch<{ mensaje: string }>(`/recepciones/cierres/${id_cierre}/reabrir`, { motivo });
    return data;
};
