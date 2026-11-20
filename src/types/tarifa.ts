// ============================================================================
// TIPOS · RUTAS Y TARIFAS
// ============================================================================
// Ruta = zona de origen → CEDIS cliente, tarifada por tipo de unidad
// (1 Sencillo · 2 Caja full). Cada ruta y unidad guarda su historial de
// tarifas por vigencia. Fechas 'AAAA-MM-DD'; montos llegan como texto.

export type SituacionTarifa = "vigente" | "programada" | "vencida";
export type TipoUnidad = 1 | 2;

export const UNIDADES: Record<TipoUnidad, string> = { 1: "Sencillo", 2: "Caja full" };

export interface Tarifa {
    id_tarifa: number;
    id_zona: number;
    zona: string;
    id_cc: number;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    tipo_unidad: TipoUnidad;
    monto: number | string;
    vigente_desde: string;
    vigente_hasta: string | null;
    observaciones: string | null;
    id_usuario: number | null;
    usuario: string | null;
    fecha_registro: string;
    usos: number;
    situacion: SituacionTarifa;
}

export interface CatalogosTarifas {
    zonas: { id_zona: number; nombre: string }[];
    cedis: { id_cc: number; cliente: string; cedis: string; acronimo: string }[];
    zona_fija: number | null;
    puede_editar: boolean;
}

/** Ruta con producción reciente y SIN ninguna tarifa vigente. */
export interface RutaSinTarifa {
    id_zona: number;
    zona: string;
    id_cc: number;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    lineas: number;
    ultimo_empaque: string;
}

export interface DatosTarifa {
    id_zona: number;
    id_cc: number;
    tipo_unidad: TipoUnidad;
    monto: number;
    vigente_desde: string;
    vigente_hasta: string | null;
    observaciones: string | null;
}

export interface RespuestaTarifa {
    mensaje: string;
    id_tarifa?: number;
    avisos?: string[];
}
