// ============================================================================
// ACCESO POR ROL · OBSOLETO (permisos por usuario)
// ============================================================================
// Las pantallas ya no se limitan por rol: se asignan por usuario en
// Usuarios › Permisos y las revisan RutaProtegida y Sidebar con los
// permisos de la sesión (AuthContext › puedeHacer).
//
// Se conservan estas funciones para no romper los archivos que todavía las
// importan; ya no restringen nada. Se borran al terminar la migración.
// ============================================================================

export const RUTAS_POR_ROL: Record<number, string[]> = {};

/** Obsoleto: ningún rol tiene lista de rutas. */
export const rolRestringido = (_idRole: number | undefined | null) => false;

/** Obsoleto: la ruta la decide el permiso del usuario. */
export const rutaPermitida = (_idRole: number | undefined | null, _ruta: string) => true;

/** Obsoleto: siempre al inicio; RutaProtegida lleva a la primera pantalla permitida. */
export const inicioDelRol = (_idRole: number | undefined | null) => "/";

// ----------------------------------------------------------------------------
// PRODUCCIÓN · quién importa el Excel
// ----------------------------------------------------------------------------
// TRANSICIÓN: se conserva por rol hasta migrar la pantalla de Producción al
// permiso "produccion.importar".
export const ROLES_SIN_IMPORTAR = [5, 6, 7];

export const puedeImportarProduccion = (idRole: number | undefined | null) => !ROLES_SIN_IMPORTAR.includes(Number(idRole));
