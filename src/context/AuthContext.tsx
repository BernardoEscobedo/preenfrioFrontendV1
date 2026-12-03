import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { leerToken, guardarToken, borrarToken, registrarAlPerderSesion, mensajeError } from "../api/axios";
import * as authService from "../services/auth.service";
import * as permisosService from "../services/permisos.service";
import { ACCESO_VACIO, tienePermiso } from "../config/permissions";
import type { AccesoUsuario } from "../config/permissions";
import type { Usuario } from "../types/auth";

// ============================================================================
// SESIÓN Y PERMISOS
// ============================================================================
// Al abrir la app con un token guardado NO se confía a ciegas: se pide
// /auth/perfil. Si la cuenta se deshabilitó, el backend lo refleja ahí.
//
// PERMISOS POR USUARIO: junto con el perfil se piden /permisos/mios
// (administrador, módulos y acciones, zonas y cámaras). Las pantallas
// preguntan con:
//
//   const { puedeHacer, esAdmin } = useAuth();
//   puedeHacer("despachos.despachar")
//
// Se vuelven a pedir al refrescar el perfil y cada vez que la ventana
// recupera el foco (si el admin cambió algo, se ve al regresar).
// ============================================================================

interface AuthContextValue {
    usuario: Usuario | null;
    acceso: AccesoUsuario;
    esAdmin: boolean;
    cargando: boolean;
    autenticado: boolean;
    avisoSesion: string | null;
    iniciarSesion: (usuario: string, password: string, recordar: boolean) => Promise<Usuario>;
    cerrarSesion: (motivo?: string | null) => void;
    refrescarPerfil: () => Promise<Usuario>;
    refrescarAcceso: () => Promise<void>;
    /** ¿Tiene la clave? (el admin siempre). Varias claves = al menos una. */
    puedeHacer: (...claves: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const aAcceso = (m: Awaited<ReturnType<typeof permisosService.getMios>>): AccesoUsuario => ({
    es_admin: Boolean(m.es_admin),
    permisos: new Set(m.permisos ?? []),
    zonas: (m.zonas ?? []).map(Number),
    camaras: (m.camaras ?? []).map(Number)
});

export function AuthProvider({ children }: { children: ReactNode }) {
    const navigate = useNavigate();
    const [usuario, setUsuario] = useState<Usuario | null>(null);
    const [acceso, setAcceso] = useState<AccesoUsuario>(ACCESO_VACIO);
    // true mientras se valida el token guardado: evita el parpadeo del login
    const [cargando, setCargando] = useState(true);
    const [avisoSesion, setAvisoSesion] = useState<string | null>(null);
    const [errorRestauracion, setErrorRestauracion] = useState<string | null>(null);
    const [intentoRestauracion, setIntentoRestauracion] = useState(0);

    const cerrarSesion = useCallback(
        (motivo: string | null = null) => {
            borrarToken();
            setUsuario(null);
            setAcceso(ACCESO_VACIO);
            setAvisoSesion(motivo);
            setErrorRestauracion(null);
            setCargando(false);
            navigate("/login", { replace: true });
        },
        [navigate]
    );

    // El interceptor de axios llama a esto ante un 401 de sesión
    useEffect(() => {
        registrarAlPerderSesion(cerrarSesion);
        return () => registrarAlPerderSesion(null);
    }, [cerrarSesion]);

    const refrescarAcceso = useCallback(async () => {
        const token = leerToken();
        if (!token) return;
        const mios = await permisosService.getMios();
        if (leerToken() === token) setAcceso(aAcceso(mios));
    }, []);

    // ---- Restaurar sesión al abrir ----
    useEffect(() => {
        const token = leerToken();
        if (!token) {
            setCargando(false);
            return;
        }
        let vigente = true;
        Promise.all([authService.obtenerPerfil(), permisosService.getMios()])
            .then(([perfil, mios]) => {
                if (!vigente || leerToken() !== token) return;
                setUsuario(perfil);
                setAcceso(aAcceso(mios));
                setErrorRestauracion(null);
            })
            .catch((error: unknown) => {
                if (!vigente || leerToken() !== token) return;
                // Un 401 válido lo maneja el interceptor. Otros errores no
                // destruyen el token ni permiten entrar sin validar permisos.
                setUsuario(null);
                setAcceso(ACCESO_VACIO);
                setErrorRestauracion(mensajeError(error));
            })
            .finally(() => {
                if (vigente && leerToken() === token) setCargando(false);
            });
        return () => { vigente = false; };
    }, [intentoRestauracion]);

    // ---- Al regresar a la ventana, permisos al día ----
    useEffect(() => {
        if (!usuario) return;
        const alEnfocar = () => {
            refrescarAcceso().catch(() => undefined);
        };
        window.addEventListener("focus", alEnfocar);
        return () => window.removeEventListener("focus", alEnfocar);
    }, [usuario, refrescarAcceso]);

    const iniciarSesion = useCallback(async (usuarioTexto: string, password: string, recordar: boolean) => {
        const { token, usuario: datos } = await authService.login(usuarioTexto, password);
        guardarToken(token, recordar);
        try {
            const mios = await permisosService.getMios();
            if (leerToken() !== token) throw new Error("La sesión ya no es válida.");
            setAcceso(aAcceso(mios));
            setUsuario(datos);
            setAvisoSesion(null);
            setErrorRestauracion(null);
            return datos;
        } catch (error) {
            // No se considera autenticada una sesión nueva sin permisos verificados.
            if (leerToken() === token) {
                borrarToken();
                setUsuario(null);
                setAcceso(ACCESO_VACIO);
            }
            throw error;
        }
    }, []);

    const refrescarPerfil = useCallback(async () => {
        const token = leerToken();
        const [perfil, mios] = await Promise.all([authService.obtenerPerfil(), permisosService.getMios()]);
        if (!token || leerToken() !== token) throw new Error("La sesión ya no es válida.");
        setUsuario(perfil);
        setAcceso(aAcceso(mios));
        return perfil;
    }, []);

    const puedeHacer = useCallback((...claves: string[]) => tienePermiso(acceso, ...claves), [acceso]);

    const valor = useMemo<AuthContextValue>(
        () => ({
            usuario,
            acceso,
            esAdmin: acceso.es_admin,
            cargando,
            autenticado: usuario !== null,
            avisoSesion,
            iniciarSesion,
            cerrarSesion,
            refrescarPerfil,
            refrescarAcceso,
            puedeHacer
        }),
        [usuario, acceso, cargando, avisoSesion, iniciarSesion, cerrarSesion, refrescarPerfil, refrescarAcceso, puedeHacer]
    );

    return (
        <AuthContext.Provider value={valor}>
            {errorRestauracion && !usuario ? (
                <main style={{ maxWidth: 480, margin: "10vh auto", padding: 24 }} className="panel">
                    <h2>No se pudo validar tu sesión</h2>
                    <p role="alert">{errorRestauracion}</p>
                    <p>Tu sesión se conserva, pero no podrás acceder hasta verificar tus permisos.</p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                        <button type="button" className="boton boton--primario boton--auto" onClick={() => {
                            setErrorRestauracion(null);
                            setCargando(true);
                            setIntentoRestauracion((n) => n + 1);
                        }}>Reintentar</button>
                        <button type="button" className="boton boton--claro boton--auto" onClick={() => cerrarSesion()}>Cerrar sesión</button>
                    </div>
                </main>
            ) : children}
        </AuthContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = (): AuthContextValue => {
    const contexto = useContext(AuthContext);
    if (!contexto) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
    return contexto;
};
