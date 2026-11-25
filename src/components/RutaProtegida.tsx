import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { RUTAS_MENU } from "../config/menu";

// ============================================================================
// RUTA PROTEGIDA (permisos por usuario)
// ============================================================================
//   Sin sesión                 → al login, recordando a dónde quería ir.
//   Sin el permiso de la ruta  → a la primera pantalla que sí tenga.
//   Sin ningún módulo          → /sin-acceso ("pide acceso al administrador").
//
//   permiso    clave que necesita (por ejemplo "despachos.ver")
//   soloAdmin  solo el administrador (Usuarios, Bajas)
//   Sin props: solo exige sesión.
// ============================================================================

interface Props {
    permiso?: string | null;
    soloAdmin?: boolean;
}

export default function RutaProtegida({ permiso, soloAdmin = false }: Props) {
    const { autenticado, cargando, esAdmin, puedeHacer } = useAuth();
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

    const permitido = soloAdmin ? esAdmin : !permiso || puedeHacer(permiso);
    if (permitido) return <Outlet />;

    // Primera pantalla del menú que sí puede ver
    const destino =
        RUTAS_MENU.find((r) => (r.permiso === null ? esAdmin : puedeHacer(r.permiso)) && r.ruta !== location.pathname)?.ruta ?? "/sin-acceso";

    return <Navigate to={destino} replace />;
}
