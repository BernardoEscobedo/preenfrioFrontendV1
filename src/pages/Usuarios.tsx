import { useCallback, useEffect, useMemo, useState } from "react";
import {
    KeyRound,
    LockKeyhole,
    MapPin,
    Pencil,
    Plus,
    RefreshCw,
    Search,
    ShieldCheck,
    Trash2,
    UserCheck,
    UserX,
    Users as IconoUsuarios
} from "lucide-react";
import EncabezadoPagina from "../components/layout/EncabezadoPagina";
import UsuarioFormulario from "../components/usuarios/UsuarioFormulario";
import ModalPassword from "../components/usuarios/ModalPassword";
import ModalPermisos from "../components/usuarios/ModalPermisos";
import ModalMotivo from "../components/ui/ModalMotivo";
import ModalConfirmar from "../components/ui/ModalConfirmar";
import Avisos from "../components/ui/Avisos";
import { useAvisos } from "../hooks/useAvisos";
import { useAuth } from "../context/AuthContext";
import { NOMBRE_ROL } from "../config/permissions";
import { mensajeError } from "../api/axios";
import * as usuariosService from "../services/usuarios.service";
import type { RolCatalogo, UsuarioCuenta } from "../types/usuario";
import "../styles/crud.css";
import "../styles/usuarios.css";
// ============================================================================
// USUARIOS · solo ADMIN
// ============================================================================
//   Alta, edición (puesto), contraseña             ✔
//   Permisos (por usuario)                         administrador, zonas,
//                                                  cámaras, módulos y acciones
//   Deshabilitar (motivo obligatorio)              queda en el historial
//   Habilitar   (motivo opcional)                  queda en el historial
//   Eliminar                                        solo cuentas sin registros
//
// v4 · ACCESOS POR USUARIO
//   El rol es solo el PUESTO. Todo el acceso se asigna con el botón del
//   candado (ModalPermisos). Se retira el modal de "Zona de trabajo": solo
//   asignaba cámaras, sin zonas, y el usuario podía quedar sin ver nada.
//
// v4.1 · ACCESOS INCOMPLETOS (no admin)
//   · Sin zonas                         no ve nada
//   · Sin permisos                      no puede hacer nada
//   · Permisos por cámara sin cámaras   le faltan cámaras
//   Los módulos por cámara los define el backend (usuarios.model.js ·
//   MODULOS_CON_CAMARA). Planear flete, inicio, costos y catálogos no
//   necesitan cámaras: un coordinador con zona y esos permisos está bien.
//
// Protecciones que también aplica el backend:
//   · No puedes deshabilitarte ni eliminarte a ti mismo.
//   · No se puede quedar el sistema sin ningún administrador activo.
//   · No se habilita la cuenta de un empleado dado de baja.
// ============================================================================
type FiltroEstado = "activas" | "deshabilitadas" | "todas";
/** Campos de acceso que manda el backend v4.1 (GET /usuarios/usuarios). */
type Cuenta = UsuarioCuenta & {
    es_admin?: boolean;
    zonas_asignadas?: number | string;
    permisos_asignados?: number | string;
    permisos_con_camara?: number | string;
};
type Modal =
    | { tipo: "formulario"; cuenta: Cuenta | null }
    | { tipo: "password"; cuenta: Cuenta }
    | { tipo: "permisos"; cuenta: Cuenta }
    | { tipo: "deshabilitar"; cuenta: Cuenta }
    | { tipo: "habilitar"; cuenta: Cuenta }
    | { tipo: "eliminar"; cuenta: Cuenta }
    | null;
const normalizar = (t: string) =>
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const iniciales = (u: Cuenta) =>
    `${u.nombre_empleado.trim()[0] ?? ""}${u.apellidos_empleado.trim()[0] ?? ""}`.toUpperCase() ||
    u.usuario.slice(0, 2).toUpperCase();
const esAdminCuenta = (u: Cuenta) => u.es_admin === true;
const accesos = (u: Cuenta) => ({
    zonas: Number(u.zonas_asignadas ?? 0),
    camaras: Number(u.camaras_asignadas ?? 0),
    permisos: Number(u.permisos_asignados ?? 0),
    conCamara: Number(u.permisos_con_camara ?? 0)
});
/** Qué le falta a una cuenta no admin (null = nada). */
const faltante = (u: Cuenta): string | null => {
    if (esAdminCuenta(u)) return null;
    const a = accesos(u);
    if (a.zonas === 0) return "Sin zonas";
    if (a.permisos === 0) return "Sin permisos";
    if (a.conCamara > 0 && a.camaras === 0) return "Sin cámaras";
    return null;
};
/** Cuenta habilitada con accesos incompletos. */
const sinAccesos = (u: Cuenta) => Number(u.estado) === 1 && faltante(u) !== null;
export default function Usuarios() {
    const { usuario: sesion, refrescarPerfil } = useAuth();
    const { avisos, mostrar, quitar } = useAvisos();
    const [cuentas, setCuentas] = useState<Cuenta[]>([]);
    const [roles, setRoles] = useState<RolCatalogo[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [busqueda, setBusqueda] = useState("");
    const [filtro, setFiltro] = useState<FiltroEstado>("activas");
    const [filtroRol, setFiltroRol] = useState(0);
    const [modal, setModal] = useState<Modal>(null);
    const cerrarModal = () => setModal(null);
    // ---- Carga ----
    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const [lista, catalogo] = await Promise.all([
                usuariosService.getUsuarios(),
                usuariosService.getRoles()
            ]);
            setCuentas(lista as Cuenta[]);
            setRoles(catalogo);
        } catch (err) {
            setError(mensajeError(err));
        } finally {
            setCargando(false);
        }
    }, []);
    useEffect(() => {
        cargar();
    }, [cargar]);
    // ---- Derivados ----
    const conteo = useMemo(
        () => ({
            activas: cuentas.filter((u) => Number(u.estado) === 1).length,
            deshabilitadas: cuentas.filter((u) => Number(u.estado) === 0).length,
            todas: cuentas.length,
            sinAccesos: cuentas.filter(sinAccesos).length,
            admins: cuentas.filter((u) => Number(u.estado) === 1 && esAdminCuenta(u)).length
        }),
        [cuentas]
    );
    const visibles = useMemo(() => {
        const texto = normalizar(busqueda.trim());
        return cuentas.filter((u) => {
            if (filtro === "activas" && Number(u.estado) !== 1) return false;
            if (filtro === "deshabilitadas" && Number(u.estado) !== 0) return false;
            if (filtroRol && u.id_role !== filtroRol) return false;
            if (!texto) return true;
            return normalizar(
                [u.usuario, u.nombre_empleado, u.apellidos_empleado, u.rol, u.zona].join(" ")
            ).includes(texto);
        });
    }, [cuentas, busqueda, filtro, filtroRol]);
    const esUnoMismo = (u: Cuenta) => u.id_usuario === sesion?.id_usuario;
    // ---- Después de cada acción ----
    const terminar = (mensaje: string, extra: (string | null | undefined)[] = [], cuenta?: Cuenta) => {
        cerrarModal();
        mostrar("exito", mensaje);
        extra.filter((a): a is string => Boolean(a)).forEach((a) => mostrar("info", a));
        cargar();
        // Si se editó la propia cuenta, el menú y el saludo se actualizan
        if (cuenta && esUnoMismo(cuenta)) refrescarPerfil().catch(() => undefined);
    };
    const confirmarDeshabilitar = async (motivo: string) => {
        if (modal?.tipo !== "deshabilitar") return;
        const r = await usuariosService.deshabilitar(modal.cuenta.id_usuario, motivo);
        terminar(r.mensaje);
    };
    const confirmarHabilitar = async (motivo: string) => {
        if (modal?.tipo !== "habilitar") return;
        const r = await usuariosService.habilitar(modal.cuenta.id_usuario, motivo);
        terminar(r.mensaje, [r.aviso]);
    };
    const confirmarEliminar = async () => {
        if (modal?.tipo !== "eliminar") return;
        const r = await usuariosService.eliminarUsuario(modal.cuenta.id_usuario);
        terminar(r.mensaje);
    };
    // ---- Vista ----
    return (
        <div className="crud">
            <EncabezadoPagina titulo="Usuarios" subtitulo="Cuentas de acceso y permisos">
                <button
                    type="button"
                    className="boton-encabezado boton-encabezado--primario"
                    onClick={() => setModal({ tipo: "formulario", cuenta: null })}
                >
                    <Plus size={18} />
                    <span>Nuevo usuario</span>
                </button>
            </EncabezadoPagina>
            {/* Resumen */}
            <section className="crud__resumen crud__resumen--cuatro">
                <div className="mini-kpi">
                    <IconoUsuarios size={22} />
                    <div>
                        <strong>{conteo.activas}</strong>
                        <span>Cuentas habilitadas</span>
                    </div>
                </div>
                <div className="mini-kpi mini-kpi--gris">
                    <UserX size={22} />
                    <div>
                        <strong>{conteo.deshabilitadas}</strong>
                        <span>Deshabilitadas</span>
                    </div>
                </div>
                <div className={`mini-kpi ${conteo.sinAccesos > 0 ? "mini-kpi--ambar" : ""}`}>
                    <MapPin size={22} />
                    <div>
                        <strong>{conteo.sinAccesos}</strong>
                        <span>Accesos incompletos</span>
                    </div>
                </div>
                <div className={`mini-kpi ${conteo.admins <= 1 ? "mini-kpi--ambar" : ""}`}>
                    <ShieldCheck size={22} />
                    <div>
                        <strong>{conteo.admins}</strong>
                        <span>{conteo.admins === 1 ? "Administrador activo" : "Administradores activos"}</span>
                    </div>
                </div>
            </section>
            {conteo.sinAccesos > 0 && (
                <div className="alerta alerta--aviso">
                    {conteo.sinAccesos} cuenta(s) habilitada(s) tienen accesos incompletos: les faltan zonas,
                    permisos o las cámaras que piden sus permisos. Usa el botón{" "}
                    <LockKeyhole size={14} className="icono-en-linea" /> para completarlos.
                </div>
            )}
            <section className="panel">
                {/* Barra de herramientas */}
                <div className="crud__barra">
                    <label className="buscador">
                        <Search size={18} />
                        <input
                            type="search"
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            placeholder="Buscar por usuario, nombre, puesto o zona…"
                        />
                    </label>
                    <select
                        className="selector"
                        value={filtroRol}
                        onChange={(e) => setFiltroRol(Number(e.target.value))}
                        aria-label="Filtrar por puesto"
                    >
                        <option value={0}>Todos los puestos</option>
                        {roles.map((r) => (
                            <option key={r.id_role} value={r.id_role}>
                                {NOMBRE_ROL[r.id_role] ?? (r as RolCatalogo & { descripcion?: string }).descripcion ?? r.tipo}
                            </option>
                        ))}
                    </select>
                    <div className="segmentado" role="tablist">
                        {(
                            [
                                ["activas", "Habilitadas"],
                                ["deshabilitadas", "Deshabilitadas"],
                                ["todas", "Todas"]
                            ] as const
                        ).map(([valor, etiqueta]) => (
                            <button
                                key={valor}
                                type="button"
                                role="tab"
                                aria-selected={filtro === valor}
                                className={filtro === valor ? "activo" : ""}
                                onClick={() => setFiltro(valor)}
                            >
                                {etiqueta} <span>{conteo[valor]}</span>
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        className="boton-icono boton-icono--borde"
                        onClick={cargar}
                        disabled={cargando}
                        title="Actualizar"
                        aria-label="Actualizar"
                    >
                        <RefreshCw size={18} className={cargando ? "girando" : ""} />
                    </button>
                </div>
                {error && (
                    <div className="alerta alerta--error">
                        {error}{" "}
                        <button type="button" className="enlace" onClick={cargar}>
                            Reintentar
                        </button>
                    </div>
                )}
                {/* Tabla */}
                {cargando && cuentas.length === 0 ? (
                    <div className="crud__vacio">
                        <div className="spinner" />
                        <p>Cargando usuarios…</p>
                    </div>
                ) : visibles.length === 0 && !error ? (
                    <div className="crud__vacio">
                        <IconoUsuarios size={40} />
                        <p>
                            {busqueda || filtroRol
                                ? "Ninguna cuenta coincide con los filtros."
                                : filtro === "deshabilitadas"
                                    ? "No hay cuentas deshabilitadas."
                                    : "Todavía no hay cuentas registradas."}
                        </p>
                    </div>
                ) : (
                    <div className="tabla-contenedor">
                        <table className="tabla tabla--crud">
                            <thead>
                                <tr>
                                    <th>Cuenta</th>
                                    <th>Puesto</th>
                                    <th>Accesos</th>
                                    <th>Estado</th>
                                    <th className="acciones">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibles.map((u) => {
                                    const activa = Number(u.estado) === 1;
                                    const empleadoDeBaja = Number(u.empleado_estado) === 0;
                                    const yo = esUnoMismo(u);
                                    const admin = esAdminCuenta(u);
                                    const a = accesos(u);
                                    const falta = faltante(u);
                                    return (
                                        <tr key={u.id_usuario} className={activa ? "" : "fila--baja"}>
                                            <td data-etiqueta="Cuenta">
                                                <div className="persona">
                                                    <span className={`persona__avatar persona__avatar--rol-${u.id_role}`}>
                                                        {iniciales(u)}
                                                    </span>
                                                    <div>
                                                        <strong>
                                                            {u.usuario}
                                                            {yo && <span className="chip chip--verde chip--mini">Tú</span>}
                                                        </strong>
                                                        <small>
                                                            {u.nombre_empleado} {u.apellidos_empleado}
                                                        </small>
                                                    </div>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Puesto">
                                                <span className={`chip chip--rol-${u.id_role}`}>
                                                    {NOMBRE_ROL[u.id_role] ?? (u as Cuenta & { rol_descripcion?: string }).rol_descripcion ?? u.rol}
                                                </span>
                                            </td>
                                            <td data-etiqueta="Accesos">
                                                {admin ? (
                                                    <span className="chip chip--verde">Administrador · todo</span>
                                                ) : falta ? (
                                                    <span className={`chip ${activa ? "chip--ambar" : "chip--gris"}`}>
                                                        {falta}
                                                    </span>
                                                ) : (
                                                    <span>
                                                        {a.zonas} zona(s) · {a.camaras} cámara(s) · {a.permisos} permiso(s)
                                                    </span>
                                                )}
                                            </td>
                                            <td data-etiqueta="Estado">
                                                <div className="estados">
                                                    <span className={`chip ${activa ? "chip--verde" : "chip--rojo"}`}>
                                                        {activa ? "Habilitada" : "Deshabilitada"}
                                                    </span>
                                                    {empleadoDeBaja && (
                                                        <span className="chip chip--gris">Empleado de baja</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="acciones">
                                                <button
                                                    type="button"
                                                    className="boton-icono"
                                                    onClick={() => setModal({ tipo: "formulario", cuenta: u })}
                                                    title="Editar"
                                                    aria-label={`Editar ${u.usuario}`}
                                                >
                                                    <Pencil size={18} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="boton-icono"
                                                    onClick={() => setModal({ tipo: "permisos", cuenta: u })}
                                                    disabled={!activa}
                                                    title={activa ? "Permisos" : "Habilita la cuenta para asignarle permisos"}
                                                    aria-label={`Permisos de ${u.usuario}`}
                                                >
                                                    <LockKeyhole size={18} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="boton-icono"
                                                    onClick={() => setModal({ tipo: "password", cuenta: u })}
                                                    title="Restablecer contraseña"
                                                    aria-label={`Restablecer contraseña de ${u.usuario}`}
                                                >
                                                    <KeyRound size={18} />
                                                </button>
                                                {activa ? (
                                                    <button
                                                        type="button"
                                                        className="boton-icono boton-icono--peligro"
                                                        onClick={() => setModal({ tipo: "deshabilitar", cuenta: u })}
                                                        disabled={yo}
                                                        title={yo ? "No puedes deshabilitar tu propia cuenta" : "Deshabilitar"}
                                                        aria-label={`Deshabilitar ${u.usuario}`}
                                                    >
                                                        <UserX size={18} />
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="boton-icono boton-icono--exito"
                                                        onClick={() => setModal({ tipo: "habilitar", cuenta: u })}
                                                        disabled={empleadoDeBaja}
                                                        title={
                                                            empleadoDeBaja
                                                                ? "El empleado está dado de baja: reactívalo primero"
                                                                : "Habilitar"
                                                        }
                                                        aria-label={`Habilitar ${u.usuario}`}
                                                    >
                                                        <UserCheck size={18} />
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="boton-icono boton-icono--peligro"
                                                    onClick={() => setModal({ tipo: "eliminar", cuenta: u })}
                                                    disabled={yo}
                                                    title={yo ? "No puedes eliminar tu propia cuenta" : "Eliminar"}
                                                    aria-label={`Eliminar ${u.usuario}`}
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
                {!cargando && visibles.length > 0 && (
                    <p className="crud__pie">
                        Mostrando {visibles.length} de {cuentas.length} cuenta(s)
                    </p>
                )}
            </section>
            {/* ---- Modales ---- */}
            {modal?.tipo === "formulario" && (
                <UsuarioFormulario
                    cuenta={modal.cuenta}
                    roles={roles}
                    esUnoMismo={modal.cuenta ? esUnoMismo(modal.cuenta) : false}
                    onGuardado={(mensaje, extra) => terminar(mensaje, extra, modal.cuenta ?? undefined)}
                    onCerrar={cerrarModal}
                />
            )}
            {modal?.tipo === "password" && (
                <ModalPassword cuenta={modal.cuenta} onGuardado={(m) => terminar(m)} onCerrar={cerrarModal} />
            )}
            {modal?.tipo === "permisos" && (
                <ModalPermisos
                    id_usuario={modal.cuenta.id_usuario}
                    id_usuario_sesion={sesion?.id_usuario ?? null}
                    onGuardado={(mensaje, extra) => terminar(mensaje, extra, modal.cuenta)}
                    onCerrar={cerrarModal}
                />
            )}
            {modal?.tipo === "deshabilitar" && (
                <ModalMotivo
                    titulo={`Deshabilitar la cuenta ${modal.cuenta.usuario}`}
                    obligatorio
                    tono="peligro"
                    etiquetaConfirmar="Deshabilitar"
                    descripcion={
                        <>
                            <p>
                                <strong>
                                    {modal.cuenta.nombre_empleado} {modal.cuenta.apellidos_empleado}
                                </strong>{" "}
                                perderá el acceso en su siguiente acción, aunque tenga la sesión abierta.
                            </p>
                            <p>Todo lo que registró con esta cuenta se conserva.</p>
                        </>
                    }
                    onConfirmar={confirmarDeshabilitar}
                    onCerrar={cerrarModal}
                />
            )}
            {modal?.tipo === "habilitar" && (
                <ModalMotivo
                    titulo={`Habilitar la cuenta ${modal.cuenta.usuario}`}
                    obligatorio={false}
                    tono="primario"
                    etiquetaConfirmar="Habilitar"
                    descripcion={
                        <p>
                            <strong>
                                {modal.cuenta.nombre_empleado} {modal.cuenta.apellidos_empleado}
                            </strong>{" "}
                            podrá volver a iniciar sesión con su contraseña actual.
                        </p>
                    }
                    onConfirmar={confirmarHabilitar}
                    onCerrar={cerrarModal}
                />
            )}
            {modal?.tipo === "eliminar" && (
                <ModalConfirmar
                    titulo={`Eliminar la cuenta ${modal.cuenta.usuario}`}
                    etiquetaConfirmar="Eliminar definitivamente"
                    descripcion={
                        <>
                            <p>
                                Solo se puede eliminar una cuenta que <strong>nunca registró nada</strong> (por
                                ejemplo, creada por error).
                            </p>
                            <p className="modal__advertencia">
                                Si la cuenta ya tiene recepciones, movimientos o evidencias, el sistema no la
                                eliminará: en ese caso, deshabilítala.
                            </p>
                        </>
                    }
                    onConfirmar={confirmarEliminar}
                    onCerrar={cerrarModal}
                />
            )}
            <Avisos avisos={avisos} onCerrar={quitar} />
        </div>
    );
}
