import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { tieneRol } from "../config/permissions";
import type { Rol } from "../config/permissions";
import { inicioDelRol, rutaPermitida } from "../config/accesoRoles";
import type { Usuario } from "../types/auth";

// ============================================================================
// RUTA PROTEGIDA
// ============================================================================
// Sin sesión → al login, recordando a dónde quería ir.
// Rol con rutas restringidas (config/accesoRoles.ts) que entra a una ruta
// que no le toca (incluido el Dashboard al iniciar sesión, o una URL escrita
// a mano) → a su primera pantalla.
// Sin el nivel (rolMinimo) o sin la condición extra (requiere) → al inicio.
// ============================================================================

interface Props {
    rolMinimo?: Rol;
    requiere?: (usuario: Usuario | null) => boolean;
}

export default function RutaProtegida({ rolMinimo, requiere }: Props) {
    const { autenticado, cargando, usuario } = useAuth();
    const location = useLocation();

    if (cargando) {
        return (
            <div className="pantalla-carga">
                <div className="spinner" />
                <p>Validando sesión…</p>
            </div>
        );
    }

    if (!autenticado) {
        return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
    }

    // Coordinadores de transporte: solo sus módulos
    if (!rutaPermitida(usuario?.id_role, location.pathname)) {
        return <Navigate to={inicioDelRol(usuario?.id_role)} replace />;
    }

    if ((rolMinimo && !tieneRol(usuario, rolMinimo)) || (requiere && !requiere(usuario))) {
        return <Navigate to={inicioDelRol(usuario?.id_role)} replace />;
    }

    return <Outlet />;
}
