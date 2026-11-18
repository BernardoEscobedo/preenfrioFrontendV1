// ============================================================================
// TIPOS · ZONAS (CHIAPAS / COLIMA / TABASCO)
// ============================================================================
// Catálogo al que se enlazan fincas, cámaras y empleados. La zona del
// empleado decide qué ve su usuario.
// ============================================================================

export interface Zona {
    id_zona: number;
    nombre: string;     // CHIAPAS · COLIMA · TABASCO
    clave: string;      // CHI · COL · TAB
    estado: number;
}

/** "CHIAPAS" → "Chiapas" */
export const nombreZona = (nombre: string | null | undefined) =>
    nombre ? nombre.charAt(0) + nombre.slice(1).toLowerCase() : "Sin zona";
