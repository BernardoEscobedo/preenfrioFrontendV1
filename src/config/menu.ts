import type { LucideIcon } from "lucide-react";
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
import { ROLES, puedeTarifas } from "./permissions";
import type { Rol } from "./permissions";
import type { Usuario } from "../types/auth";

// ============================================================================
// MENÚ LATERAL
// ============================================================================
// Una sola fuente para el menú Y para las rutas: App.tsx genera las rutas a
// partir de esta lista.
//
//   rolMinimo  nivel mínimo (1 admin · 2 coordinador · 3 supervisor · 4 operativo)
//   requiere   condición extra (por ejemplo, acceso a tarifas). Si viene,
//              también se debe cumplir.
//
// La ruta debe ser IDÉNTICA a la llave de MODULOS en App.tsx; si no, la
// pantalla sale "en construcción".
//
// Ocultar la opción es solo comodidad; quien protege de verdad es el backend.
// ============================================================================

export interface SubItemMenu {
    etiqueta: string;
    ruta: string;
    rolMinimo: Rol;
    requiere?: (usuario: Usuario | null) => boolean;
}

export interface ItemMenu extends SubItemMenu {
    icono: LucideIcon;
    hijos?: SubItemMenu[];
}

export const MENU: ItemMenu[] = [
    { etiqueta: "Inicio", ruta: "/", icono: Home, rolMinimo: ROLES.OPERATIVO },
    { etiqueta: "Producción", ruta: "/produccion", icono: Factory, rolMinimo: ROLES.OPERATIVO },
    { etiqueta: "Recepciones", ruta: "/recepciones", icono: Truck, rolMinimo: ROLES.OPERATIVO },
    { etiqueta: "Bloques y pulpeos", ruta: "/pulpeos", icono: Thermometer, rolMinimo: ROLES.OPERATIVO },
    { etiqueta: "Procesos en cámara", ruta: "/cola", icono: ListOrdered, rolMinimo: ROLES.OPERATIVO },
    { etiqueta: "Movimientos", ruta: "/movimientos", icono: ArrowLeftRight, rolMinimo: ROLES.OPERATIVO },
    { etiqueta: "Despachos", ruta: "/despachos", icono: PackageCheck, rolMinimo: ROLES.OPERATIVO },
    {
        etiqueta: "Costos de transporte",
        ruta: "/costos-transporte",
        icono: Receipt,
        rolMinimo: ROLES.COORDINADOR,
        requiere: (u) => puedeTarifas(u, "ver")
    },
    { etiqueta: "Mantenimientos", ruta: "/mantenimientos", icono: Wrench, rolMinimo: ROLES.OPERATIVO },
    {
        etiqueta: "Catálogos",
        ruta: "/catalogos",
        icono: Database,
        rolMinimo: ROLES.COORDINADOR,
        hijos: [
            { etiqueta: "Productores", ruta: "/catalogos/productores", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Fincas", ruta: "/catalogos/fincas", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "SKU", ruta: "/catalogos/sku", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Clientes / CEDIS", ruta: "/catalogos/cedis", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Transportes", ruta: "/catalogos/transportes", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Líneas fleteras", ruta: "/catalogos/lineas-fleteras", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Operadores", ruta: "/catalogos/operadores", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Tractocamiones", ruta: "/catalogos/tractocamiones", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Cajas refrigeradas", ruta: "/catalogos/cajas-refrigeradas", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Cámaras", ruta: "/catalogos/camaras", rolMinimo: ROLES.COORDINADOR },
            { etiqueta: "Empleados", ruta: "/catalogos/empleados", rolMinimo: ROLES.COORDINADOR },
            {
                etiqueta: "Rutas y tarifas",
                ruta: "/catalogos/tarifas",
                rolMinimo: ROLES.COORDINADOR,
                requiere: (u) => puedeTarifas(u, "ver")
            },
            {
                etiqueta: "Motivos de desviación",
                ruta: "/catalogos/motivos-desviacion",
                rolMinimo: ROLES.COORDINADOR,
                requiere: (u) => puedeTarifas(u, "ver")
            }
        ]
    },
    { etiqueta: "Usuarios", ruta: "/usuarios", icono: Users, rolMinimo: ROLES.ADMIN },
    { etiqueta: "Bajas e historial", ruta: "/bajas", icono: History, rolMinimo: ROLES.ADMIN }
];

/** Todas las rutas navegables (los grupos no son página: sus hijos sí). */
export const RUTAS_MENU: SubItemMenu[] = MENU.flatMap((item) => (item.hijos ? item.hijos : [item]));
