import api from "../api/axios";
import type { Zona } from "../types/zona";

// ============================================================================
// ZONAS · GET /zonas (combos de empleados y cámaras)
// ============================================================================

let cache: Zona[] | null = null;

export const getZonas = async (): Promise<Zona[]> => {
    if (cache) return cache;
    const { data } = await api.get<Zona[]>("/zonas");
    cache = Array.isArray(data) ? data : [];
    return cache;
};
