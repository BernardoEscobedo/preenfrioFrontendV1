import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Pencil, Plus, RefreshCw, Search, Trash2, Truck, X } from "lucide-react";
import ModalConfirmar from "../ui/ModalConfirmar";
import { mensajeError } from "../../api/axios";
import * as fleteService from "../../services/fletePlaneado.service";
import { fechaCorta, normalizar } from "../../utils/formato";
import type { TipoAviso } from "../../hooks/useAvisos";
import type { CatalogosFlete, DatosFlete, FleteBorrador, LineaFlete, Tarifa } from "../../types/fletePlaneado";

// ============================================================================
// PLANEAR FLETE · COLIMA (pestaña de Asignar cámara)
// ============================================================================
// El coordinador junta líneas de producción de Colima que van al MISMO CEDIS
// (pueden ser de varias fincas y días, en cámara rentada o directo de finca)
// y les planea UN flete: línea fletera, TIPO DE UNIDAD (sencillo o caja
// full), fecha de carga, monto del viaje, gastos adicionales y motivos si
// pasa la tarifa.
//
// VIAJES ADICIONALES (p. ej. LOCAL con otra línea fletera): cada uno tiene
// su propia OC, NO lleva tarifa y SIEMPRE es desviación (no planeado), así
// que pide motivos de nivel 2 y 3 y pasa por autorización al confirmar el
// despacho.
//
// Se guarda en BORRADOR: el número de OC es el id_flete. Mientras siga en
// borrador se corrige o se cancela. Al confirmar el despacho se liga a él y
// ya no se corrige.
//
// DESVIACIÓN DEL VIAJE = (viaje + gastos adicionales) − tarifa. Si pasa la
// tarifa o no hay tarifa, los motivos de nivel 2 y 3 son obligatorios.
// ============================================================================

interface Fila {
    id_produccion: number;
    codigo_lote: string | null;
    fecha_empaque: string;
    nombre_finca: string;
    codigo_finca: string;
    codigo_sku: string;
    calidad_sku: string;
    cajas_procesadas: number;
    estiba_pallets: number;
    nombre_camara: string | null;
    id_cc: number;
    acronimo_cc: string;
    cliente: string;
    cedis: string;
}

interface ConceptoForm {
    clave: number;
    id_concepto: string;
    monto: string;
    comentario: string;
}

interface AdicionalForm {
    clave: number;
    id_flete: number | null;
    idLinea: string;
    unidad: string;
    monto: string;
    n2: string;
    n3: string;
    comentario: string;
}

const UNIDADES: Record<number, string> = { 1: "Sencillo", 2: "Caja full" };

const num = (v: number | string | null | undefined) => Number(v ?? 0);
const pesos = (v: number) => v.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const hoy = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const montoValido = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;
const montoPositivo = (v: string) => montoValido(v) && Number(v) > 0;

// ----------------------------------------------------------------------------
// Buscador de línea fletera
// ----------------------------------------------------------------------------
interface OpcionLinea {
    id_linea_fletera: number;
    razon_social: string;
}

const MAX_OPCIONES = 50;

function BuscadorLinea({
    opciones,
    valor,
    onCambiar
}: {
    opciones: OpcionLinea[];
    valor: string;
    onCambiar: (id: string) => void;
}) {
    const elegida = opciones.find((o) => String(o.id_linea_fletera) === valor) ?? null;
    const nombreElegida = elegida?.razon_social ?? "";
    const [texto, setTexto] = useState(nombreElegida);
    const [abierto, setAbierto] = useState(false);
    const [activo, setActivo] = useState(0);
    const raiz = useRef<HTMLDivElement>(null);
    const lista = useRef<HTMLUListElement>(null);

    useEffect(() => {
        setTexto(nombreElegida);
    }, [nombreElegida]);

    useEffect(() => {
        const fuera = (e: MouseEvent) => {
            if (raiz.current && !raiz.current.contains(e.target as Node)) {
                setAbierto(false);
                setTexto(nombreElegida);
            }
        };
        document.addEventListener("mousedown", fuera);
        return () => document.removeEventListener("mousedown", fuera);
    }, [nombreElegida]);

    const coincidencias = useMemo(() => {
        const t = normalizar(texto.trim());
        if (!t || texto === nombreElegida) return opciones;
        return opciones.filter((o) => normalizar(o.razon_social).includes(t));
    }, [opciones, texto, nombreElegida]);
    const visibles = coincidencias.slice(0, MAX_OPCIONES);

    useEffect(() => {
        const el = lista.current?.children[activo] as HTMLElement | undefined;
        el?.scrollIntoView({ block: "nearest" });
    }, [activo]);

    const elegir = (o: OpcionLinea) => {
        onCambiar(String(o.id_linea_fletera));
        setTexto(o.razon_social);
        setAbierto(false);
    };

    const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setAbierto(true);
            setActivo((a) => Math.min(a + 1, Math.max(visibles.length - 1, 0)));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActivo((a) => Math.max(a - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (abierto && visibles[activo]) elegir(visibles[activo]);
        } else if (e.key === "Escape" || e.key === "Tab") {
            setAbierto(false);
            setTexto(nombreElegida);
        }
    };

    return (
        <div ref={raiz} style={{ position: "relative" }}>
            <div style={{ position: "relative" }}>
                <Search
                    size={16}
                    aria-hidden="true"
                    style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.55, pointerEvents: "none" }}
                />
                <input
                    type="text"
                    role="combobox"
                    aria-expanded={abierto}
                    aria-autocomplete="list"
                    aria-label="Línea fletera"
                    autoComplete="off"
                    value={texto}
                    placeholder="Escribe para buscar…"
                    onFocus={(e) => {
                        setAbierto(true);
                        setActivo(0);
                        e.target.select();
                    }}
                    onChange={(e) => {
                        setTexto(e.target.value);
                        setAbierto(true);
                        setActivo(0);
                        if (valor) onCambiar("");
                    }}
                    onKeyDown={teclas}
                    style={{ width: "100%", paddingLeft: 32, paddingRight: valor ? 36 : undefined }}
                />
                {valor && (
                    <button
                        type="button"
                        className="boton-icono"
                        onClick={() => {
                            onCambiar("");
                            setTexto("");
                            setAbierto(true);
                        }}
                        title="Quitar"
                        aria-label="Quitar línea fletera"
                        style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)" }}
                    >
                        <X size={14} />
                    </button>
                )}
            </div>

            {abierto && (
                <ul
                    ref={lista}
                    role="listbox"
                    style={{
                        position: "absolute",
                        zIndex: 30,
                        left: 0,
                        right: 0,
                        top: "calc(100% + 4px)",
                        maxHeight: 280,
                        overflowY: "auto",
                        margin: 0,
                        padding: 4,
                        listStyle: "none",
                        background: "var(--color-superficie, #fff)",
                        border: "1px solid var(--color-borde, #d0d7d4)",
                        borderRadius: 8,
                        boxShadow: "0 8px 24px rgba(0,0,0,.12)"
                    }}
                >
                    {visibles.length === 0 ? (
                        <li style={{ padding: "8px 10px", opacity: 0.7 }}>Sin coincidencias</li>
                    ) : (
                        visibles.map((o, i) => {
                            const esElegida = String(o.id_linea_fletera) === valor;
                            return (
                                <li
                                    key={o.id_linea_fletera}
                                    role="option"
                                    aria-selected={esElegida}
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        elegir(o);
                                    }}
                                    onMouseEnter={() => setActivo(i)}
                                    style={{
                                        padding: "8px 10px",
                                        borderRadius: 6,
                                        cursor: "pointer",
                                        background: i === activo ? "rgba(46,125,90,.12)" : "transparent",
                                        fontWeight: esElegida ? 600 : 400
                                    }}
                                >
                                    {o.razon_social}
                                </li>
                            );
                        })
                    )}
                    {coincidencias.length > MAX_OPCIONES && (
                        <li style={{ padding: "6px 10px", fontSize: 12, opacity: 0.65 }}>
                            {coincidencias.length - MAX_OPCIONES} más: sigue escribiendo para afinar…
                        </li>
                    )}
                </ul>
            )}
        </div>
    );
}

let siguienteClave = 1;
const conceptoVacio = (): ConceptoForm => ({ clave: siguienteClave++, id_concepto: "", monto: "", comentario: "" });
const adicionalVacio = (): AdicionalForm => ({
    clave: siguienteClave++,
    id_flete: null,
    idLinea: "",
    unidad: "1",
    monto: "",
    n2: "",
    n3: "",
    comentario: ""
});

interface Props {
    semana: number | null;
    catalogos: CatalogosFlete;
    mostrar: (tipo: TipoAviso, texto: string) => void;
}

export default function PlanearFleteColima({ semana, catalogos, mostrar }: Props) {
    const [lineas, setLineas] = useState<LineaFlete[]>([]);
    const [borradores, setBorradores] = useState<FleteBorrador[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [fecha, setFecha] = useState("");
    const [buscar, setBuscar] = useState("");
    const [seleccion, setSeleccion] = useState<Set<number>>(new Set());

    const [editando, setEditando] = useState<FleteBorrador | null>(null);
    const [idLinea, setIdLinea] = useState("");
    const [unidad, setUnidad] = useState("");
    const [fechaCarga, setFechaCarga] = useState(hoy());
    const [monto, setMonto] = useState("");
    const [n2, setN2] = useState("");
    const [n3, setN3] = useState("");
    const [justificacion, setJustificacion] = useState("");
    const [conceptos, setConceptos] = useState<ConceptoForm[]>([]);
    const [adicionales, setAdicionales] = useState<AdicionalForm[]>([]);
    const [tarifa, setTarifa] = useState<Tarifa | null>(null);
    const [buscandoTarifa, setBuscandoTarifa] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [cancelando, setCancelando] = useState<FleteBorrador | null>(null);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const [l, b] = await Promise.all([
                fleteService.getSinFlete({ semana, fecha_empaque: fecha || undefined }),
                fleteService.getBorradores()
            ]);
            setLineas(l);
            setBorradores(b);
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setCargando(false);
        }
    }, [semana, fecha]);

    useEffect(() => {
        cargar();
    }, [cargar]);

    const limpiarFormulario = () => {
        setEditando(null);
        setSeleccion(new Set());
        setIdLinea("");
        setUnidad("");
        setFechaCarga(hoy());
        setMonto("");
        setN2("");
        setN3("");
        setJustificacion("");
        setConceptos([]);
        setAdicionales([]);
        setTarifa(null);
    };

    const editar = (b: FleteBorrador) => {
        setEditando(b);
        setSeleccion(new Set(b.lineas.map((l) => l.id_produccion)));
        setIdLinea(String(b.id_linea_fletera));
        setUnidad(b.tipo_unidad ? String(b.tipo_unidad) : "");
        setFechaCarga(String(b.fecha).slice(0, 10));
        setMonto(String(num(b.monto_viaje)));
        setN2(b.id_motivo_n2 ? String(b.id_motivo_n2) : "");
        setN3(b.id_motivo_n3 ? String(b.id_motivo_n3) : "");
        setJustificacion(b.justificacion ?? "");
        setConceptos(
            b.conceptos.map((c) => ({
                clave: siguienteClave++,
                id_concepto: String(c.id_concepto),
                monto: String(num(c.monto)),
                comentario: c.comentario ?? ""
            }))
        );
        setAdicionales(
            (b.adicionales ?? []).map((a) => ({
                clave: siguienteClave++,
                id_flete: a.id_flete,
                idLinea: String(a.id_linea_fletera),
                unidad: a.tipo_unidad ? String(a.tipo_unidad) : "1",
                monto: String(num(a.monto_viaje)),
                n2: a.id_motivo_n2 ? String(a.id_motivo_n2) : "",
                n3: a.id_motivo_n3 ? String(a.id_motivo_n3) : "",
                comentario: a.justificacion ?? ""
            }))
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    // ---- Filas de la tabla ----
    const filas: Fila[] = useMemo(() => {
        if (!editando) return lineas;
        const propias: Fila[] = editando.lineas.map((l) => ({
            ...l,
            id_cc: editando.id_cc,
            acronimo_cc: editando.acronimo_cc,
            cliente: editando.cliente,
            cedis: editando.cedis
        }));
        return [...propias, ...lineas.filter((l) => Number(l.id_cc) === Number(editando.id_cc))];
    }, [editando, lineas]);

    const visibles = useMemo(() => {
        const t = normalizar(buscar.trim());
        if (!t) return filas;
        return filas.filter((p) =>
            normalizar(
                `${p.codigo_lote ?? ""} ${p.codigo_finca} ${p.nombre_finca} ${p.acronimo_cc} ${p.cliente} ${p.cedis} ${p.codigo_sku} ${p.nombre_camara ?? ""}`
            ).includes(t)
        );
    }, [filas, buscar]);

    const elegidas = filas.filter((p) => seleccion.has(p.id_produccion));
    const ccSeleccion = elegidas.length ? Number(elegidas[0].id_cc) : null;
    const destino = elegidas[0];
    const cajas = elegidas.reduce((s, p) => s + num(p.cajas_procesadas), 0);
    const tarimas = elegidas.reduce((s, p) => s + num(p.estiba_pallets), 0);

    const alternar = (p: Fila) =>
        setSeleccion((s) => {
            const n = new Set(s);
            if (n.has(p.id_produccion)) {
                n.delete(p.id_produccion);
                return n;
            }
            if (ccSeleccion !== null && Number(p.id_cc) !== ccSeleccion) {
                mostrar("error", `Esa línea va a ${p.acronimo_cc}: una OC es un solo camión a un solo CEDIS`);
                return s;
            }
            n.add(p.id_produccion);
            return n;
        });

    // ---- Tarifa vigente (zona Colima + CEDIS + tipo de unidad) ----
    useEffect(() => {
        if (ccSeleccion === null || !fechaCarga || !unidad) {
            setTarifa(null);
            return;
        }
        let vivo = true;
        setBuscandoTarifa(true);
        fleteService
            .getTarifa(ccSeleccion, fechaCarga, Number(unidad))
            .then((t) => vivo && setTarifa(t))
            .catch(() => vivo && setTarifa(null))
            .finally(() => vivo && setBuscandoTarifa(false));
        return () => {
            vivo = false;
        };
    }, [ccSeleccion, fechaCarga, unidad]);

    // ---- Montos ----
    const montoViaje = montoValido(monto) ? Number(monto) : 0;
    const totalGastos = conceptos.reduce((s, c) => s + (montoValido(c.monto) ? Number(c.monto) : 0), 0);
    const totalViajesAdic = adicionales.reduce((s, a) => s + (montoValido(a.monto) ? Number(a.monto) : 0), 0);
    const totalFlete = montoViaje + totalGastos;
    const presupuesto = tarifa ? num(tarifa.monto) : null;
    const hayMonto = montoValido(monto) && !buscandoTarifa && ccSeleccion !== null && Boolean(fechaCarga) && Boolean(unidad);
    const desviacion = presupuesto !== null && hayMonto ? totalFlete - presupuesto : null;
    const excede = hayMonto && (presupuesto === null || (desviacion !== null && desviacion > 0));
    const textoUnidad = unidad ? UNIDADES[Number(unidad)] : "";

    // ---- Motivos (cascada si hay relaciones capturadas) ----
    const hijosDe = useCallback(
        (padre: number | null) =>
            padre === null ? [] : catalogos.relaciones.filter((r) => Number(r.id_padre) === padre).map((r) => Number(r.id_hijo)),
        [catalogos]
    );
    const motivosN2 = useCallback(
        (n1: number | null) => {
            const hijos = hijosDe(n1);
            return catalogos.motivos.filter((m) => m.nivel === 2 && (hijos.length === 0 || hijos.includes(m.id_motivo)));
        },
        [catalogos, hijosDe]
    );
    const motivosN3 = useCallback(
        (n2v: string) => {
            const hijos = hijosDe(n2v ? Number(n2v) : null);
            return catalogos.motivos.filter((m) => m.nivel === 3 && (hijos.length === 0 || hijos.includes(m.id_motivo)));
        },
        [catalogos, hijosDe]
    );
    const opcionesN2Viaje = useMemo(() => motivosN2(catalogos.id_motivo_fuera_presupuesto), [motivosN2, catalogos]);
    const opcionesN2Adicional = useMemo(() => motivosN2(catalogos.id_motivo_no_planeado), [motivosN2, catalogos]);

    const cambiarConcepto = (clave: number, campo: keyof Omit<ConceptoForm, "clave">, valor: string) =>
        setConceptos((cs) => cs.map((c) => (c.clave === clave ? { ...c, [campo]: valor } : c)));

    const cambiarAdicional = (clave: number, cambios: Partial<AdicionalForm>) =>
        setAdicionales((as) => as.map((a) => (a.clave === clave ? { ...a, ...cambios } : a)));

    const conceptosOk = conceptos.every((c) => c.id_concepto && montoValido(c.monto));
    const adicionalesOk = adicionales.every((a) => a.idLinea && a.unidad && montoPositivo(a.monto) && a.n2 && a.n3);
    const motivosOk = !excede || (Boolean(n2) && Boolean(n3));
    const listo =
        seleccion.size > 0 &&
        Boolean(idLinea) &&
        Boolean(unidad) &&
        Boolean(fechaCarga) &&
        montoValido(monto) &&
        conceptosOk &&
        adicionalesOk &&
        motivosOk &&
        !guardando;

    const guardar = async () => {
        if (!listo) return;
        const datos: DatosFlete = {
            ids: [...seleccion],
            id_linea_fletera: Number(idLinea),
            tipo_unidad: Number(unidad),
            fecha: fechaCarga,
            monto_viaje: montoViaje,
            id_motivo_n2: excede && n2 ? Number(n2) : null,
            id_motivo_n3: excede && n3 ? Number(n3) : null,
            justificacion: justificacion.trim() || null,
            conceptos: conceptos.map((c) => ({
                id_concepto: Number(c.id_concepto),
                monto: Number(c.monto),
                comentario: c.comentario.trim() || null
            })),
            adicionales: adicionales.map((a) => ({
                id_flete: a.id_flete,
                id_linea_fletera: Number(a.idLinea),
                tipo_unidad: Number(a.unidad),
                monto_viaje: Number(a.monto),
                id_motivo_n2: Number(a.n2),
                id_motivo_n3: Number(a.n3),
                justificacion: a.comentario.trim() || null
            }))
        };
        setGuardando(true);
        try {
            const r = editando ? await fleteService.actualizar(editando.id_flete, datos) : await fleteService.crear(datos);
            mostrar("exito", r.mensaje);
            (r.avisos ?? []).forEach((a) => mostrar("info", a));
            limpiarFormulario();
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setGuardando(false);
        }
    };

    const confirmarCancelacion = async () => {
        if (!cancelando) return;
        try {
            const r = await fleteService.cancelar(cancelando.id_flete);
            mostrar("exito", r.mensaje);
            if (editando?.id_flete === cancelando.id_flete) limpiarFormulario();
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setCancelando(null);
        }
    };

    return (
        <>
            {/* ---- Barra ---- */}
            <div className="crud__barra">
                <label className="produccion__semana">
                    Empaque
                    <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
                </label>
                <input
                    className="selector"
                    type="search"
                    value={buscar}
                    onChange={(e) => setBuscar(e.target.value)}
                    placeholder="Buscar lote, finca, CEDIS o cámara…"
                />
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

            {(editando || seleccion.size > 0 || fecha) && (
                <div className="filtros-activos">
                    {editando && <span className="chip chip--ambar">Corrigiendo OC {editando.id_flete} (borrador)</span>}
                    {fecha && <span className="chip chip--azul">Empaque {fechaCorta(fecha)}</span>}
                    {seleccion.size > 0 && destino && (
                        <span className="chip chip--azul">
                            {seleccion.size} línea(s) · {cajas} cajas · {tarimas} tarimas → {destino.acronimo_cc}
                        </span>
                    )}
                    {fecha && (
                        <button type="button" className="enlace enlace--verde" onClick={() => setFecha("")}>
                            <X size={14} /> Quitar fecha
                        </button>
                    )}
                    {(editando || seleccion.size > 0) && (
                        <button type="button" className="enlace enlace--verde" onClick={limpiarFormulario}>
                            <X size={14} /> {editando ? "Dejar de corregir" : "Limpiar selección"}
                        </button>
                    )}
                </div>
            )}

            <p className="importacion__nota">
                Junta las líneas de Colima que van al mismo CEDIS en un camión (pueden ser de varias fincas y días) y planea su flete.
                Queda en borrador: se corrige hasta confirmar el despacho.
            </p>

            {error && <div className="alerta alerta--error">{error}</div>}

            {/* ---- Líneas ---- */}
            {cargando && filas.length === 0 ? (
                <div className="crud__vacio">
                    <div className="spinner" />
                    <p>Cargando producción…</p>
                </div>
            ) : visibles.length === 0 && !error ? (
                <div className="crud__vacio">
                    <Truck size={40} />
                    <p>{buscar ? "Nada coincide con la búsqueda." : "No hay producción de Colima sin flete planeado."}</p>
                </div>
            ) : (
                <div className="tabla-contenedor">
                    <table className="tabla tabla--crud">
                        <thead>
                            <tr>
                                <th />
                                <th>Lote</th>
                                <th>Finca</th>
                                <th>Empaque</th>
                                <th>Destino</th>
                                <th>SKU</th>
                                <th>Carga en</th>
                                <th>Cajas / Tarimas</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibles.map((p) => {
                                const elegida = seleccion.has(p.id_produccion);
                                const otroCedis = !elegida && ccSeleccion !== null && Number(p.id_cc) !== ccSeleccion;
                                return (
                                    <tr
                                        key={p.id_produccion}
                                        onClick={() => alternar(p)}
                                        className={elegida ? "asignacion__fila--elegida" : ""}
                                        style={{ cursor: "pointer", opacity: otroCedis ? 0.45 : 1 }}
                                    >
                                        <td>
                                            <input
                                                type="checkbox"
                                                checked={elegida}
                                                onChange={() => alternar(p)}
                                                onClick={(e) => e.stopPropagation()}
                                                aria-label={`Seleccionar ${p.codigo_lote ?? p.id_produccion}`}
                                            />
                                        </td>
                                        <td data-etiqueta="Lote">
                                            <span className="lote-chip mono">{p.codigo_lote ?? "—"}</span>
                                        </td>
                                        <td data-etiqueta="Finca">
                                            {p.codigo_finca} {p.nombre_finca}
                                        </td>
                                        <td data-etiqueta="Empaque">{fechaCorta(p.fecha_empaque)}</td>
                                        <td data-etiqueta="Destino">
                                            <div className="celda-doble">
                                                <span>{p.acronimo_cc}</span>
                                                <small>
                                                    {p.cliente} · {p.cedis}
                                                </small>
                                            </div>
                                        </td>
                                        <td data-etiqueta="SKU">
                                            <div className="celda-doble">
                                                <span className="mono">{p.codigo_sku}</span>
                                                <small>{p.calidad_sku}</small>
                                            </div>
                                        </td>
                                        <td data-etiqueta="Carga en">{p.nombre_camara ?? "Directo de finca"}</td>
                                        <td data-etiqueta="Cantidades">
                                            {p.cajas_procesadas} cj · {p.estiba_pallets} tar
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* ---- Formulario del flete ---- */}
            {seleccion.size > 0 && (
                <section className="panel" style={{ marginTop: 16 }}>
                    <h3 style={{ margin: "0 0 12px" }}>
                        <Truck size={18} className="icono-en-linea" /> {editando ? `OC ${editando.id_flete}` : "Nueva OC"} ·{" "}
                        {destino?.acronimo_cc}
                    </h3>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                        <div className="campo">
                            <span>
                                Línea fletera <em className="campo__requerido">*</em>
                            </span>
                            <BuscadorLinea opciones={catalogos.lineas_fleteras} valor={idLinea} onCambiar={setIdLinea} />
                        </div>

                        <label className="campo">
                            <span>
                                Tipo de unidad <em className="campo__requerido">*</em>
                            </span>
                            <select className="selector" value={unidad} onChange={(e) => setUnidad(e.target.value)}>
                                <option value="">Selecciona…</option>
                                <option value="1">{UNIDADES[1]}</option>
                                <option value="2">{UNIDADES[2]}</option>
                            </select>
                        </label>

                        <label className="campo">
                            <span>
                                Fecha de carga <em className="campo__requerido">*</em>
                            </span>
                            <input type="date" value={fechaCarga} onChange={(e) => setFechaCarga(e.target.value)} />
                        </label>

                        <div className="campo">
                            <span>
                                Tarifa {textoUnidad ? textoUnidad.toLowerCase() : ""} (Colima → {destino?.acronimo_cc})
                            </span>
                            <strong>
                                {!unidad
                                    ? "Elige el tipo de unidad"
                                    : buscandoTarifa
                                      ? "Buscando…"
                                      : presupuesto !== null
                                        ? pesos(presupuesto)
                                        : "Sin tarifa vigente"}
                            </strong>
                        </div>

                        <label className="campo">
                            <span>
                                Monto del viaje <em className="campo__requerido">*</em>
                            </span>
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                inputMode="decimal"
                                value={monto}
                                onChange={(e) => setMonto(e.target.value)}
                                placeholder={presupuesto !== null ? String(presupuesto) : "0.00"}
                            />
                        </label>
                    </div>

                    {hayMonto && (
                        <p className={excede ? "modal__advertencia" : "importacion__nota"} style={{ marginTop: 8 }}>
                            {presupuesto === null
                                ? `No hay tarifa vigente de ${textoUnidad.toLowerCase()} a este CEDIS: indica los motivos de la desviación.`
                                : excede
                                  ? `Viaje + gastos adicionales pasan la tarifa por ${pesos(desviacion ?? 0)}: indica los motivos de la desviación.`
                                  : "Viaje + gastos adicionales dentro de la tarifa."}
                        </p>
                    )}

                    {excede && (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 8 }}>
                            <label className="campo">
                                <span>
                                    Motivo nivel 2 <em className="campo__requerido">*</em>
                                </span>
                                <select
                                    className="selector"
                                    value={n2}
                                    onChange={(e) => {
                                        setN2(e.target.value);
                                        setN3("");
                                    }}
                                >
                                    <option value="">Selecciona…</option>
                                    {opcionesN2Viaje.map((m) => (
                                        <option key={m.id_motivo} value={m.id_motivo}>
                                            {m.nombre}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="campo">
                                <span>
                                    Motivo nivel 3 <em className="campo__requerido">*</em>
                                </span>
                                <select className="selector" value={n3} onChange={(e) => setN3(e.target.value)} disabled={!n2}>
                                    <option value="">Selecciona…</option>
                                    {motivosN3(n2).map((m) => (
                                        <option key={m.id_motivo} value={m.id_motivo}>
                                            {m.nombre}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="campo" style={{ gridColumn: "1 / -1" }}>
                                <span>Justificación</span>
                                <input
                                    type="text"
                                    maxLength={500}
                                    value={justificacion}
                                    onChange={(e) => setJustificacion(e.target.value)}
                                    placeholder="Opcional"
                                />
                            </label>
                        </div>
                    )}

                    {/* ---- Gastos adicionales ---- */}
                    <div style={{ marginTop: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <strong>Gastos adicionales</strong>
                            <button
                                type="button"
                                className="enlace enlace--verde"
                                onClick={() => setConceptos((cs) => [...cs, conceptoVacio()])}
                                disabled={catalogos.conceptos.length === 0 || conceptos.length >= 20}
                            >
                                <Plus size={14} /> Agregar
                            </button>
                        </div>
                        {catalogos.conceptos.length === 0 && (
                            <p className="importacion__nota">No hay conceptos de gasto adicional activos en el catálogo.</p>
                        )}
                        {conceptos.map((c) => (
                            <div
                                key={c.clave}
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "minmax(140px, 2fr) minmax(100px, 1fr) minmax(140px, 2fr) auto",
                                    gap: 8,
                                    marginTop: 8
                                }}
                            >
                                <select
                                    className="selector"
                                    value={c.id_concepto}
                                    onChange={(e) => cambiarConcepto(c.clave, "id_concepto", e.target.value)}
                                    aria-label="Concepto"
                                >
                                    <option value="">Concepto…</option>
                                    {catalogos.conceptos.map((k) => (
                                        <option key={k.id_concepto} value={k.id_concepto}>
                                            {k.nombre}
                                        </option>
                                    ))}
                                </select>
                                <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    inputMode="decimal"
                                    value={c.monto}
                                    onChange={(e) => cambiarConcepto(c.clave, "monto", e.target.value)}
                                    placeholder="Monto"
                                    aria-label="Monto"
                                />
                                <input
                                    type="text"
                                    maxLength={250}
                                    value={c.comentario}
                                    onChange={(e) => cambiarConcepto(c.clave, "comentario", e.target.value)}
                                    placeholder="Comentario"
                                    aria-label="Comentario"
                                />
                                <button
                                    type="button"
                                    className="boton-icono"
                                    onClick={() => setConceptos((cs) => cs.filter((x) => x.clave !== c.clave))}
                                    title="Quitar"
                                    aria-label="Quitar gasto adicional"
                                >
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        ))}
                    </div>

                    {/* ---- Viajes adicionales (LOCAL, etc.) ---- */}
                    <div style={{ marginTop: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <strong>Viajes adicionales</strong>
                            <button
                                type="button"
                                className="enlace enlace--verde"
                                onClick={() => setAdicionales((as) => [...as, adicionalVacio()])}
                                disabled={adicionales.length >= 10}
                            >
                                <Plus size={14} /> Agregar viaje
                            </button>
                        </div>
                        <p className="importacion__nota" style={{ margin: "4px 0 0" }}>
                            Un viaje extra con otra línea fletera (por ejemplo el LOCAL). Lleva su propia OC, no tiene tarifa y siempre es
                            desviación: pide motivos y pasa por autorización al confirmar el despacho.
                        </p>
                        {adicionales.map((a, i) => (
                            <div
                                key={a.clave}
                                style={{
                                    marginTop: 10,
                                    padding: 12,
                                    border: "1px solid var(--color-borde, #d0d7d4)",
                                    borderRadius: 8
                                }}
                            >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                    <strong>
                                        Viaje adicional {i + 1}
                                        {a.id_flete ? ` · OC ${a.id_flete}` : " · OC nueva"}
                                    </strong>
                                    <button
                                        type="button"
                                        className="boton-icono"
                                        onClick={() => setAdicionales((as) => as.filter((x) => x.clave !== a.clave))}
                                        title="Quitar"
                                        aria-label={`Quitar viaje adicional ${i + 1}`}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                                    <div className="campo" style={{ gridColumn: "span 2" }}>
                                        <span>
                                            Línea fletera <em className="campo__requerido">*</em>
                                        </span>
                                        <BuscadorLinea
                                            opciones={catalogos.lineas_fleteras}
                                            valor={a.idLinea}
                                            onCambiar={(v) => cambiarAdicional(a.clave, { idLinea: v })}
                                        />
                                    </div>
                                    <label className="campo">
                                        <span>
                                            Unidad <em className="campo__requerido">*</em>
                                        </span>
                                        <select
                                            className="selector"
                                            value={a.unidad}
                                            onChange={(e) => cambiarAdicional(a.clave, { unidad: e.target.value })}
                                        >
                                            <option value="1">{UNIDADES[1]}</option>
                                            <option value="2">{UNIDADES[2]}</option>
                                        </select>
                                    </label>
                                    <label className="campo">
                                        <span>
                                            Monto <em className="campo__requerido">*</em>
                                        </span>
                                        <input
                                            type="number"
                                            min={0}
                                            step="0.01"
                                            inputMode="decimal"
                                            value={a.monto}
                                            onChange={(e) => cambiarAdicional(a.clave, { monto: e.target.value })}
                                            placeholder="0.00"
                                        />
                                    </label>
                                    <label className="campo">
                                        <span>
                                            Motivo nivel 2 <em className="campo__requerido">*</em>
                                        </span>
                                        <select
                                            className="selector"
                                            value={a.n2}
                                            onChange={(e) => cambiarAdicional(a.clave, { n2: e.target.value, n3: "" })}
                                        >
                                            <option value="">Selecciona…</option>
                                            {opcionesN2Adicional.map((m) => (
                                                <option key={m.id_motivo} value={m.id_motivo}>
                                                    {m.nombre}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="campo">
                                        <span>
                                            Motivo nivel 3 <em className="campo__requerido">*</em>
                                        </span>
                                        <select
                                            className="selector"
                                            value={a.n3}
                                            onChange={(e) => cambiarAdicional(a.clave, { n3: e.target.value })}
                                            disabled={!a.n2}
                                        >
                                            <option value="">Selecciona…</option>
                                            {motivosN3(a.n2).map((m) => (
                                                <option key={m.id_motivo} value={m.id_motivo}>
                                                    {m.nombre}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="campo" style={{ gridColumn: "1 / -1" }}>
                                        <span>Comentario</span>
                                        <input
                                            type="text"
                                            maxLength={500}
                                            value={a.comentario}
                                            onChange={(e) => cambiarAdicional(a.clave, { comentario: e.target.value })}
                                            placeholder="Ej. LOCAL Mc Allen"
                                        />
                                    </label>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div
                        style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                            marginTop: 16
                        }}
                    >
                        <span>
                            Viaje {pesos(montoViaje)} + gastos {pesos(totalGastos)} = <strong>{pesos(totalFlete)}</strong>
                            {presupuesto !== null && desviacion !== null && desviacion > 0 && (
                                <>
                                    {" "}
                                    · <strong>+{pesos(desviacion)}</strong> sobre tarifa
                                </>
                            )}
                            {totalViajesAdic > 0 && (
                                <>
                                    {" "}
                                    · viajes adicionales <strong>{pesos(totalViajesAdic)}</strong> · total OC{" "}
                                    <strong>{pesos(totalFlete + totalViajesAdic)}</strong>
                                </>
                            )}
                        </span>
                        <button type="button" className="boton boton--primario boton--auto" disabled={!listo} onClick={guardar}>
                            {guardando ? "Guardando…" : editando ? `Guardar OC ${editando.id_flete}` : "Guardar borrador"}
                        </button>
                    </div>
                </section>
            )}

            {/* ---- Borradores ---- */}
            <section className="panel" style={{ marginTop: 16 }}>
                <h3 style={{ margin: "0 0 12px" }}>OC en borrador ({borradores.length})</h3>
                {borradores.length === 0 ? (
                    <p className="importacion__nota">No hay fletes planeados en borrador.</p>
                ) : (
                    <div className="tabla-contenedor">
                        <table className="tabla tabla--crud">
                            <thead>
                                <tr>
                                    <th>OC</th>
                                    <th>Destino</th>
                                    <th>Línea fletera</th>
                                    <th>Carga</th>
                                    <th>Líneas</th>
                                    <th>Total / Tarifa</th>
                                    <th>Gastos</th>
                                    <th>Viajes adic.</th>
                                    <th />
                                </tr>
                            </thead>
                            <tbody>
                                {borradores.map((b) => {
                                    const gastos = b.conceptos.reduce((s, c) => s + num(c.monto), 0);
                                    const viajesAdic = (b.adicionales ?? []).reduce((s, a) => s + num(a.monto_viaje), 0);
                                    const bCajas = b.lineas.reduce((s, l) => s + num(l.cajas_procesadas), 0);
                                    const bTar = b.lineas.reduce((s, l) => s + num(l.estiba_pallets), 0);
                                    const totalB = num(b.monto_viaje) + gastos;
                                    const desv = b.presupuesto === null ? null : totalB - num(b.presupuesto);
                                    return (
                                        <tr key={b.id_flete} className={editando?.id_flete === b.id_flete ? "asignacion__fila--elegida" : ""}>
                                            <td data-etiqueta="OC">
                                                <strong className="mono">{b.id_flete}</strong>
                                            </td>
                                            <td data-etiqueta="Destino">
                                                <div className="celda-doble">
                                                    <span>{b.acronimo_cc}</span>
                                                    <small>
                                                        {b.cliente} · {b.cedis}
                                                    </small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Línea fletera">
                                                <div className="celda-doble">
                                                    <span>{b.razon_social}</span>
                                                    <small>{b.tipo_unidad ? UNIDADES[Number(b.tipo_unidad)] : "—"}</small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Carga">{fechaCorta(b.fecha)}</td>
                                            <td data-etiqueta="Líneas">
                                                <div className="celda-doble">
                                                    <span>
                                                        {b.lineas.length} · {bCajas} cj · {bTar} tar
                                                    </span>
                                                    <small>{[...new Set(b.lineas.map((l) => l.nombre_finca))].join(", ")}</small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Total / Tarifa">
                                                <div className="celda-doble">
                                                    <span>{pesos(totalB)}</span>
                                                    <small>
                                                        {b.presupuesto === null ? "Sin tarifa" : `Tarifa ${pesos(num(b.presupuesto))}`}
                                                        {desv !== null && desv > 0 ? ` · +${pesos(desv)}` : ""}
                                                    </small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Gastos">{gastos > 0 ? pesos(gastos) : "—"}</td>
                                            <td data-etiqueta="Viajes adic.">
                                                {(b.adicionales ?? []).length > 0 ? (
                                                    <div className="celda-doble">
                                                        <span>{pesos(viajesAdic)}</span>
                                                        <small>OC {b.adicionales.map((a) => a.id_flete).join(", ")}</small>
                                                    </div>
                                                ) : (
                                                    "—"
                                                )}
                                            </td>
                                            <td>
                                                <div style={{ display: "flex", gap: 4 }}>
                                                    <button
                                                        type="button"
                                                        className="boton-icono"
                                                        onClick={() => editar(b)}
                                                        title="Corregir"
                                                        aria-label={`Corregir OC ${b.id_flete}`}
                                                    >
                                                        <Pencil size={16} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="boton-icono"
                                                        onClick={() => setCancelando(b)}
                                                        title="Cancelar"
                                                        aria-label={`Cancelar OC ${b.id_flete}`}
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {cancelando && (
                <ModalConfirmar
                    titulo={`Cancelar OC ${cancelando.id_flete}`}
                    etiquetaConfirmar="Cancelar OC"
                    tono="primario"
                    descripcion={
                        <p>
                            Sus {cancelando.lineas.length} línea(s) quedan sin flete planeado y la OC {cancelando.id_flete} se cancela
                            {(cancelando.adicionales ?? []).length > 0
                                ? ` junto con sus viajes adicionales (OC ${cancelando.adicionales.map((a) => a.id_flete).join(", ")})`
                                : ""}
                            .
                        </p>
                    }
                    onConfirmar={confirmarCancelacion}
                    onCerrar={() => setCancelando(null)}
                />
            )}
        </>
    );
}
