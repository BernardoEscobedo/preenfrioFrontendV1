// ============================================================================
// TIPOS · COSTOS DE TRANSPORTE
// ============================================================================
// El id_flete es la OC. Montos y conteos de PostgreSQL llegan como texto.
// Tipos: 1 con fruta · 2 vacío · 3 materiales · 4 viaje adicional (LOCAL)
// Estados: 0 cancelado · 1 capturado · 2 por autorizar · 3 autorizado ·
//          4 rechazado · requiere_revision = 1 → el despacho cambió
// ============================================================================

type Num = number | string;

export interface CatalogosCosto {
    lineas_fleteras: { id_linea_fletera: number; razon_social: string }[];
    conceptos: { id_concepto: number; nombre: string }[];
    motivos: { id_motivo: number; nivel: number; nombre: string }[];
    relaciones: { id_padre: number; id_hijo: number }[];
    id_motivo_fuera_presupuesto: number | null;
    id_motivo_no_planeado: number | null;
    zonas: { id_zona: number; nombre: string }[];
    cedis: { id_cc: number; cliente: string; cedis: string; acronimo: string }[];
    zona_fija: number | null;
    puede_editar: boolean;
}

/** Despacho cerrado sin costo capturado */
export interface DespachoPendiente {
    id_despacho: number;
    folio_despacho: Num;
    fecha_despacho: string;
    hora_salida: string | null;
    id_cc: number;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    cantidad_tarimas: Num;
    cantidad_cajas: Num;
    cita: string | null;
    orden_venta: string | null;
    fecha_cita: string | null;
    id_linea_fletera: number | null;
    razon_social: string | null;
    tipo_unidad: number | null;
    zonas: number;
    id_zona: number;
    zona: string | null;
    id_tarifa: number | null;
    tarifa: Num | null;
    oc_borrador: string | null;
}

export interface ConceptoCosto {
    id_concepto: number;
    nombre?: string;
    monto: Num;
    comentario: string | null;
}

export interface AdicionalCosto {
    id_flete: number;
    id_linea_fletera: number;
    razon_social: string;
    tipo_unidad: number | null;
    monto_viaje: Num;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    justificacion: string | null;
    estado: number;
}

/** Flete capturado (vw_fletes + cita del despacho + detalle) */
export interface FleteCosto {
    id_flete: number;
    tipo: number;
    tipo_texto: string;
    id_despacho: number | null;
    folio_despacho: Num | null;
    cantidad_tarimas: Num | null;
    cantidad_cajas: Num | null;
    id_zona: number;
    zona_texto: string | null;
    id_cc: number | null;
    cliente: string | null;
    cedis: string | null;
    acronimo_cc: string | null;
    id_linea_fletera: number;
    razon_social: string;
    tipo_unidad: number | null;
    fecha_txt: string;
    presupuesto: Num | null;
    monto_viaje: Num;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    motivo_n2: string | null;
    motivo_n3: string | null;
    justificacion: string | null;
    estado: number;
    estado_texto: string;
    requiere_revision: number;
    comentario_gerente: string | null;
    monto_conceptos: Num;
    costo_adicionales: Num;
    costo_total: Num;
    cita: string | null;
    orden_venta: string | null;
    fecha_cita_txt: string | null;
    conceptos: ConceptoCosto[];
    adicionales: AdicionalCosto[];
}

export interface ResumenCosto {
    por_autorizar: number;
    rechazados: number;
    por_revisar: number;
    autorizados: number;
}

export interface DatosViajeNoPlaneado {
    tipo: 2 | 3;
    id_zona: number;
    id_cc: number | null;
    id_linea_fletera: number;
    tipo_unidad: number;
    fecha: string;
}

export interface DatosCosto {
    monto_viaje: number;
    id_motivo_n2: number | null;
    id_motivo_n3: number | null;
    justificacion: string | null;
    conceptos: { id_concepto: number; monto: number; comentario: string | null }[];
    adicionales: {
        id_flete: number | null;
        id_linea_fletera: number;
        tipo_unidad: number;
        monto_viaje: number;
        id_motivo_n2: number | null;
        id_motivo_n3: number | null;
        justificacion: string | null;
    }[];
    viaje?: DatosViajeNoPlaneado | null;
    cita?: string | null;
    orden_venta?: string | null;
}

export interface RespuestaCosto {
    mensaje: string;
    id_flete?: number;
    avisos?: string[];
}
