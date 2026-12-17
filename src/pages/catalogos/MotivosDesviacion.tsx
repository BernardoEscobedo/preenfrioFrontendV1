import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactElement } from "react";
import {
    ChevronDown,
    ChevronRight,
    GitBranch,
    Link2,
    ListTree,
    Pencil,
    Plus,
    Power,
    RefreshCw,
    Search,
    Trash2,
    X
} from "lucide-react";
import EncabezadoPagina from "../../components/layout/EncabezadoPagina";
import ModalConfirmar from "../../components/ui/ModalConfirmar";
import Avisos from "../../components/ui/Avisos";
import { useAvisos } from "../../hooks/useAvisos";
import { mensajeError } from "../../api/axios";
import * as motivosService from "../../services/motivos.service";
import { normalizar } from "../../utils/formato";
import type { Motivo } from "../../types/motivo";
import "../../styles/crud.css";
// ============================================================================
// CATÁLOGO · MOTIVOS DE DESVIACIÓN
// ============================================================================
// Árbol de 3 niveles que se pide al capturar una desviación de flete:
//   Nivel 1  lo fija el sistema: "Fuera de presupuesto" y "No planeado".
//            Solo se le cambia el nombre.
//   Nivel 2  cuelga de uno o varios nivel 1.
//   Nivel 3  cuelga de uno o varios nivel 2.
//
// Dos formas de armar el árbol:
//   · ENLAZAR EXISTENTES (desde el padre): palomeas de golpe los motivos
//     que ya existen y van debajo de ese nivel 1 o nivel 2.
//   · EDITAR (desde el hijo): eliges de qué padres depende ese motivo.
//
// Un motivo que ya usa algún flete no se borra: se da de baja y deja de
// salir en los combos. Si un padre no tiene hijos, al capturar se aceptan
// todos los del nivel siguiente.
//
// FILTRO POR NIVEL: los indicadores de arriba y los botones "Árbol · Nivel 2
// · Nivel 3 · Sin enlazar" cambian la vista. Por nivel se ve una lista
// plana con la columna "Depende de".
//
// PERMISOS POR USUARIO (los manda el backend en el listado):
//   puede_editar  cat_motivos.editar   Nuevo, Editar, Enlazar, Nuevo nivel 2/3
//   puede_baja    cat_motivos.baja     Baja/Reactivar, Borrar
// ============================================================================
type Filtro = "activos" | "bajas" | "todos";
// Vista: árbol completo, solo un nivel (lista plana) o solo los sin enlazar
type Vista = "arbol" | "n2" | "n3" | "sueltos";
type Formulario = { tipo: "nuevo"; nivel: 2 | 3 } | { tipo: "editar"; motivo: Motivo };
type Confirmacion = { tipo: "estado" | "borrar"; motivo: Motivo };
const NIVEL_TEXTO: Record<number, string> = { 1: "Nivel 1", 2: "Nivel 2", 3: "Nivel 3" };
// Casilla de tamaño normal (evita que herede anchos/altos de los inputs)
const CASILLA = { width: 16, height: 16, minWidth: 16, margin: 0, padding: 0, flex: "0 0 auto", cursor: "pointer" } as const;
function OpcionCasilla({
    marcada,
    onCambiar,
    children
}: {
    marcada: boolean;
    onCambiar: () => void;
    children: ReactElement | ReactElement[] | string;
}) {
    return (
        <label
            style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "6px 8px",
                borderRadius: 6,
                cursor: "pointer",
                background: marcada ? "rgba(46,125,90,.10)" : "transparent"
            }}
        >
            <input type="checkbox" checked={marcada} onChange={onCambiar} style={{ ...CASILLA, marginTop: 2 }} />
            <span style={{ minWidth: 0 }}>{children}</span>
        </label>
    );
}
export default function MotivosDesviacion() {
    const { avisos, mostrar, quitar } = useAvisos();
    const [motivos, setMotivos] = useState<Motivo[]>([]);
    // Nuevo, Editar y Enlazar (cat_motivos.editar)
    const [puedeEditar, setPuedeEditar] = useState(false);
    // Baja/Reactivar y Borrar (cat_motivos.baja)
    const [puedeBaja, setPuedeBaja] = useState(false);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [buscar, setBuscar] = useState("");
    const [filtro, setFiltro] = useState<Filtro>("activos");
    const [vista, setVista] = useState<Vista>("arbol");
    const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
    // Alta / edición
    const [form, setForm] = useState<Formulario | null>(null);
    const [fNivel, setFNivel] = useState<2 | 3>(2);
    const [fNombre, setFNombre] = useState("");
    const [fPadres, setFPadres] = useState<Set<number>>(new Set());
    const [fBuscarPadre, setFBuscarPadre] = useState("");
    // Enlazar existentes
    const [enlazando, setEnlazando] = useState<Motivo | null>(null);
    const [eSel, setESel] = useState<Set<number>>(new Set());
    const [eBuscar, setEBuscar] = useState("");
    const [eSoloSueltos, setESoloSueltos] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [confirmando, setConfirmando] = useState<Confirmacion | null>(null);
    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const r = await motivosService.getMotivos();
            setMotivos(r.motivos.map((m) => ({ ...m, padres: (m.padres ?? []).map(Number) })));
            setPuedeEditar(r.puede_editar);
            setPuedeBaja(Boolean((r as typeof r & { puede_baja?: boolean }).puede_baja));
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setCargando(false);
        }
    }, []);
    useEffect(() => {
        cargar();
    }, [cargar]);
    // ---- Índices ----
    const porId = useMemo(() => new Map(motivos.map((m) => [m.id_motivo, m])), [motivos]);
    const hijosDe = useCallback(
        (id: number) => motivos.filter((m) => m.padres.includes(id)).sort((a, b) => a.nombre.localeCompare(b.nombre)),
        [motivos]
    );
    const nivel1 = useMemo(() => motivos.filter((m) => m.nivel === 1), [motivos]);
    const huerfanos = useMemo(
        () => motivos.filter((m) => m.nivel > 1 && !m.padres.some((p) => porId.get(p)?.nivel === m.nivel - 1)),
        [motivos, porId]
    );
    // ---- Filtros ----
    const texto = normalizar(buscar.trim());
    const pasaEstado = (m: Motivo) => filtro === "todos" || (filtro === "activos" ? m.estado === 1 : m.estado === 0);
    const pasaTexto = (m: Motivo) => !texto || normalizar(m.nombre).includes(texto);
    const visible = (m: Motivo): boolean => (pasaEstado(m) && pasaTexto(m)) || (m.nivel < 3 && hijosDe(m.id_motivo).some(visible));
    const forzarAbierto = Boolean(texto) || filtro === "bajas";
    const conteo = {
        n2: motivos.filter((m) => m.nivel === 2 && m.estado === 1).length,
        n3: motivos.filter((m) => m.nivel === 3 && m.estado === 1).length,
        sueltos: huerfanos.filter((m) => m.estado === 1).length
    };
    const cambiarVista = (v: Vista) => setVista((actual) => (actual === v && v !== "arbol" ? "arbol" : v));
    // Lista plana para la vista por nivel / sin enlazar
    const planos = useMemo(() => {
        if (vista === "arbol") return [];
        const base =
            vista === "sueltos" ? huerfanos : motivos.filter((m) => m.nivel === (vista === "n2" ? 2 : 3));
        return base.filter((m) => pasaEstado(m) && pasaTexto(m)).sort((a, b) => a.nombre.localeCompare(b.nombre));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vista, motivos, huerfanos, filtro, texto]);
    const alternar = (clave: string) =>
        setAbiertos((s) => {
            const n = new Set(s);
            if (n.has(clave)) n.delete(clave);
            else n.add(clave);
            return n;
        });
    const subir = () => window.scrollTo({ top: 0, behavior: "smooth" });
    // ---- Alta / edición ----
    const abrirNuevo = (nivel: 2 | 3, padre?: number) => {
        setEnlazando(null);
        setForm({ tipo: "nuevo", nivel });
        setFNivel(nivel);
        setFNombre("");
        setFPadres(new Set(padre ? [padre] : []));
        setFBuscarPadre("");
        subir();
    };
    const abrirEditar = (m: Motivo) => {
        setEnlazando(null);
        setForm({ tipo: "editar", motivo: m });
        setFNivel(m.nivel === 3 ? 3 : 2);
        setFNombre(m.nombre);
        setFPadres(new Set(m.padres.filter((p) => porId.get(p)?.estado === 1)));
        setFBuscarPadre("");
        subir();
    };
    const editando = form?.tipo === "editar" ? form.motivo : null;
    const esNivel1 = editando?.nivel === 1;
    const nivelForm = editando ? editando.nivel : fNivel;
    const opcionesPadre = useMemo(() => {
        if (esNivel1) return [];
        const t = normalizar(fBuscarPadre.trim());
        return motivos
            .filter((m) => m.nivel === nivelForm - 1 && m.estado === 1)
            .filter((m) => !t || normalizar(m.nombre).includes(t) || fPadres.has(m.id_motivo))
            .sort((a, b) => a.nombre.localeCompare(b.nombre));
    }, [motivos, nivelForm, fBuscarPadre, fPadres, esNivel1]);
    const alternarPadre = (id: number) =>
        setFPadres((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });
    const nombreLimpio = fNombre.trim().replace(/\s+/g, " ");
    const listo = nombreLimpio.length >= 2 && nombreLimpio.length <= 100 && (esNivel1 || fPadres.size > 0) && !guardando;
    const guardar = async () => {
        if (!listo || !form) return;
        setGuardando(true);
        try {
            const padres = [...fPadres];
            const r =
                form.tipo === "nuevo"
                    ? await motivosService.crear({ nivel: fNivel, nombre: nombreLimpio, padres })
                    : await motivosService.actualizar(form.motivo.id_motivo, { nombre: nombreLimpio, padres });
            mostrar("exito", r.mensaje);
            (r.avisos ?? []).forEach((a) => mostrar("info", a));
            setForm(null);
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setGuardando(false);
        }
    };
    // ---- Enlazar existentes ----
    const abrirEnlazar = (padre: Motivo) => {
        setForm(null);
        setEnlazando(padre);
        setESel(new Set(hijosDe(padre.id_motivo).filter((h) => h.nivel === padre.nivel + 1).map((h) => h.id_motivo)));
        setEBuscar("");
        setESoloSueltos(false);
        subir();
    };
    const enlazadosAntes = useMemo(
        () => (enlazando ? new Set(hijosDe(enlazando.id_motivo).map((h) => h.id_motivo)) : new Set<number>()),
        [enlazando, hijosDe]
    );
    const opcionesEnlace = useMemo(() => {
        if (!enlazando) return [];
        const t = normalizar(eBuscar.trim());
        return motivos
            .filter((m) => m.nivel === enlazando.nivel + 1)
            .filter((m) => m.estado === 1 || enlazadosAntes.has(m.id_motivo))
            .filter((m) => !t || normalizar(m.nombre).includes(t))
            .filter((m) => !eSoloSueltos || !m.padres.some((p) => porId.get(p)?.nivel === enlazando.nivel))
            .sort((a, b) => {
                const sa = eSel.has(a.id_motivo) ? 0 : 1;
                const sb = eSel.has(b.id_motivo) ? 0 : 1;
                return sa - sb || a.nombre.localeCompare(b.nombre);
            });
        // eSel fuera de las dependencias a propósito: no reordenar mientras se palomea
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enlazando, motivos, eBuscar, eSoloSueltos, enlazadosAntes, porId]);
    const alternarEnlace = (id: number) =>
        setESel((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });
    const marcarVisibles = (marcar: boolean) =>
        setESel((s) => {
            const n = new Set(s);
            opcionesEnlace.forEach((o) => (marcar ? n.add(o.id_motivo) : n.delete(o.id_motivo)));
            return n;
        });
    const cambiosEnlace = enlazando
        ? {
              agregar: [...eSel].filter((id) => !enlazadosAntes.has(id)).length,
              quitar: [...enlazadosAntes].filter((id) => !eSel.has(id)).length
          }
        : { agregar: 0, quitar: 0 };
    const guardarEnlace = async () => {
        if (!enlazando || guardando) return;
        setGuardando(true);
        try {
            const r = await motivosService.enlazarHijos(enlazando.id_motivo, [...eSel]);
            mostrar("exito", r.mensaje);
            (r.avisos ?? []).forEach((a) => mostrar("info", a));
            setEnlazando(null);
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setGuardando(false);
        }
    };
    // Padres (del nivel inmediato anterior) de un motivo, en texto
    const padresTexto = (m: Motivo, excluir?: number) =>
        m.padres
            .filter((p) => p !== excluir && porId.get(p)?.nivel === m.nivel - 1)
            .map((p) => porId.get(p)?.nombre)
            .filter(Boolean)
            .join(" · ");
    // ---- Baja / borrado ----
    const confirmar = async () => {
        if (!confirmando) return;
        const { tipo, motivo } = confirmando;
        try {
            const r =
                tipo === "borrar"
                    ? await motivosService.eliminar(motivo.id_motivo)
                    : await motivosService.cambiarEstado(motivo.id_motivo, motivo.estado === 1 ? 0 : 1);
            mostrar("exito", r.mensaje);
            (r.avisos ?? []).forEach((a) => mostrar("info", a));
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setConfirmando(null);
        }
    };
    // ---- Acciones de una fila ----
    // Enlazar, Nuevo nivel 3 y Editar con puede_editar; Baja/Reactivar y Borrar con puede_baja
    const acciones = (m: Motivo) =>
        (puedeEditar || puedeBaja) && (
            <>
                {puedeEditar && m.nivel === 2 && m.estado === 1 && (
                    <>
                        <button
                            type="button"
                            className="boton-icono"
                            onClick={() => abrirEnlazar(m)}
                            title="Enlazar motivos de nivel 3 que ya existen"
                            aria-label={`Enlazar nivel 3 a ${m.nombre}`}
                        >
                            <Link2 size={18} />
                        </button>
                        <button
                            type="button"
                            className="boton-icono"
                            onClick={() => abrirNuevo(3, m.id_motivo)}
                            title="Crear motivo de nivel 3"
                            aria-label={`Crear nivel 3 en ${m.nombre}`}
                        >
                            <Plus size={18} />
                        </button>
                    </>
                )}
                {puedeEditar && (
                    <button type="button" className="boton-icono" onClick={() => abrirEditar(m)} title="Editar" aria-label={`Editar ${m.nombre}`}>
                        <Pencil size={18} />
                    </button>
                )}
                {puedeBaja && (
                    <button
                        type="button"
                        className="boton-icono"
                        onClick={() => setConfirmando({ tipo: "estado", motivo: m })}
                        title={m.estado === 1 ? "Dar de baja" : "Reactivar"}
                        aria-label={m.estado === 1 ? `Dar de baja ${m.nombre}` : `Reactivar ${m.nombre}`}
                    >
                        <Power size={18} />
                    </button>
                )}
                {puedeBaja && m.usos === 0 && m.hijos === 0 && (
                    <button
                        type="button"
                        className="boton-icono boton-icono--peligro"
                        onClick={() => setConfirmando({ tipo: "borrar", motivo: m })}
                        title="Borrar"
                        aria-label={`Borrar ${m.nombre}`}
                    >
                        <Trash2 size={18} />
                    </button>
                )}
            </>
        );
    const filaMotivo = (m: Motivo, clave: string, sangria: number, expandible: boolean, abierto: boolean, conPadres = false) => (
        <tr key={clave} className={m.estado === 0 ? "fila--baja" : ""}>
            <td data-etiqueta="Motivo">
                <div style={{ display: "flex", alignItems: "center", gap: 6, paddingLeft: sangria }}>
                    {expandible ? (
                        <button
                            type="button"
                            className="boton-icono"
                            onClick={() => alternar(clave)}
                            aria-expanded={abierto}
                            aria-label={abierto ? "Ocultar nivel 3" : "Ver nivel 3"}
                        >
                            {abierto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>
                    ) : (
                        <span style={{ width: 30, display: "inline-block" }} aria-hidden="true" />
                    )}
                    <span style={{ fontWeight: m.nivel === 2 ? 600 : 400 }}>{m.nombre}</span>
                </div>
            </td>
            <td data-etiqueta="Nivel">
                <span className={`chip ${m.nivel === 2 ? "chip--azul" : "chip--gris"}`}>{NIVEL_TEXTO[m.nivel]}</span>
            </td>
            {conPadres && (
                <td data-etiqueta="Depende de">
                    {padresTexto(m) || <span className="chip chip--ambar">Sin enlazar</span>}
                </td>
            )}
            <td data-etiqueta="Debajo">{m.nivel === 2 ? m.hijos : "—"}</td>
            <td data-etiqueta="Fletes">{m.usos}</td>
            <td data-etiqueta="Estado">
                <span className={`chip ${m.estado === 1 ? "chip--verde" : "chip--gris"}`}>{m.estado === 1 ? "Activo" : "Baja"}</span>
            </td>
            <td className="acciones">{acciones(m)}</td>
        </tr>
    );
    // Filas de un nivel 1: sus nivel 2 y, desplegados, sus nivel 3
    const filasDe = (n1: Motivo) =>
        hijosDe(n1.id_motivo)
            .filter((n2) => n2.nivel === 2 && visible(n2))
            .flatMap((n2) => {
                const clave = `${n1.id_motivo}-${n2.id_motivo}`;
                const n3 = hijosDe(n2.id_motivo).filter((x) => x.nivel === 3 && visible(x));
                const abierto = forzarAbierto || abiertos.has(clave);
                return [
                    filaMotivo(n2, clave, 0, n3.length > 0, abierto),
                    ...(abierto ? n3.map((x) => filaMotivo(x, `${clave}-${x.id_motivo}`, 36, false, false)) : [])
                ];
            });
    const tabla = (filas: ReactElement[], conPadres = false) => (
        <div className="tabla-contenedor">
            <table className="tabla tabla--crud">
                <thead>
                    <tr>
                        <th>Motivo</th>
                        <th>Nivel</th>
                        {conPadres && <th>Depende de</th>}
                        <th>Debajo</th>
                        <th>Fletes</th>
                        <th>Estado</th>
                        <th className="acciones">Acciones</th>
                    </tr>
                </thead>
                <tbody>{filas}</tbody>
            </table>
        </div>
    );
    const huerfanosVisibles = huerfanos.filter((m) => pasaEstado(m) && pasaTexto(m));
    const n1Visibles = nivel1.filter((n1) => (!texto && filtro !== "bajas" ? true : filasDe(n1).length > 0 || pasaTexto(n1)));
    const nada =
        !cargando &&
        !error &&
        (vista === "arbol" ? n1Visibles.length === 0 && huerfanosVisibles.length === 0 : planos.length === 0);
    return (
        <div className="crud">
            <EncabezadoPagina titulo="Motivos de desviación" subtitulo="Explicación por niveles de los fletes fuera de presupuesto o no planeados">
                {puedeEditar && (
                    <button type="button" className="boton-encabezado boton-encabezado--primario" onClick={() => abrirNuevo(2)}>
                        <Plus size={18} />
                        <span>Nuevo motivo</span>
                    </button>
                )}
            </EncabezadoPagina>
            {/* Resumen (clic = filtrar por nivel) */}
            <section className="crud__resumen">
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${vista === "n2" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => cambiarVista("n2")}
                    title={vista === "n2" ? "Quitar filtro" : "Ver solo nivel 2"}
                    aria-pressed={vista === "n2"}
                >
                    <ListTree size={22} />
                    <div>
                        <strong>{conteo.n2}</strong>
                        <span>Nivel 2 activos</span>
                    </div>
                </button>
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${vista === "n3" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => cambiarVista("n3")}
                    title={vista === "n3" ? "Quitar filtro" : "Ver solo nivel 3"}
                    aria-pressed={vista === "n3"}
                >
                    <GitBranch size={22} />
                    <div>
                        <strong>{conteo.n3}</strong>
                        <span>Nivel 3 activos</span>
                    </div>
                </button>
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${conteo.sueltos > 0 ? "mini-kpi--ambar" : ""} ${vista === "sueltos" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => cambiarVista("sueltos")}
                    title={vista === "sueltos" ? "Quitar filtro" : "Ver solo los sin enlazar"}
                    aria-pressed={vista === "sueltos"}
                >
                    <Link2 size={22} />
                    <div>
                        <strong>{conteo.sueltos}</strong>
                        <span>Sin enlazar</span>
                    </div>
                </button>
            </section>
            {/* Enlazar existentes */}
            {enlazando && (
                <section className="panel">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                        <div>
                            <h3 style={{ margin: 0 }}>Enlazar motivos de {NIVEL_TEXTO[enlazando.nivel + 1].toLowerCase()}</h3>
                            <p className="importacion__nota" style={{ margin: "4px 0 0" }}>
                                Debajo de <strong>{enlazando.nombre}</strong>. Palomea los que van ahí; quita la palomita para desenlazar. Un
                                motivo puede estar debajo de varios.
                            </p>
                        </div>
                        <button type="button" className="boton-icono" onClick={() => setEnlazando(null)} title="Cerrar" aria-label="Cerrar">
                            <X size={18} />
                        </button>
                    </div>
                    <div className="crud__barra" style={{ marginTop: 12 }}>
                        <label className="buscador">
                            <Search size={18} />
                            <input
                                type="search"
                                value={eBuscar}
                                onChange={(e) => setEBuscar(e.target.value)}
                                placeholder={`Buscar motivo de ${NIVEL_TEXTO[enlazando.nivel + 1].toLowerCase()}…`}
                                aria-label="Buscar motivo"
                                autoFocus
                            />
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", whiteSpace: "nowrap" }}>
                            <input type="checkbox" checked={eSoloSueltos} onChange={(e) => setESoloSueltos(e.target.checked)} style={CASILLA} />
                            <span>Solo sin enlazar</span>
                        </label>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", margin: "4px 0 8px" }}>
                        <small style={{ opacity: 0.75 }}>
                            {eSel.size} seleccionado(s) · {opcionesEnlace.length} en la lista
                        </small>
                        <button type="button" className="enlace enlace--verde" onClick={() => marcarVisibles(true)} disabled={!opcionesEnlace.length}>
                            Marcar los de la lista
                        </button>
                        <button type="button" className="enlace" onClick={() => marcarVisibles(false)} disabled={!opcionesEnlace.length}>
                            Desmarcar los de la lista
                        </button>
                    </div>
                    {opcionesEnlace.length === 0 ? (
                        <p className="importacion__nota">Nada coincide.</p>
                    ) : (
                        <div
                            style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                                gap: 4,
                                maxHeight: 380,
                                overflowY: "auto",
                                padding: 4,
                                border: "1px solid var(--color-borde, #d0d7d4)",
                                borderRadius: 8
                            }}
                        >
                            {opcionesEnlace.map((o) => {
                                const otros = padresTexto(o, enlazando.id_motivo);
                                return (
                                    <OpcionCasilla key={o.id_motivo} marcada={eSel.has(o.id_motivo)} onCambiar={() => alternarEnlace(o.id_motivo)}>
                                        <>
                                            <span style={{ display: "block" }}>
                                                {o.nombre}
                                                {o.estado === 0 && <em style={{ opacity: 0.6 }}> · baja</em>}
                                            </span>
                                            <small style={{ display: "block", opacity: 0.65 }}>
                                                {otros ? `También en: ${otros}` : "Sin enlazar"}
                                            </small>
                                        </>
                                    </OpcionCasilla>
                                );
                            })}
                        </div>
                    )}
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 16 }}>
                        <small style={{ opacity: 0.75 }}>
                            {cambiosEnlace.agregar} por enlazar · {cambiosEnlace.quitar} por quitar
                        </small>
                        <button
                            type="button"
                            className="boton boton--primario boton--auto"
                            disabled={guardando || (cambiosEnlace.agregar === 0 && cambiosEnlace.quitar === 0)}
                            onClick={guardarEnlace}
                        >
                            {guardando ? "Guardando…" : "Guardar enlaces"}
                        </button>
                    </div>
                </section>
            )}
            {/* Alta / edición */}
            {form && (
                <section className="panel">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <h3 style={{ margin: 0 }}>
                            {editando ? `Editar motivo · ${NIVEL_TEXTO[editando.nivel]}` : `Nuevo motivo · ${NIVEL_TEXTO[fNivel]}`}
                        </h3>
                        <button type="button" className="boton-icono" onClick={() => setForm(null)} title="Cerrar" aria-label="Cerrar formulario">
                            <X size={18} />
                        </button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 12 }}>
                        {!editando && (
                            <label className="campo">
                                <span>
                                    Nivel <em className="campo__requerido">*</em>
                                </span>
                                <select
                                    className="selector"
                                    value={fNivel}
                                    onChange={(e) => {
                                        setFNivel(Number(e.target.value) as 2 | 3);
                                        setFPadres(new Set());
                                    }}
                                >
                                    <option value={2}>Nivel 2 (depende de nivel 1)</option>
                                    <option value={3}>Nivel 3 (depende de nivel 2)</option>
                                </select>
                            </label>
                        )}
                        <label className="campo" style={{ gridColumn: editando ? "1 / -1" : "span 2" }}>
                            <span>
                                Nombre <em className="campo__requerido">*</em>
                            </span>
                            <input
                                type="text"
                                maxLength={100}
                                value={fNombre}
                                onChange={(e) => setFNombre(e.target.value)}
                                placeholder="Ej. ESTADÍAS POR CITA"
                                autoFocus
                            />
                        </label>
                    </div>
                    {esNivel1 ? (
                        <p className="importacion__nota" style={{ marginTop: 8 }}>
                            Este motivo lo usa el sistema (clave <strong>{editando?.clave}</strong>): solo cambia su nombre. Para ponerle motivos
                            debajo usa <strong>Enlazar existentes</strong>.
                        </p>
                    ) : (
                        <fieldset style={{ marginTop: 12, border: "none", padding: 0 }}>
                            <legend style={{ marginBottom: 6, fontWeight: 600 }}>
                                Depende de ({NIVEL_TEXTO[nivelForm - 1]}) <em className="campo__requerido">*</em>
                            </legend>
                            {nivelForm === 3 && (
                                <label className="buscador" style={{ marginBottom: 8 }}>
                                    <Search size={18} />
                                    <input
                                        type="search"
                                        value={fBuscarPadre}
                                        onChange={(e) => setFBuscarPadre(e.target.value)}
                                        placeholder="Buscar motivo de nivel 2…"
                                        aria-label="Buscar motivo de nivel 2"
                                    />
                                </label>
                            )}
                            {opcionesPadre.length === 0 ? (
                                <p className="importacion__nota">
                                    No hay motivos de {NIVEL_TEXTO[nivelForm - 1].toLowerCase()} activos{fBuscarPadre ? " que coincidan" : ""}.
                                </p>
                            ) : (
                                <div
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                                        gap: 4,
                                        maxHeight: 260,
                                        overflowY: "auto"
                                    }}
                                >
                                    {opcionesPadre.map((p) => (
                                        <OpcionCasilla key={p.id_motivo} marcada={fPadres.has(p.id_motivo)} onCambiar={() => alternarPadre(p.id_motivo)}>
                                            {p.nombre}
                                        </OpcionCasilla>
                                    ))}
                                </div>
                            )}
                            {fPadres.size === 0 && <small className="campo__mensaje">Elige al menos uno.</small>}
                        </fieldset>
                    )}
                    {editando && editando.usos > 0 && (
                        <p className="modal__advertencia" style={{ marginTop: 8 }}>
                            {editando.usos} flete(s) ya usan este motivo: verán el nombre nuevo.
                        </p>
                    )}
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                        <button type="button" className="boton boton--primario boton--auto" disabled={!listo} onClick={guardar}>
                            {guardando ? "Guardando…" : editando ? "Guardar cambios" : "Crear motivo"}
                        </button>
                    </div>
                </section>
            )}
            {/* Barra */}
            <section className="panel">
                <div className="crud__barra">
                    <label className="buscador">
                        <Search size={18} />
                        <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar motivo…" />
                    </label>
                    <div className="segmentado" role="tablist" aria-label="Nivel">
                        {(
                            [
                                ["arbol", "Árbol"],
                                ["n2", "Nivel 2"],
                                ["n3", "Nivel 3"],
                                ["sueltos", "Sin enlazar"]
                            ] as [Vista, string][]
                        ).map(([valor, etiqueta]) => (
                            <button
                                key={valor}
                                type="button"
                                role="tab"
                                aria-selected={vista === valor}
                                className={vista === valor ? "activo" : ""}
                                onClick={() => setVista(valor)}
                            >
                                {etiqueta}
                            </button>
                        ))}
                    </div>
                    <div className="segmentado" role="tablist" aria-label="Estado">
                        {(
                            [
                                ["activos", "Activos"],
                                ["bajas", "Bajas"],
                                ["todos", "Todos"]
                            ] as [Filtro, string][]
                        ).map(([valor, etiqueta]) => (
                            <button
                                key={valor}
                                type="button"
                                role="tab"
                                aria-selected={filtro === valor}
                                className={filtro === valor ? "activo" : ""}
                                onClick={() => setFiltro(valor)}
                            >
                                {etiqueta}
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
                {cargando && motivos.length === 0 && (
                    <div className="crud__vacio">
                        <div className="spinner" />
                        <p>Cargando motivos…</p>
                    </div>
                )}
                {nada && (
                    <div className="crud__vacio">
                        <ListTree size={40} />
                        <p>{texto ? `Ningún motivo coincide con "${buscar}".` : "No hay motivos en este filtro."}</p>
                    </div>
                )}
            </section>
            {/* Vista por nivel / sin enlazar: lista plana */}
            {vista !== "arbol" && planos.length > 0 && (
                <section className="panel">
                    <h3 style={{ margin: 0 }}>
                        {vista === "sueltos" ? "Sin enlazar" : `Motivos de ${NIVEL_TEXTO[vista === "n2" ? 2 : 3].toLowerCase()}`} ({planos.length})
                    </h3>
                    <p className="importacion__nota" style={{ margin: "4px 0 12px" }}>
                        {vista === "sueltos"
                            ? "No cuelgan de ningún motivo del nivel anterior. Enlázalos desde su padre con «Enlazar existentes» o edítalos uno por uno."
                            : "Lista plana del nivel. En «Depende de» ves de qué motivos cuelga cada uno."}
                    </p>
                    {tabla(
                        planos.map((m) => filaMotivo(m, `p-${m.id_motivo}`, 0, false, false, true)),
                        true
                    )}
                </section>
            )}
            {/* Árbol: un panel por cada nivel 1 */}
            {vista === "arbol" && n1Visibles.map((n1) => {
                const filas = filasDe(n1);
                return (
                    <section key={n1.id_motivo} className="panel">
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <h3 style={{ margin: 0 }}>{n1.nombre}</h3>
                                <span className="chip chip--verde">Nivel 1</span>
                                {n1.clave && <span className="chip chip--gris mono">{n1.clave}</span>}
                                <small style={{ opacity: 0.7 }}>
                                    {n1.hijos} motivo(s) de nivel 2 · {n1.usos} flete(s)
                                </small>
                            </div>
                            {puedeEditar && (
                                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                                    <button type="button" className="enlace enlace--verde" onClick={() => abrirEnlazar(n1)}>
                                        <Link2 size={14} /> Enlazar existentes
                                    </button>
                                    <button type="button" className="enlace enlace--verde" onClick={() => abrirNuevo(2, n1.id_motivo)}>
                                        <Plus size={14} /> Nuevo nivel 2
                                    </button>
                                    <button
                                        type="button"
                                        className="boton-icono"
                                        onClick={() => abrirEditar(n1)}
                                        title="Cambiar nombre"
                                        aria-label={`Cambiar nombre de ${n1.nombre}`}
                                    >
                                        <Pencil size={18} />
                                    </button>
                                </div>
                            )}
                        </div>
                        {filas.length > 0 ? (
                            <div style={{ marginTop: 12 }}>{tabla(filas)}</div>
                        ) : (
                            <p className="importacion__nota" style={{ marginTop: 8 }}>
                                {texto || filtro !== "activos"
                                    ? "Nada en este filtro."
                                    : "Sin motivos de nivel 2: al capturar se aceptan todos los de nivel 2. Usa «Enlazar existentes»."}
                            </p>
                        )}
                    </section>
                );
            })}
            {/* Motivos sin padre */}
            {vista === "arbol" && huerfanosVisibles.length > 0 && (
                <section className="panel">
                    <h3 style={{ margin: 0 }}>Sin enlazar ({huerfanosVisibles.length})</h3>
                    <p className="importacion__nota" style={{ margin: "4px 0 12px" }}>
                        No cuelgan de ningún motivo del nivel anterior. Enlázalos desde su padre con <strong>Enlazar existentes</strong> o edítalos
                        uno por uno.
                    </p>
                    {tabla(huerfanosVisibles.map((m) => filaMotivo(m, `h-${m.id_motivo}`, 0, false, false)))}
                </section>
            )}
            {confirmando && (
                <ModalConfirmar
                    titulo={
                        confirmando.tipo === "borrar" ? "Borrar motivo" : confirmando.motivo.estado === 1 ? "Dar de baja motivo" : "Reactivar motivo"
                    }
                    etiquetaConfirmar={confirmando.tipo === "borrar" ? "Borrar" : confirmando.motivo.estado === 1 ? "Dar de baja" : "Reactivar"}
                    tono="primario"
                    descripcion={
                        <p>
                            {confirmando.tipo === "borrar"
                                ? `Se borra "${confirmando.motivo.nombre}". Ningún flete lo usa.`
                                : confirmando.motivo.estado === 1
                                  ? `"${confirmando.motivo.nombre}" deja de salir en los combos. Los fletes que ya lo usan lo conservan.${
                                        confirmando.motivo.hijos > 0 ? ` Tiene ${confirmando.motivo.hijos} motivo(s) debajo: siguen activos.` : ""
                                    }`
                                  : `"${confirmando.motivo.nombre}" vuelve a salir en los combos.`}
                        </p>
                    }
                    onConfirmar={confirmar}
                    onCerrar={() => setConfirmando(null)}
                />
            )}
            <Avisos avisos={avisos} onCerrar={quitar} />
        </div>
    );
}
