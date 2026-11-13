import type { Usuario } from "../types/auth";

// ============================================================================
// ROLES · réplica de la tabla roles (backend: jwt.middleware.js)
// ============================================================================
// Los permisos se deciden por NIVEL, no por el id del rol:
//   nivel 1 Admin ⊂ 2 Coordinador ⊂ 3 Supervisor ⊂ 4 Operativo
// Menor nivel = más privilegios.
//
// Cada rol además declara:
//   soloLectura  ve, pero no registra ni modifica (analista)
//   region       Chiapas / Colima / Tabasco (null = todas)
//   tarifas      null · "ver" · "capturar" · "autorizar"
//
// ⚠️ Solo decide QUÉ SE MUESTRA. La seguridad real está en el backend, que
// lee estos mismos datos de la tabla roles.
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

/** Mismo contenido que la tabla roles (Preenfrio_roles_v2.sql). */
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

const definicion = (usuario: Usuario | null) => (usuario ? DEFINICION_ROL[Number(usuario.id_role)] ?? null : null);

/** Nivel del usuario (4 si el rol no está en la tabla). */
export const nivelDe = (usuario: Usuario | null): number => definicion(usuario)?.nivel ?? 4;

/** ¿El usuario tiene al menos el nivel indicado? (para VER módulos y páginas) */
export const tieneRol = (usuario: Usuario | null, rolMinimo: Rol): boolean =>
    usuario !== null && nivelDe(usuario) <= rolMinimo;

/** ¿El rol es de solo lectura? */
export const esSoloLectura = (usuario: Usuario | null): boolean => Boolean(definicion(usuario)?.soloLectura);

/**
 * ¿Puede HACER algo que exige ese nivel? Igual que tieneRol, pero un rol de
 * solo lectura nunca puede. Úsalo para mostrar botones de crear/editar/borrar.
 */
export const puede = (usuario: Usuario | null, rolMinimo: Rol): boolean =>
    tieneRol(usuario, rolMinimo) && !esSoloLectura(usuario);

const ORDEN_TARIFAS = { ver: 1, capturar: 2, autorizar: 3 } as const;

/** Acceso a tarifas logísticas: "ver" · "capturar" · "autorizar". */
export const puedeTarifas = (usuario: Usuario | null, minimo: Exclude<PermisoTarifas, null>): boolean => {
    const propio = definicion(usuario)?.tarifas;
    return Boolean(propio) && ORDEN_TARIFAS[propio as keyof typeof ORDEN_TARIFAS] >= ORDEN_TARIFAS[minimo];
};

/** Región del usuario (null = todas). */
export const regionDe = (usuario: Usuario | null) => definicion(usuario)?.region ?? null;
