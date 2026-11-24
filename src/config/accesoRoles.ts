// ============================================================================
// ACCESO POR ROL · qué módulos ve cada rol restringido
// ============================================================================
// Los roles que NO están aquí siguen con la regla de siempre (nivel del rol
// + rolMinimo/requiere de cada opción del menú).
//
// Los que SÍ están aquí solo ven las rutas de su lista, aunque su nivel les
// diera para más. Lo usan Sidebar (qué opciones se pintan) y RutaProtegida
// (a dónde puede entrar, aunque escriba la URL a mano).
//
// ⚠️ Las rutas deben ser las mismas de menu.ts.
// ============================================================================

export const RUTAS_POR_ROL: Record<number, string[]> = {
    // Coordinador de transporte Chiapas: solo tarifas del flete y sus motivos
    5: ["/costos-transporte"],
    // Coordinador de transporte Colima: preenfríos arrendados
    6: ["/produccion", "/recepciones", "/despachos", "/costos-transporte"],
    // Coordinador de transporte Tabasco: todo directo de finca
    7: ["/produccion", "/despachos", "/costos-transporte"],
};

/** ¿El rol tiene lista de rutas permitidas? */
export const rolRestringido = (idRole: number | undefined | null) =>
    RUTAS_POR_ROL[Number(idRole)] !== undefined;

/** ¿Ese rol puede entrar a esa ruta? Los roles sin lista pueden todo. */
export const rutaPermitida = (idRole: number | undefined | null, ruta: string) => {
    const lista = RUTAS_POR_ROL[Number(idRole)];
    if (!lista) return true;
    return lista.some((r) => ruta === r || ruta.startsWith(`${r}/`));
};

/** Primera pantalla del rol restringido (a donde cae al iniciar sesión). */
export const inicioDelRol = (idRole: number | undefined | null) =>
    RUTAS_POR_ROL[Number(idRole)]?.[0] ?? "/";

// ----------------------------------------------------------------------------
// PRODUCCIÓN · quién sube la producción del día
// ----------------------------------------------------------------------------
// Los coordinadores de transporte NO importan el Excel: solo asignan
// preenfrío (o la dejan sin preenfrío para despacho directo).
// El backend aplica la misma regla (produccionImportacion.route.js).

export const ROLES_SIN_IMPORTAR = [5, 6, 7];

export const puedeImportarProduccion = (idRole: number | undefined | null) =>
    !ROLES_SIN_IMPORTAR.includes(Number(idRole));
