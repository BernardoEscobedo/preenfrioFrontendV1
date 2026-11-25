import { useEffect, useMemo, useState } from "react";
import { Copy, KeyRound, MapPin, Search, ShieldCheck, Snowflake, Warehouse } from "lucide-react";
import Modal from "../ui/Modal";
import { mensajeError } from "../../api/axios";
import * as permisosService from "../../services/permisos.service";
import { normalizar } from "../../utils/formato";
import type { AsignacionUsuario, CatalogoPermisos, Permiso } from "../../types/permisos";

// ============================================================================
// PERMISOS DE UN USUARIO · solo admin
// ============================================================================
// Se asigna a mano, todo empieza vacío:
//   · Administrador   acceso a todo (no necesita lo demás)
//   · Zonas           una o varias
//   · Cámaras         solo de las zonas asignadas
//   · Módulos         por acción. Toda acción lleva también "Ver";
//                     quitar "Ver" quita las acciones del módulo.
// "Copiar de otro usuario" trae sus zonas, cámaras y módulos al formulario
// (no guarda hasta que le des Guardar).
// ============================================================================

const CASILLA = { width: 16, height: 16, minWidth: 16, margin: 0, padding: 0, flex: "0 0 auto", cursor: "pointer" } as const;

interface Modulo {
    modulo: string;
    nombre: string;
    grupo: string;
    acciones: Permiso[];
    ver: Permiso | null;
}

interface Props {
    id_usuario: number;
    /** id del admin en sesión, para avisar si se quita su propio acceso */
    id_usuario_sesion?: number | null;
    onCerrar: () => void;
    onGuardado: (mensaje: string, avisos: string[]) => void;
}

export default function ModalPermisos({ id_usuario, id_usuario_sesion, onCerrar, onGuardado }: Props) {
    const [cat, setCat] = useState<CatalogoPermisos | null>(null);
    const [usuario, setUsuario] = useState<AsignacionUsuario | null>(null);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [aviso, setAviso] = useState("");

    const [esAdmin, setEsAdmin] = useState(false);
    const [permisos, setPermisos] = useState<Set<number>>(new Set());
    const [zonas, setZonas] = useState<Set<number>>(new Set());
    const [camaras, setCamaras] = useState<Set<number>>(new Set());
    const [buscar, setBuscar] = useState("");
    const [copiarDe, setCopiarDe] = useState("");

    useEffect(() => {
        let vivo = true;
        Promise.all([permisosService.getCatalogo(), permisosService.getUsuario(id_usuario)])
            .then(([c, u]) => {
                if (!vivo) return;
                setCat(c);
                setUsuario(u);
                setEsAdmin(Boolean(u.es_admin));
                setPermisos(new Set(u.permisos));
                setZonas(new Set(u.zonas));
                setCamaras(new Set(u.camaras));
            })
            .catch((e) => vivo && setError(mensajeError(e)))
            .finally(() => vivo && setCargando(false));
        return () => {
            vivo = false;
        };
    }, [id_usuario]);

    // ---- Módulos agrupados ----
    const modulos = useMemo<Modulo[]>(() => {
        const m = new Map<string, Modulo>();
        for (const p of cat?.permisos ?? []) {
            const x = m.get(p.modulo) ?? { modulo: p.modulo, nombre: p.modulo_nombre, grupo: p.grupo, acciones: [], ver: null };
            if (p.accion === "ver") x.ver = p;
            else x.acciones.push(p);
            m.set(p.modulo, x);
        }
        return [...m.values()];
    }, [cat]);

    const grupos = useMemo(() => {
        const t = normalizar(buscar.trim());
        const visibles = t
            ? modulos.filter((m) => normalizar(`${m.nombre} ${m.grupo} ${m.acciones.map((a) => a.nombre).join(" ")}`).includes(t))
            : modulos;
        const g = new Map<string, Modulo[]>();
        visibles.forEach((m) => g.set(m.grupo, [...(g.get(m.grupo) ?? []), m]));
        return [...g.entries()];
    }, [modulos, buscar]);

    const idsDe = (m: Modulo) => [...(m.ver ? [m.ver.id_permiso] : []), ...m.acciones.map((a) => a.id_permiso)];

    // Toda acción lleva "Ver"; quitar "Ver" quita todo el módulo
    const alternarPermiso = (m: Modulo, p: Permiso) =>
        setPermisos((s) => {
            const n = new Set(s);
            if (n.has(p.id_permiso)) {
                if (p.accion === "ver") idsDe(m).forEach((id) => n.delete(id));
                else n.delete(p.id_permiso);
            } else {
                n.add(p.id_permiso);
                if (m.ver) n.add(m.ver.id_permiso);
            }
            return n;
        });

    const alternarModulo = (m: Modulo) =>
        setPermisos((s) => {
            const n = new Set(s);
            const ids = idsDe(m);
            const todos = ids.every((id) => n.has(id));
            ids.forEach((id) => (todos ? n.delete(id) : n.add(id)));
            return n;
        });

    const alternarGrupo = (lista: Modulo[], marcar: boolean) =>
        setPermisos((s) => {
            const n = new Set(s);
            lista.flatMap(idsDe).forEach((id) => (marcar ? n.add(id) : n.delete(id)));
            return n;
        });

    // Quitar una zona quita sus cámaras
    const alternarZona = (id: number) => {
        setZonas((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });
        if (zonas.has(id)) {
            setCamaras((s) => {
                const n = new Set(s);
                (cat?.camaras ?? []).filter((c) => c.id_zona === id).forEach((c) => n.delete(c.id_camara));
                return n;
            });
        }
    };

    const alternarCamara = (id: number) =>
        setCamaras((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });

    const camarasPorZona = useMemo(() => {
        const g = new Map<number, CatalogoPermisos["camaras"]>();
        (cat?.camaras ?? []).filter((c) => zonas.has(c.id_zona)).forEach((c) => g.set(c.id_zona, [...(g.get(c.id_zona) ?? []), c]));
        return [...g.entries()];
    }, [cat, zonas]);

    // ---- Copiar de otro usuario (solo llena el formulario) ----
    const copiar = async () => {
        if (!copiarDe) return;
        setError("");
        try {
            const otro = await permisosService.getUsuario(Number(copiarDe));
            setPermisos(new Set(otro.permisos));
            setZonas(new Set(otro.zonas));
            setCamaras(new Set(otro.camaras));
            setAviso(`Se copiaron zonas, cámaras y módulos de ${otro.usuario}. Revisa y guarda.`);
        } catch (e) {
            setError(mensajeError(e));
        }
    };

    const guardar = async () => {
        setGuardando(true);
        setError("");
        try {
            const r = await permisosService.guardar(id_usuario, {
                es_admin: esAdmin,
                permisos: [...permisos],
                zonas: [...zonas],
                camaras: [...camaras].filter((id) => esAdmin || (cat?.camaras ?? []).some((c) => c.id_camara === id && zonas.has(c.id_zona)))
            });
            onGuardado(r.mensaje, r.avisos ?? []);
        } catch (e) {
            setError(mensajeError(e));
            setGuardando(false);
        }
    };

    const totalModulos = modulos.filter((m) => idsDe(m).some((id) => permisos.has(id))).length;
    const esYo = id_usuario_sesion != null && Number(id_usuario_sesion) === Number(id_usuario);

    return (
        <Modal
            titulo={usuario ? `Permisos de ${usuario.usuario}` : "Permisos"}
            subtitulo={usuario ? `${usuario.nombre} · ${usuario.puesto}` : undefined}
            onCerrar={onCerrar}
            bloqueado={guardando}
            pie={
                <>
                    <button type="button" className="boton boton--claro" onClick={onCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="button" className="boton boton--primario" onClick={guardar} disabled={guardando || cargando || !usuario}>
                        {guardando ? <span className="spinner spinner--chico" /> : "Guardar permisos"}
                    </button>
                </>
            }
        >
            {cargando ? (
                <div className="crud__vacio">
                    <div className="spinner" />
                    <p>Cargando permisos…</p>
                </div>
            ) : !cat || !usuario ? (
                <div className="alerta alerta--error">{error || "No se pudieron cargar los permisos"}</div>
            ) : (
                <div style={{ display: "grid", gap: 16 }}>
                    {error && <div className="alerta alerta--error">{error}</div>}
                    {aviso && <div className="alerta alerta--aviso">{aviso}</div>}

                    {/* ---- Administrador ---- */}
                    <label
                        style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 10,
                            padding: 12,
                            borderRadius: 10,
                            cursor: "pointer",
                            border: "1px solid var(--color-borde, #d0d7d4)",
                            background: esAdmin ? "rgba(46,125,90,.10)" : "transparent"
                        }}
                    >
                        <input type="checkbox" checked={esAdmin} onChange={(e) => setEsAdmin(e.target.checked)} style={{ ...CASILLA, marginTop: 3 }} />
                        <span>
                            <strong>
                                <ShieldCheck size={16} className="icono-en-linea" /> Administrador
                            </strong>
                            <small style={{ display: "block", opacity: 0.75 }}>
                                Acceso a todo: todas las zonas, cámaras, módulos y acciones, y es el único que asigna permisos.
                            </small>
                            {esYo && !esAdmin && usuario.es_admin && (
                                <small style={{ display: "block", color: "#b45309", fontWeight: 600 }}>
                                    Te estás quitando el acceso de administrador.
                                </small>
                            )}
                        </span>
                    </label>

                    {esAdmin ? (
                        <p className="importacion__nota">Como administrador no necesita zonas, cámaras ni módulos asignados.</p>
                    ) : (
                        <>
                            {/* ---- Copiar ---- */}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end" }}>
                                <label className="campo" style={{ flex: "1 1 240px" }}>
                                    <span>Copiar de otro usuario</span>
                                    <select className="selector" value={copiarDe} onChange={(e) => setCopiarDe(e.target.value)}>
                                        <option value="">Selecciona…</option>
                                        {cat.usuarios
                                            .filter((x) => x.id_usuario !== id_usuario && !x.es_admin)
                                            .map((x) => (
                                                <option key={x.id_usuario} value={x.id_usuario}>
                                                    {x.nombre} ({x.usuario}) · {x.puesto}
                                                </option>
                                            ))}
                                    </select>
                                </label>
                                <button type="button" className="boton boton--claro boton--auto" onClick={copiar} disabled={!copiarDe}>
                                    <Copy size={16} /> Copiar
                                </button>
                            </div>

                            {/* ---- Zonas ---- */}
                            <section>
                                <strong>
                                    <MapPin size={16} className="icono-en-linea" /> Zonas
                                </strong>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                                    {cat.zonas.map((z) => (
                                        <label
                                            key={z.id_zona}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                gap: 8,
                                                padding: "6px 12px",
                                                borderRadius: 999,
                                                cursor: "pointer",
                                                border: "1px solid var(--color-borde, #d0d7d4)",
                                                background: zonas.has(z.id_zona) ? "rgba(46,125,90,.12)" : "transparent"
                                            }}
                                        >
                                            <input type="checkbox" checked={zonas.has(z.id_zona)} onChange={() => alternarZona(z.id_zona)} style={CASILLA} />
                                            {z.nombre}
                                        </label>
                                    ))}
                                </div>
                                {zonas.size === 0 && <small className="campo__ayuda">Sin zona no ve información operativa.</small>}
                            </section>

                            {/* ---- Cámaras ---- */}
                            <section>
                                <strong>
                                    <Snowflake size={16} className="icono-en-linea" /> Cámaras
                                </strong>
                                {camarasPorZona.length === 0 ? (
                                    <small className="campo__ayuda" style={{ display: "block" }}>
                                        Elige primero las zonas.
                                    </small>
                                ) : (
                                    camarasPorZona.map(([idZona, lista]) => (
                                        <div key={idZona} style={{ marginTop: 6 }}>
                                            <small style={{ opacity: 0.7 }}>{lista[0]?.zona}</small>
                                            <div
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                                                    gap: 4,
                                                    marginTop: 4
                                                }}
                                            >
                                                {lista.map((c) => (
                                                    <label key={c.id_camara} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={camaras.has(c.id_camara)}
                                                            onChange={() => alternarCamara(c.id_camara)}
                                                            style={CASILLA}
                                                        />
                                                        {c.tipo_camara === 2 ? <Warehouse size={14} /> : <Snowflake size={14} />}
                                                        {c.nombre_camara}
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </section>

                            {/* ---- Módulos ---- */}
                            <section>
                                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                    <strong>
                                        <KeyRound size={16} className="icono-en-linea" /> Módulos y acciones
                                        <small style={{ opacity: 0.7, fontWeight: 400 }}> · {totalModulos} módulo(s)</small>
                                    </strong>
                                    <label className="buscador" style={{ maxWidth: 260 }}>
                                        <Search size={16} />
                                        <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar módulo o acción…" />
                                    </label>
                                </div>

                                {grupos.map(([grupo, lista]) => {
                                    const todos = lista.flatMap(idsDe).every((id) => permisos.has(id));
                                    return (
                                        <div key={grupo} style={{ marginTop: 12 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                <small style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, opacity: 0.75 }}>{grupo}</small>
                                                <button type="button" className="enlace enlace--verde" onClick={() => alternarGrupo(lista, !todos)}>
                                                    {todos ? "Quitar todo" : "Marcar todo"}
                                                </button>
                                            </div>
                                            <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
                                                {lista.map((m) => {
                                                    const ids = idsDe(m);
                                                    const marcados = ids.filter((id) => permisos.has(id)).length;
                                                    return (
                                                        <div
                                                            key={m.modulo}
                                                            style={{
                                                                padding: "8px 10px",
                                                                borderRadius: 8,
                                                                border: "1px solid var(--color-borde, #e3e8e6)",
                                                                background: marcados ? "rgba(46,125,90,.06)" : "transparent"
                                                            }}
                                                        >
                                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                                                <strong style={{ fontSize: 14 }}>{m.nombre}</strong>
                                                                <button type="button" className="enlace enlace--verde" onClick={() => alternarModulo(m)}>
                                                                    {marcados === ids.length ? "Quitar" : "Todo"}
                                                                </button>
                                                            </div>
                                                            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 4 }}>
                                                                {[...(m.ver ? [m.ver] : []), ...m.acciones].map((p) => (
                                                                    <label key={p.id_permiso} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={permisos.has(p.id_permiso)}
                                                                            onChange={() => alternarPermiso(m, p)}
                                                                            style={CASILLA}
                                                                        />
                                                                        <span style={{ fontSize: 14 }}>{p.nombre}</span>
                                                                    </label>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                                {grupos.length === 0 && <p className="importacion__nota">Nada coincide con "{buscar}".</p>}
                                <small className="campo__ayuda" style={{ display: "block", marginTop: 8 }}>
                                    Usuarios y Bajas e historial son solo del administrador.
                                </small>
                            </section>
                        </>
                    )}
                </div>
            )}
        </Modal>
    );
}
