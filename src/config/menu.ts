import type { LucideIcon } from "lucide-react";
import { FEATURES } from "./features";
import {
    ArrowLeftRight,
    Database,
    Factory,
    History,
    Home,
    ListOrdered,
    PackageCheck,
    Receipt,
    Thermometer,
    Truck,
    Users,
    Wrench
} from "lucide-react";

// ============================================================================
// MENÚ LATERAL
// ============================================================================
// Una sola fuente para el menú Y para las rutas: App.tsx genera las rutas a
// partir de esta lista.
//
//   permiso   clave 'modulo.ver' que necesita para VER la pantalla
//             (Usuarios › Permisos). null = solo administrador.
//
// La ruta debe ser IDÉNTICA a la llave de MODULOS en App.tsx; si no, la
// pantalla sale "en construcción".
//
// Las opciones de Costos Logísticos solo se incluyen si el módulo está activo.
// La seguridad de las operaciones sigue siendo responsabilidad del backend.
// ============================================================================

export interface SubItemMenu {
    etiqueta: string;
    ruta: string;
    /** null = solo administrador */
    permiso: string | null;
}

export interface ItemMenu extends SubItemMenu {
    icono: LucideIcon;
    hijos?: SubItemMenu[];
}

export const MENU: ItemMenu[] = [
    { etiqueta: "Inicio", ruta: "/", icono: Home, permiso: "inicio.ver" },
    { etiqueta: "Producción", ruta: "/produccion", icono: Factory, permiso: "produccion.ver" },
    { etiqueta: "Recepciones", ruta: "/recepciones", icono: Truck, permiso: "recepciones.ver" },
    { etiqueta: "Procesos en cámara", ruta: "/cola", icono: ListOrdered, permiso: "cola.ver" },
    { etiqueta: "Bloques y pulpeos", ruta: "/pulpeos", icono: Thermometer, permiso: "pulpeos.ver" },
    { etiqueta: "Movimientos", ruta: "/movimientos", icono: ArrowLeftRight, permiso: "movimientos.ver" },
    { etiqueta: "Despachos", ruta: "/despachos", icono: PackageCheck, permiso: "despachos.ver" },

    // Costos Logísticos: menú disponible solo cuando el módulo está habilitado.
    ...(FEATURES.COSTOS_LOGISTICOS ? [
        { etiqueta: "Costos de transporte", ruta: "/costos-transporte", icono: Receipt, permiso: "costos.ver" }
    ] : []),

    { etiqueta: "Mantenimientos", ruta: "/mantenimientos", icono: Wrench, permiso: "mantenimientos.ver" },
    {
        etiqueta: "Catálogos",
        ruta: "/catalogos",
        icono: Database,
        permiso: "",
        hijos: [
            { etiqueta: "Productores", ruta: "/catalogos/productores", permiso: "cat_productores.ver" },
            { etiqueta: "Fincas", ruta: "/catalogos/fincas", permiso: "cat_fincas.ver" },
            { etiqueta: "SKU", ruta: "/catalogos/sku", permiso: "cat_sku.ver" },
            { etiqueta: "Clientes / CEDIS", ruta: "/catalogos/cedis", permiso: "cat_cedis.ver" },
            { etiqueta: "Transportes", ruta: "/catalogos/transportes", permiso: "cat_transportes.ver" },
            { etiqueta: "Líneas fleteras", ruta: "/catalogos/lineas-fleteras", permiso: "cat_lineas.ver" },
            { etiqueta: "Operadores", ruta: "/catalogos/operadores", permiso: "cat_operadores.ver" },
            { etiqueta: "Tractocamiones", ruta: "/catalogos/tractocamiones", permiso: "cat_tractos.ver" },
            { etiqueta: "Cajas refrigeradas", ruta: "/catalogos/cajas-refrigeradas", permiso: "cat_cajas.ver" },
            { etiqueta: "Cámaras", ruta: "/catalogos/camaras", permiso: "cat_camaras.ver" },
            { etiqueta: "Empleados", ruta: "/catalogos/empleados", permiso: "cat_empleados.ver" },

            // Catálogos exclusivos de Costos Logísticos.
            ...(FEATURES.COSTOS_LOGISTICOS ? [
                { etiqueta: "Rutas y tarifas", ruta: "/catalogos/tarifas", permiso: "cat_tarifas.ver" },
                { etiqueta: "Motivos de desviación", ruta: "/catalogos/motivos-desviacion", permiso: "cat_motivos.ver" }
            ] : [])
        ]
    },
    { etiqueta: "Usuarios", ruta: "/usuarios", icono: Users, permiso: null },
    { etiqueta: "Bajas e historial", ruta: "/bajas", icono: History, permiso: null }
];

/** Todas las rutas navegables (los grupos no son página: sus hijos sí). */
export const RUTAS_MENU: SubItemMenu[] = MENU.flatMap((item) => (item.hijos ? item.hijos : [item]));
