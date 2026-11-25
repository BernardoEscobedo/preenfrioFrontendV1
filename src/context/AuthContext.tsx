import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { leerToken, guardarToken, borrarToken, registrarAlPerderSesion } from "../api/axios";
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

    const cerrarSesion = useCallback(
        (motivo: string | null = null) => {
            borrarToken();
            setUsuario(null);
            setAcceso(ACCESO_VACIO);
            setAvisoSesion(motivo);
            navigate("/login", { replace: true });
        },
        [navigate]
    );

    // El interceptor de axios llama a esto ante un 401 de sesión
    useEffect(() => {
        registrarAlPerderSesion(cerrarSesion);
    }, [cerrarSesion]);

    const refrescarAcceso = useCallback(async () => {
        setAcceso(aAcceso(await permisosService.getMios()));
    }, []);

    // ---- Restaurar sesión al abrir ----
    useEffect(() => {
        if (!leerToken()) {
            setCargando(false);
            return;
        }
        Promise.all([authService.obtenerPerfil(), permisosService.getMios()])
            .then(([perfil, mios]) => {
                setUsuario(perfil);
                setAcceso(aAcceso(mios));
            })
            .catch(() => borrarToken())
            .finally(() => setCargando(false));
    }, []);

    // ---- Al regresar a la ventana, permisos al día ----
    useEffect(() => {
        if (!usuario) return;
        const alEnfocar = () => {
            refrescarAcceso().catch(() => undefined);
        };
        window.addEventListener("focus", alEnfocar);
        return () => window.removeEventListener("focus", alEnfocar);
    }, [usuario, refrescarAcceso]);

    const iniciarSesion = async (usuarioTexto: string, password: string, recordar: boolean) => {
        const { token, usuario: datos } = await authService.login(usuarioTexto, password);
        guardarToken(token, recordar);
        try {
            setAcceso(aAcceso(await permisosService.getMios()));
        } catch {
            setAcceso(ACCESO_VACIO);
        }
        setUsuario(datos);
        setAvisoSesion(null);
        return datos;
    };

    const refrescarPerfil = async () => {
        const [perfil, mios] = await Promise.all([authService.obtenerPerfil(), permisosService.getMios()]);
        setUsuario(perfil);
        setAcceso(aAcceso(mios));
        return perfil;
    };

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
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [usuario, acceso, cargando, avisoSesion, cerrarSesion, refrescarAcceso, puedeHacer]
    );

    return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = (): AuthContextValue => {
    const contexto = useContext(AuthContext);
    if (!contexto) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
    return contexto;
};
