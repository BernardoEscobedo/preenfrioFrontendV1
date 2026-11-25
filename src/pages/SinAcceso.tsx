import { useEffect, useState } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { RUTAS_MENU } from "../config/menu";

// ============================================================================
// SIN ACCESO
// ============================================================================
// El usuario inició sesión pero el administrador todavía no le asigna ningún
// módulo (Usuarios › Permisos). "Volver a revisar" pide de nuevo sus permisos
// y lo lleva a su primera pantalla si ya tiene alguna.
// ============================================================================

export default function SinAcceso() {
    const { usuario, refrescarAcceso, puedeHacer, esAdmin } = useAuth();
    const navigate = useNavigate();
    const [revisando, setRevisando] = useState(false);
    const [revisado, setRevisado] = useState(false);

    // Si ya tiene alguna pantalla (por ejemplo, tras refrescar), se va ahí
    const primera = RUTAS_MENU.find((r) => (r.permiso === null ? esAdmin : puedeHacer(r.permiso)));
    useEffect(() => {
        if (primera) navigate(primera.ruta, { replace: true });
    }, [primera, navigate]);

    const revisar = async () => {
        setRevisando(true);
        try {
            await refrescarAcceso();
        } finally {
            setRevisando(false);
            setRevisado(true);
        }
    };

    return (
        <div className="crud">
            <section className="panel" style={{ maxWidth: 560, margin: "48px auto", textAlign: "center", padding: 32 }}>
                <LockKeyhole size={48} style={{ opacity: 0.6 }} />
                <h2 style={{ margin: "12px 0 6px" }}>Todavía no tienes módulos asignados</h2>
                <p className="importacion__nota">
                    Hola{usuario?.nombre_empleado ? `, ${usuario.nombre_empleado}` : ""}. Tu cuenta está activa, pero el administrador aún no te asigna
                    módulos. Pídele acceso y luego vuelve a revisar.
                </p>
                <button type="button" className="boton boton--primario boton--auto" onClick={revisar} disabled={revisando} style={{ marginTop: 12 }}>
                    <RefreshCw size={16} className={revisando ? "girando" : ""} /> Volver a revisar
                </button>
                {revisado && !revisando && !primera && <p className="importacion__nota">Sigues sin módulos asignados.</p>}
            </section>
        </div>
    );
}
