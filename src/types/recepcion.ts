// ============================================================================
// TIPOS · RECEPCIONES
// ============================================================================
// Los SUM y COUNT de PostgreSQL llegan como texto: siempre se pasan por
// Number() antes de operar.
// ============================================================================

type Num = number | string;

export type EstadoRecepcion = "pendiente" | "no_llego" | "parcial" | "completa";
export type TipoCierre = "parcial" | "completa" | "no_llego";

/** Una línea esperada (lote + SKU + destino) de GET /recepciones/esperadas */
export interface LineaEsperada {
    id_produccion: number;
    semana: number;
    region: string | null;
    fecha_empaque: string;
    transito: number | null;
    fecha_entrega: string | null;
    comentarios: string | null;
    codigo_lote: string | null;
    codigo_finca: string;
    nombre_finca: string;
    codigo_productor: string;
    nombre_productor: string;
    codigo_sku: string;
    calidad_sku: string;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    id_camara: number;
    nombre_camara: string;
    cajas_esperadas: Num;
    tarimas_esperadas: Num;
    cajas_recibidas: Num;
    tarimas_recibidas: Num;
    cajas_pendientes: Num;
    tarimas_pendientes: Num;
    estado: number;
    // Confirmación
    id_cierre: number | null;
    fecha_hora_cierre: string | null;
    diferencia_cajas_cierre: Num | null;
    diferencia_tarimas_cierre: Num | null;
    alerta_estado: number | null;
    veces_no_llego: Num;
    ultimo_no_llego: string | null;
    recepciones: Num;
    estado_recepcion: EstadoRecepcion;
    // 1 planeada · 2 no planeada (llegó en recepción)
    origen?: number;
    id_produccion_origen?: number | null;
}

// ---- Evidencia de recepción (v3) ----

/** Foto ya subida: se manda al recibir */
export interface EvidenciaRef {
    token_carga: string;
    item_id: string;
}

/** 1 lo planeado · 2 lo no planeado */
export type GrupoEvidencia = 1 | 2;

export interface SolicitudEvidenciaRecepcion {
    id_lote: string;
    grupo: GrupoEvidencia;
    mime_type: string;
    tamano_bytes: number;
    nombre_original: string | null;
}

export interface SesionEvidenciaRecepcion {
    upload_url: string;
    token_carga: string;
    nombre_archivo: string;
    expira?: string;
}

/** Lo que se captura por línea al recibir un camión */
export interface CapturaLinea {
    id_produccion: number;
    cajas: number;
    tarimas: number;
    cierre: TipoCierre;
    observaciones?: string | null;
}

export interface RecepcionLotePayload {
    fecha_recepcion: string;
    hora_recepcion: string;
    temperatura: number | null;
    observaciones: string | null;
    lineas: CapturaLinea[];
    /** 4 fotos obligatorias (el backend rechaza sin ellas) */
    evidencias?: EvidenciaRef[];
}

export interface ResultadoLinea {
    id_produccion: number;
    codigo_lote: string | null;
    codigo_sku: string;
    cierre: TipoCierre;
    recibido_ahora: { cajas: number; tarimas: number };
    entraron: number;
    en_cola: number;
    total: { cajas: number; tarimas: number };
    plan: { cajas: number; tarimas: number };
    diferencia: { cajas: number; tarimas: number } | null;
    alerta: boolean;
}

export interface RespuestaLote {
    mensaje: string;
    alertas: number;
    avisos: string[];
    lineas: ResultadoLinea[];
}

// ---- Recepción no planeada (otra calidad o más cajas) ----

export interface SkuNoPlaneado {
    id_sku: number;
    codigo_sku: string;
    calidad: string;
    turno: number;
    /** Lote que le tocaría con su turno (fn_generar_lote) */
    lote_sugerido: string;
}

export interface CatalogosNoPlaneada {
    skus: SkuNoPlaneado[];
    cedis: { id_cc: number; cliente: string; cedis: string; acronimo: string }[];
}

export interface LineaNoPlaneada {
    id_sku: number;
    id_cc: number;
    cajas: number;
    tarimas: number;
    codigo_lote: string;
}

export interface RecepcionNoPlaneadaPayload {
    id_produccion_origen: number;
    fecha_recepcion: string;
    hora_recepcion: string;
    id_camara: number | null;
    temperatura: number | null;
    motivo: string;
    lineas: LineaNoPlaneada[];
    /** 4 fotos MÁS de lo no planeado */
    evidencias?: EvidenciaRef[];
}

export interface RespuestaNoPlaneada {
    mensaje: string;
    alertas: number;
    avisos: string[];
    lineas: { id_produccion: number; codigo_lote: string; codigo_sku: string; cajas: number; tarimas: number }[];
}

/** Alerta de diferencia o "no llegó" para el coordinador */
export interface AlertaRecepcion {
    id_cierre: number;
    id_produccion: number;
    tipo_cierre: 1 | 2;
    tipo_alerta: "DIFERENCIA" | "NO_LLEGO";
    fecha_cierre: string;
    cajas_planeadas: Num;
    tarimas_planeadas: Num;
    cajas_recibidas: Num;
    tarimas_recibidas: Num;
    diferencia_cajas: Num;
    diferencia_tarimas: Num;
    observaciones: string | null;
    fecha_hora: string;
    vigente: boolean;
    motivo_reapertura: string | null;
    alerta_estado: 1 | 2;
    alerta_comentario: string | null;
    alerta_fecha_atencion: string | null;
    codigo_lote: string | null;
    semana: number;
    fecha_empaque: string;
    region: string | null;
    codigo_finca: string;
    nombre_finca: string;
    codigo_productor: string;
    nombre_productor: string;
    codigo_sku: string;
    calidad_sku: string;
    cliente: string;
    cedis: string;
    acronimo_cc: string;
    nombre_camara: string | null;
    usuario_registro: string | null;
    nombre_registro: string | null;
    apellidos_registro: string | null;
    usuario_atencion: string | null;
    nombre_atencion: string | null;
    apellidos_atencion: string | null;
}

export interface ResumenAlertas {
    pendientes: Num;
    diferencias: Num;
    no_llego: Num;
}
