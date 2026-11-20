// ============================================================================
// TIPOS · FLETE PLANEADO (BORRADOR) COLIMA
// ============================================================================
// El id_flete es la OC. Los montos llegan de PostgreSQL como texto (numeric).
// tipo_unidad: 1 Sencillo · 2 Caja full.
// Viajes adicionales (LOCAL, etc.): fletes tipo 4 con su propia OC, sin
// tarifa y siempre desviación "no planeado".

export interface CatalogosFlete {
    lineas_fleteras: { id_linea_fletera: number; razon_social: string }[];
    conceptos: { id_concepto: number; nombre: string }[];
    motivos: { id_motivo: number; nivel: number; nombre: string }[];
    relaciones: { id_padre: number; id_hijo: number }[];
    id_motivo_fuera_presupuesto: number | null;
    id_motivo_no_planeado: number | null;
}

export interface Tarifa {
    id_tarifa: number;
    monto: number | string;
    tipo_unidad: number;
}

/** Línea de producción de Colima sin flete planeado. */
export interface LineaFlete {
    id_produccion: number;
    semana: number;
    codigo_lote: string | null;
    fecha_empaque: string;
    fecha_entrega: string | null;
    cajas_procesadas: number;
    estiba_pallets: number;
    id_cc: number;
    codigo_finca: string;
    nombre_finca: string;
    codigo_productor: string;
    nombre_productor: string;
    codigo_sku: string;
    calidad_sku: string;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    id_camara: number | null;
    nombre_camara: string | null;
}

export interface ConceptoFlete {
    id_concepto: number;
    nombre?: string;
    monto: number | string;
    comentario: string | null;
}

export interface ViajeAdicional {
    id_flete: number;
    id_linea_fletera: number;
    razon_social: string;
    tipo_unidad: number | null;
    monto_viaje: number | string;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    justificacion: string | null;
}

export interface LineaEnBorrador {
    id_produccion: number;
    codigo_lote: string | null;
    fecha_empaque: string;
    nombre_finca: string;
    codigo_finca: string;
    codigo_sku: string;
    calidad_sku: string;
    cajas_procesadas: number;
    estiba_pallets: number;
    nombre_camara: string | null;
}

export interface FleteBorrador {
    id_flete: number;
    fecha: string;
    id_cc: number;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    id_linea_fletera: number;
    razon_social: string;
    tipo_unidad: number | null;
    id_tarifa: number | null;
    presupuesto: number | string | null;
    monto_viaje: number | string;
    desviacion: number | string | null;
    id_motivo_n1: number | null;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    justificacion: string | null;
    conceptos: ConceptoFlete[];
    adicionales: ViajeAdicional[];
    lineas: LineaEnBorrador[];
}

export interface DatosAdicional {
    id_flete: number | null;
    id_linea_fletera: number;
    tipo_unidad: number;
    monto_viaje: number;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    justificacion: string | null;
}

export interface DatosFlete {
    ids: number[];
    id_linea_fletera: number;
    tipo_unidad: number;
    fecha: string;
    monto_viaje: number;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    justificacion: string | null;
    conceptos: { id_concepto: number; monto: number; comentario: string | null }[];
    adicionales: DatosAdicional[];
}

export interface RespuestaFlete {
    mensaje: string;
    id_flete: number;
    presupuesto: number | string | null;
    desviacion: number | string | null;
    avisos: string[];
}
