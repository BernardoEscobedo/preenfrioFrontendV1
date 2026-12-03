import { Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import type { ReactElement } from "react";
import ErrorPantalla from "./components/ErrorPantalla";
import Login from "./pages/Login";
import PaginaPendiente from "./pages/PaginaPendiente";
import SinAcceso from "./pages/SinAcceso";
import RutaProtegida from "./components/RutaProtegida";
import MainLayout from "./layouts/MainLayout";
import { RUTAS_MENU } from "./config/menu";

// Carga bajo demanda: cada pantalla se descarga al navegar a ella.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Productores = lazy(() => import("./pages/catalogos/Productores"));
const Fincas = lazy(() => import("./pages/catalogos/Fincas"));
const SkuCatalogo = lazy(() => import("./pages/catalogos/Sku"));
const CedisCatalogo = lazy(() => import("./pages/catalogos/Cedis"));
const Transportes = lazy(() => import("./pages/catalogos/Transportes"));
const LineasFleteras = lazy(() => import("./pages/catalogos/LineasFleteras"));
const Operadores = lazy(() => import("./pages/catalogos/Operadores"));
const Tractocamiones = lazy(() => import("./pages/catalogos/Tractocamiones"));
const CajasRefrigeradas = lazy(() => import("./pages/catalogos/CajasRefrigeradas"));
const Empleados = lazy(() => import("./pages/catalogos/Empleados"));
const Camaras = lazy(() => import("./pages/catalogos/Camaras"));
const Usuarios = lazy(() => import("./pages/Usuarios"));
const Despachos = lazy(() => import("./pages/Despachos"));
const Produccion = lazy(() => import("./pages/Produccion"));
const Recepciones = lazy(() => import("./pages/Recepciones"));
const ColaCamara = lazy(() => import("./pages/ColaCamara"));
const Movimientos = lazy(() => import("./pages/Movimientos"));
const BloquesPulpeos = lazy(() => import("./pages/BloquesPulpeos"));
const Mantenimientos = lazy(() => import("./pages/Mantenimientos"));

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
    "/usuarios": <Usuarios />
};

// Vite sustituye esta variable durante el build. Las importaciones deben
// estar dentro de la condición para permitir eliminar estos chunks.
// Es la misma variable que utiliza FEATURES en config/features.ts.
if (import.meta.env.VITE_ENABLE_COSTOS_LOGISTICOS === "true") {
    const CostosTransporte = lazy(() => import("./pages/CostosTransporte"));
    const Tarifas = lazy(() => import("./pages/catalogos/Tarifas"));
    const MotivosDesviacion = lazy(() => import("./pages/catalogos/MotivosDesviacion"));

    Object.assign(MODULOS, {
        "/costos-transporte": <CostosTransporte />,
        "/catalogos/tarifas": <Tarifas />,
        "/catalogos/motivos-desviacion": <MotivosDesviacion />
    });
}

// RUTAS_MENU ya excluye los módulos deshabilitados en config/menu.ts.
const RUTAS = RUTAS_MENU.filter((r) => r.ruta !== "/");

function Pantalla({ children }: { children: ReactElement }) {
    return (
        <ErrorPantalla>
            <Suspense fallback={
                <div role="status" aria-live="polite" style={{ padding: 32, textAlign: "center" }}>
                    <div className="spinner" />
                    <p>Cargando módulo…</p>
                </div>
            }>
                {children}
            </Suspense>
        </ErrorPantalla>
    );
}

export default function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />

            <Route element={<RutaProtegida />}>
                <Route element={<MainLayout />}>
                    <Route element={<RutaProtegida permiso="inicio.ver" />}>
                        <Route index element={<Pantalla><Dashboard /></Pantalla>} />
                    </Route>

                    <Route path="/sin-acceso" element={<SinAcceso />} />

                    {RUTAS.map((r) => (
                        <Route key={r.ruta} element={<RutaProtegida permiso={r.permiso} soloAdmin={r.permiso === null} />}>
                            <Route path={r.ruta} element={<Pantalla key={r.ruta}>{MODULOS[r.ruta] ?? <PaginaPendiente titulo={r.etiqueta} />}</Pantalla>} />
                        </Route>
                    ))}
                </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
