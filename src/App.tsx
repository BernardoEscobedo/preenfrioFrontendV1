import { Routes, Route, Navigate } from "react-router-dom";
import type { ReactElement } from "react";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import PaginaPendiente from "./pages/PaginaPendiente";
import SinAcceso from "./pages/SinAcceso";
import RutaProtegida from "./components/RutaProtegida";
import MainLayout from "./layouts/MainLayout";
import { RUTAS_MENU } from "./config/menu";
import Productores from "./pages/catalogos/Productores";
import Fincas from "./pages/catalogos/Fincas";
import SkuCatalogo from "./pages/catalogos/Sku";
import CedisCatalogo from "./pages/catalogos/Cedis";
import Transportes from "./pages/catalogos/Transportes";
import LineasFleteras from "./pages/catalogos/LineasFleteras";
import Operadores from "./pages/catalogos/Operadores";
import Tractocamiones from "./pages/catalogos/Tractocamiones";
import CajasRefrigeradas from "./pages/catalogos/CajasRefrigeradas";
import Empleados from "./pages/catalogos/Empleados";
import Camaras from "./pages/catalogos/Camaras";
import Tarifas from "./pages/catalogos/Tarifas";
import MotivosDesviacion from "./pages/catalogos/MotivosDesviacion";
import Usuarios from "./pages/Usuarios";
import Despachos from "./pages/Despachos";
import Produccion from "./pages/Produccion";
import Recepciones from "./pages/Recepciones";
import ColaCamara from "./pages/ColaCamara";
import Movimientos from "./pages/Movimientos";
import BloquesPulpeos from "./pages/BloquesPulpeos";
import Mantenimientos from "./pages/Mantenimientos";
import CostosTransporte from "./pages/CostosTransporte";
import { FEATURES } from "./config/features";

// ============================================================================
// RUTAS (permisos por usuario)
// ============================================================================
// Cada ruta exige el permiso "ver" de su módulo (config/menu.ts). Las de
// permiso null son solo del administrador. Sin ningún módulo → /sin-acceso.
//
// PARA AGREGAR UN MÓDULO NUEVO: una línea en MODULOS con su ruta (la misma
// de menu.ts) y su permiso en menu.ts. Lo que no esté aquí muestra
// "en construcción".
// ============================================================================

const MODULOS: Record<string, ReactElement> = {
    "/catalogos/productores": <Productores />,
    "/catalogos/fincas": <Fincas />,
    "/catalogos/sku": <SkuCatalogo />,
    "/catalogos/cedis": <CedisCatalogo />,
    "/catalogos/transportes": <Transportes />,
    "/catalogos/lineas-fleteras": <LineasFleteras />,
    "/catalogos/operadores": <Operadores />,
    "/catalogos/tractocamiones": <Tractocamiones />,
    "/catalogos/cajas-refrigeradas": <CajasRefrigeradas />,
    "/catalogos/empleados": <Empleados />,
    "/catalogos/camaras": <Camaras />,
    "/recepciones": <Recepciones />,
    "/cola": <ColaCamara />,
    "/pulpeos": <BloquesPulpeos />,
    "/movimientos": <Movimientos />,
    "/produccion": <Produccion />,
    "/despachos": <Despachos />,
    "/mantenimientos": <Mantenimientos />,
    "/usuarios": <Usuarios />,

    // Registrar las pantallas de Costos Logísticos solo si están habilitadas.
    ...(FEATURES.COSTOS_LOGISTICOS ? {
        "/costos-transporte": <CostosTransporte />,
        "/catalogos/tarifas": <Tarifas />,
        "/catalogos/motivos-desviacion": <MotivosDesviacion />
    } : {})
};

// RUTAS_MENU ya excluye los módulos deshabilitados en config/menu.ts.
const RUTAS = RUTAS_MENU.filter((r) => r.ruta !== "/");

export default function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />

            <Route element={<RutaProtegida />}>
                <Route element={<MainLayout />}>
                    <Route element={<RutaProtegida permiso="inicio.ver" />}>
                        <Route index element={<Dashboard />} />
                    </Route>

                    <Route path="/sin-acceso" element={<SinAcceso />} />

                    {RUTAS.map((r) => (
                        <Route key={r.ruta} element={<RutaProtegida permiso={r.permiso} soloAdmin={r.permiso === null} />}>
                            <Route path={r.ruta} element={MODULOS[r.ruta] ?? <PaginaPendiente titulo={r.etiqueta} />} />
                        </Route>
                    ))}
                </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
