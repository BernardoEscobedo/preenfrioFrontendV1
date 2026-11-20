// ============================================================================
// TIPOS · MOTIVOS DE DESVIACIÓN
// ============================================================================
// Nivel 1 lo fija el sistema (clave fuera_presupuesto / no_planeado).
// Nivel 2 cuelga de nivel 1 y nivel 3 de nivel 2 (padres = motivos_relacion).

export interface Motivo {
    id_motivo: number;
    nivel: 1 | 2 | 3;
    nombre: string;
    clave: string | null;
    estado: number;
    usos: number;
    padres: number[];
    hijos: number;
}

export interface RespuestaMotivos {
    motivos: Motivo[];
    puede_editar: boolean;
}

export interface DatosMotivo {
    nivel?: 2 | 3;
    nombre: string;
    padres: number[];
}

export interface RespuestaMotivo {
    mensaje: string;
    id_motivo?: number;
    avisos?: string[];
}
