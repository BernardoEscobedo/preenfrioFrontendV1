import type { Usuario } from "../types/auth";

// ============================================================================
// PERMISOS
// ============================================================================
// v3 · PERMISOS POR USUARIO
//   Lo que cada quien ve y hace ya no sale del rol: el administrador lo
//   asigna a mano (Usuarios › Permisos). En las pantallas se pregunta con:
//
//     const { puedeHacer, esAdmin } = useAuth();
//     puedeHacer("despachos.despachar")
//
//   El ROL queda solo como PUESTO (nombre para mostrar).
//
// TRANSICIÓN: tieneRol, puede, puedeTarifas y regionDe siguen respondiendo
// por rol para los botones de las pantallas que todavía no se migran. El
// backend ya decide por permiso en las rutas migradas.
//
// ⚠️ Solo decide QUÉ SE MUESTRA. La seguridad real está en el backend.
// ============================================================================

/** Niveles. Se conserva el nombre ROLES por compatibilidad con el código. */
export const ROLES = {
    ADMIN: 1,
    COORDINADOR: 2,
    SUPERVISOR: 3,
    OPERATIVO: 4
} as const;

export type Rol = (typeof ROLES)[keyof typeof ROLES];

export type PermisoTarifas = "ver" | "capturar" | "autorizar" | null;

interface DefinicionRol {
    nombre: string;
    nivel: Rol;
    soloLectura: boolean;
    region: "Chiapas" | "Colima" | "Tabasco" | null;
    tarifas: PermisoTarifas;
}

/** Puestos (tabla roles). Solo para mostrar y para pantallas sin migrar. */
export const DEFINICION_ROL: Record<number, DefinicionRol> = {
    1: { nombre: "Administrador", nivel: 1, soloLectura: false, region: null, tarifas: "autorizar" },
    2: { nombre: "Coordinador de preenfríos", nivel: 2, soloLectura: false, region: "Chiapas", tarifas: null },
    3: { nombre: "Supervisor", nivel: 3, soloLectura: false, region: null, tarifas: null },
    4: { nombre: "Operativo", nivel: 4, soloLectura: false, region: null, tarifas: null },
    5: { nombre: "Coordinador de transporte Chiapas", nivel: 2, soloLectura: false, region: "Chiapas", tarifas: "capturar" },
    6: { nombre: "Coordinador de transporte Colima", nivel: 2, soloLectura: false, region: "Colima", tarifas: "capturar" },
    7: { nombre: "Coordinador de transporte Tabasco", nivel: 2, soloLectura: false, region: "Tabasco", tarifas: "capturar" },
    8: { nombre: "Gerente de logística", nivel: 2, soloLectura: false, region: null, tarifas: "autorizar" },
    9: { nombre: "Analista de logística", nivel: 2, soloLectura: true, region: null, tarifas: "ver" }
};

/** Nombres para mostrar (badge del usuario, combos). */
export const NOMBRE_ROL: Record<number, string> = Object.fromEntries(
    Object.entries(DEFINICION_ROL).map(([id, d]) => [id, d.nombre])
);

// ----------------------------------------------------------------------------
// Permisos por usuario (nuevo)
// ----------------------------------------------------------------------------
export interface AccesoUsuario {
    es_admin: boolean;
    permisos: Set<string>;
    zonas: number[];
    camaras: number[];
}

export const ACCESO_VACIO: AccesoUsuario = { es_admin: false, permisos: new Set(), zonas: [], camaras: [] };

/** ¿Tiene la clave? (el admin siempre). Varias claves = al menos una. */
export const tienePermiso = (acceso: AccesoUsuario | null, ...claves: string[]): boolean =>
    Boolean(acceso && (acceso.es_admin || claves.some((c) => acceso.permisos.has(c))));

// ----------------------------------------------------------------------------
// Por rol (TRANSICIÓN: pantallas que todavía no se migran)
// ----------------------------------------------------------------------------
const definicion = (usuario: Usuario | null) => (usuario ? DEFINICION_ROL[Number(usuario.id_role)] ?? null : null);

/** Nivel del usuario (4 si el rol no está en la tabla). */
export const nivelDe = (usuario: Usuario | null): number => definicion(usuario)?.nivel ?? 4;

/** ¿El usuario tiene al menos el nivel indicado? */
export const tieneRol = (usuario: Usuario | null, rolMinimo: Rol): boolean => usuario !== null && nivelDe(usuario) <= rolMinimo;

/** ¿El rol es de solo lectura? */
export const esSoloLectura = (usuario: Usuario | null): boolean => Boolean(definicion(usuario)?.soloLectura);

/** ¿Puede HACER algo que exige ese nivel? */
export const puede = (usuario: Usuario | null, rolMinimo: Rol): boolean => tieneRol(usuario, rolMinimo) && !esSoloLectura(usuario);

const ORDEN_TARIFAS = { ver: 1, capturar: 2, autorizar: 3 } as const;

/** Acceso a tarifas logísticas: "ver" · "capturar" · "autorizar". */
export const puedeTarifas = (usuario: Usuario | null, minimo: Exclude<PermisoTarifas, null>): boolean => {
    const propio = definicion(usuario)?.tarifas;
    return Boolean(propio) && ORDEN_TARIFAS[propio as keyof typeof ORDEN_TARIFAS] >= ORDEN_TARIFAS[minimo];
};

/** Región del usuario (null = todas). */
export const regionDe = (usuario: Usuario | null) => definicion(usuario)?.region ?? null;

// Se conservan aquí para los archivos que los importan desde permissions
export { RUTAS_POR_ROL, rolRestringido, rutaPermitida, inicioDelRol, ROLES_SIN_IMPORTAR, puedeImportarProduccion } from "./accesoRoles";
