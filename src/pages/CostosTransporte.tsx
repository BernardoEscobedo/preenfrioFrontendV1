import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardList, Clock, Pencil, Plus, RefreshCw, Search, Trash2, Truck, XCircle } from "lucide-react";
import EncabezadoPagina from "../components/layout/EncabezadoPagina";
import ModalConfirmar from "../components/ui/ModalConfirmar";
import Avisos from "../components/ui/Avisos";
import FormularioCosto from "../components/costos/FormularioCosto";
import type { ModoCosto } from "../components/costos/FormularioCosto";
import { useAvisos } from "../hooks/useAvisos";
import { mensajeError } from "../api/axios";
import * as costosService from "../services/costosTransporte.service";
import { fechaCorta, hoyISO } from "../utils/formato";
import type { CatalogosCosto, DespachoPendiente, FleteCosto, RespuestaCosto, ResumenCosto } from "../types/costoTransporte";
import "../styles/crud.css";

// ============================================================================
// COSTOS DE TRANSPORTE · coordinación de transporte
// ============================================================================
//   Por capturar   despachos que ya salieron y no tienen costo. Se captura
//                  el monto del viaje (la tarifa sale sola por zona + CEDIS +
//                  unidad), gastos adicionales, viajes adicionales (LOCAL),
//                  motivos si es desviación, y la cita y OV del despacho.
//   Fletes         OC capturadas: se corrigen mientras estén capturadas, por
//                  autorizar o rechazadas. Autorizadas: solo cita y OV.
//   No planeado    viajes vacíos o de materiales (siempre desviación).
//
// Los coordinadores ven solo su zona; admin, gerente y analista, todas.
// ============================================================================

type Vista = "pendientes" | "fletes";

const num = (v: number | string | null | undefined) => Number(v ?? 0);
const pesos = (v: number) => v.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const UNIDADES: Record<number, string> = { 1: "Sencillo", 2: "Full" };
const haceDias = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const ESTADOS: [string, string][] = [
    ["activos", "Abiertas"],
    ["corregir", "Por corregir"],
    ["2", "Por autorizar"],
    ["3", "Autorizadas"],
    ["0", "Canceladas"],
    ["todos", "Todas"]
];

const chipEstado = (f: FleteCosto) => {
    if (Number(f.estado) !== 0 && Number(f.requiere_revision) === 1) return <span className="chip chip--ambar">Por revisar</span>;
    switch (Number(f.estado)) {
        case 1:
            return <span className="chip chip--verde">Capturada</span>;
        case 2:
            return <span className="chip chip--ambar">Por autorizar</span>;
        case 3:
            return <span className="chip chip--azul">Autorizada</span>;
        case 4:
            return (
                <span className="chip" style={{ background: "rgba(220,38,38,.12)", color: "#b91c1c" }}>
                    Rechazada
                </span>
            );
        default:
            return <span className="chip chip--gris">Cancelada</span>;
    }
};

export default function CostosTransporte() {
    const { avisos, mostrar, quitar } = useAvisos();
    const [cat, setCat] = useState<CatalogosCosto | null>(null);
    const [resumen, setResumen] = useState<ResumenCosto | null>(null);
    const [pendientes, setPendientes] = useState<DespachoPendiente[]>([]);
    const [fletes, setFletes] = useState<FleteCosto[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");

    const [vista, setVista] = useState<Vista>("pendientes");
    const [estado, setEstado] = useState("activos");
    const [buscar, setBuscar] = useState("");
    const [desde, setDesde] = useState(haceDias(30));
    const [hasta, setHasta] = useState("");

    const [form, setForm] = useState<ModoCosto | null>(null);
    const [cancelando, setCancelando] = useState<FleteCosto | null>(null);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const filtros = { desde, hasta, buscar };
            const [c, r, p, f] = await Promise.all([
                cat ? Promise.resolve(cat) : costosService.getCatalogos(),
                costosService.getResumen(),
                costosService.getPendientes(filtros),
                costosService.getFletes({ ...filtros, estado })
            ]);
            setCat(c);
            setResumen(r);
            setPendientes(p);
            setFletes(f);
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setCargando(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [desde, hasta, estado]);

    useEffect(() => {
        cargar();
    }, [cargar]);

    // Búsqueda con pausa para no consultar en cada tecla
    useEffect(() => {
        const t = window.setTimeout(() => cargar(), 400);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [buscar]);

    const puedeEditar = Boolean(cat?.puede_editar);

    const abrir = (m: ModoCosto) => {
        setForm(m);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const guardado = (r: RespuestaCosto) => {
        mostrar("exito", r.mensaje);
        (r.avisos ?? []).forEach((a) => mostrar("info", a));
        setForm(null);
        cargar();
    };

    const confirmarCancelar = async () => {
        if (!cancelando) return;
        try {
            const r = await costosService.cancelar(cancelando.id_flete);
            mostrar("exito", r.mensaje);
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setCancelando(null);
        }
    };

    const porCorregir = (resumen?.rechazados ?? 0) + (resumen?.por_revisar ?? 0);
    const sinTarifa = useMemo(() => pendientes.filter((p) => p.tarifa === null).length, [pendientes]);

    return (
        <div className="crud">
            <EncabezadoPagina titulo="Costos de transporte" subtitulo="Costo de cada viaje, gastos adicionales y desviaciones">
                {puedeEditar && (
                    <button type="button" className="boton-encabezado boton-encabezado--primario" onClick={() => abrir({ modo: "noplaneado" })}>
                        <Plus size={18} />
                        <span>Flete no planeado</span>
                    </button>
                )}
            </EncabezadoPagina>

            {/* Resumen */}
            <section className="crud__resumen">
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${pendientes.length > 0 ? "mini-kpi--ambar" : ""} ${vista === "pendientes" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => setVista("pendientes")}
                >
                    <ClipboardList size={22} />
                    <div>
                        <strong>{pendientes.length}</strong>
                        <span>Despachos sin costo</span>
                    </div>
                </button>
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${vista === "fletes" && estado === "2" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => {
                        setVista("fletes");
                        setEstado("2");
                    }}
                >
                    <Clock size={22} />
                    <div>
                        <strong>{resumen?.por_autorizar ?? 0}</strong>
                        <span>Por autorizar</span>
                    </div>
                </button>
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${porCorregir > 0 ? "mini-kpi--ambar" : ""} ${vista === "fletes" && estado === "corregir" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => {
                        setVista("fletes");
                        setEstado("corregir");
                    }}
                >
                    <XCircle size={22} />
                    <div>
                        <strong>{porCorregir}</strong>
                        <span>Rechazadas o por revisar</span>
                    </div>
                </button>
                <button
                    type="button"
                    className={`mini-kpi mini-kpi--boton ${vista === "fletes" && estado === "3" ? "mini-kpi--seleccionado" : ""}`}
                    onClick={() => {
                        setVista("fletes");
                        setEstado("3");
                    }}
                >
                    <CheckCircle2 size={22} />
                    <div>
                        <strong>{resumen?.autorizados ?? 0}</strong>
                        <span>Autorizadas</span>
                    </div>
                </button>
            </section>

            {/* Formulario */}
            {form && cat && (
                <FormularioCosto
                    key={form.modo === "despacho" ? `d${form.despacho.id_despacho}` : form.modo === "editar" ? `f${form.flete.id_flete}` : "np"}
                    cat={cat}
                    modo={form}
                    onCerrar={() => setForm(null)}
                    onGuardado={guardado}
                />
            )}

            <section className="panel">
                {/* Barra */}
                <div className="crud__barra">
                    <div className="segmentado" role="tablist">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={vista === "pendientes"}
                            className={vista === "pendientes" ? "activo" : ""}
                            onClick={() => setVista("pendientes")}
                        >
                            Por capturar <span>{pendientes.length}</span>
                        </button>
                        <button type="button" role="tab" aria-selected={vista === "fletes"} className={vista === "fletes" ? "activo" : ""} onClick={() => setVista("fletes")}>
                            OC capturadas
                        </button>
                    </div>
                    <label className="buscador">
                        <Search size={18} />
                        <input
                            type="search"
                            value={buscar}
                            onChange={(e) => setBuscar(e.target.value)}
                            placeholder="Buscar OC, folio, cliente, CEDIS, línea, cita u OV…"
                        />
                    </label>
                    <label className="produccion__semana">
                        Desde
                        <input type="date" value={desde} max={hasta || hoyISO()} onChange={(e) => setDesde(e.target.value)} />
                    </label>
                    <label className="produccion__semana">
                        Hasta
                        <input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
                    </label>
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

                {vista === "fletes" && (
                    <div className="segmentado" role="tablist" aria-label="Estado" style={{ margin: "4px 0 12px", flexWrap: "wrap" }}>
                        {ESTADOS.map(([v, t]) => (
                            <button key={v} type="button" role="tab" aria-selected={estado === v} className={estado === v ? "activo" : ""} onClick={() => setEstado(v)}>
                                {t}
                            </button>
                        ))}
                    </div>
                )}

                {error && (
                    <div className="alerta alerta--error">
                        {error}{" "}
                        <button type="button" className="enlace" onClick={cargar}>
                            Reintentar
                        </button>
                    </div>
                )}

                {cargando && !cat ? (
                    <div className="crud__vacio">
                        <div className="spinner" />
                        <p>Cargando costos…</p>
                    </div>
                ) : vista === "pendientes" ? (
                    <>
                        {sinTarifa > 0 && (
                            <p className="importacion__nota">
                                <AlertTriangle size={14} className="icono-en-linea" /> {sinTarifa} despacho(s) sin tarifa vigente: se capturan con motivos y van con
                                el gerente. Puedes darla de alta en Rutas y tarifas.
                            </p>
                        )}
                        {pendientes.length === 0 ? (
                            <div className="crud__vacio">
                                <Truck size={40} />
                                <p>No hay despachos sin costo en estas fechas.</p>
                            </div>
                        ) : (
                            <div className="tabla-contenedor">
                                <table className="tabla tabla--crud">
                                    <thead>
                                        <tr>
                                            <th>Folio</th>
                                            <th>Salida</th>
                                            <th>Destino</th>
                                            <th>Línea · Unidad</th>
                                            <th>Carga</th>
                                            <th>Tarifa</th>
                                            <th>Cita · OV</th>
                                            <th className="acciones">Acción</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pendientes.map((p) => {
                                            const bloqueo = p.oc_borrador
                                                ? `Ya tiene la OC ${p.oc_borrador} planeada (borrador de Colima)`
                                                : Number(p.zonas) > 1
                                                  ? "Lleva fruta de varias zonas"
                                                  : null;
                                            return (
                                                <tr key={p.id_despacho}>
                                                    <td data-etiqueta="Folio">
                                                        <strong className="mono">{p.folio_despacho}</strong>
                                                    </td>
                                                    <td data-etiqueta="Salida">
                                                        <div className="celda-doble">
                                                            <span>{fechaCorta(p.fecha_despacho)}</span>
                                                            <small>{p.zona}</small>
                                                        </div>
                                                    </td>
                                                    <td data-etiqueta="Destino">
                                                        <div className="celda-doble">
                                                            <span>{p.acronimo_cc}</span>
                                                            <small>
                                                                {p.cliente} · {p.cedis}
                                                            </small>
                                                        </div>
                                                    </td>
                                                    <td data-etiqueta="Línea · Unidad">
                                                        <div className="celda-doble">
                                                            <span>{p.razon_social ?? "—"}</span>
                                                            <small>{UNIDADES[Number(p.tipo_unidad ?? 1)]}</small>
                                                        </div>
                                                    </td>
                                                    <td data-etiqueta="Carga">
                                                        {num(p.cantidad_tarimas)} tar · {num(p.cantidad_cajas)} cj
                                                    </td>
                                                    <td data-etiqueta="Tarifa">
                                                        {p.tarifa === null ? <span className="chip chip--ambar">Sin tarifa</span> : <strong>{pesos(num(p.tarifa))}</strong>}
                                                    </td>
                                                    <td data-etiqueta="Cita · OV">
                                                        <div className="celda-doble">
                                                            <span className="mono">{p.cita ?? "—"}</span>
                                                            <small className="mono">{p.orden_venta ?? "Sin OV"}</small>
                                                        </div>
                                                    </td>
                                                    <td className="acciones">
                                                        {bloqueo ? (
                                                            <small className="chip chip--gris" title={bloqueo}>
                                                                {bloqueo}
                                                            </small>
                                                        ) : puedeEditar ? (
                                                            <button
                                                                type="button"
                                                                className="boton boton--primario boton--auto"
                                                                onClick={() => abrir({ modo: "despacho", despacho: p })}
                                                            >
                                                                Capturar costo
                                                            </button>
                                                        ) : (
                                                            "—"
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                ) : fletes.length === 0 ? (
                    <div className="crud__vacio">
                        <Truck size={40} />
                        <p>No hay OC en este filtro.</p>
                    </div>
                ) : (
                    <div className="tabla-contenedor">
                        <table className="tabla tabla--crud">
                            <thead>
                                <tr>
                                    <th>OC</th>
                                    <th>Viaje</th>
                                    <th>Destino</th>
                                    <th>Línea</th>
                                    <th>Costo / Tarifa</th>
                                    <th>Motivo</th>
                                    <th>Estado</th>
                                    <th className="acciones">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {fletes.map((f) => {
                                    const costo = num(f.monto_viaje) + num(f.monto_conceptos);
                                    const excede = f.presupuesto === null ? null : costo - num(f.presupuesto);
                                    const editable = [1, 2, 4].includes(Number(f.estado));
                                    return (
                                        <tr key={f.id_flete} className={Number(f.estado) === 0 ? "fila--baja" : ""}>
                                            <td data-etiqueta="OC">
                                                <strong className="mono">{f.id_flete}</strong>
                                                {f.adicionales.length > 0 && (
                                                    <small style={{ display: "block", opacity: 0.7 }}>+ OC {f.adicionales.map((a) => a.id_flete).join(", ")}</small>
                                                )}
                                            </td>
                                            <td data-etiqueta="Viaje">
                                                <div className="celda-doble">
                                                    <span>{f.folio_despacho ? `Despacho ${f.folio_despacho}` : f.tipo_texto}</span>
                                                    <small>
                                                        {fechaCorta(f.fecha_txt)} · {f.zona_texto}
                                                    </small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Destino">
                                                {f.acronimo_cc ? (
                                                    <div className="celda-doble">
                                                        <span>{f.acronimo_cc}</span>
                                                        <small>
                                                            {f.cliente} · {f.cedis}
                                                        </small>
                                                    </div>
                                                ) : (
                                                    "—"
                                                )}
                                            </td>
                                            <td data-etiqueta="Línea">
                                                <div className="celda-doble">
                                                    <span>{f.razon_social}</span>
                                                    <small>{UNIDADES[Number(f.tipo_unidad ?? 1)]}</small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Costo / Tarifa">
                                                <div className="celda-doble">
                                                    <span>
                                                        {pesos(costo)}
                                                        {num(f.costo_adicionales) > 0 ? ` + ${pesos(num(f.costo_adicionales))}` : ""}
                                                    </span>
                                                    <small>
                                                        {f.tipo !== 1
                                                            ? "No planeado"
                                                            : f.presupuesto === null
                                                              ? "Sin tarifa"
                                                              : `Tarifa ${pesos(num(f.presupuesto))}${excede !== null && excede > 0 ? ` · +${pesos(excede)}` : ""}`}
                                                    </small>
                                                </div>
                                            </td>
                                            <td data-etiqueta="Motivo">
                                                {f.motivo_n2 ? (
                                                    <div className="celda-doble">
                                                        <span>{f.motivo_n2}</span>
                                                        <small>{f.motivo_n3}</small>
                                                    </div>
                                                ) : (
                                                    "—"
                                                )}
                                            </td>
                                            <td data-etiqueta="Estado">
                                                {chipEstado(f)}
                                                {Number(f.estado) === 4 && f.comentario_gerente && (
                                                    <small style={{ display: "block", opacity: 0.8 }} title={f.comentario_gerente}>
                                                        {f.comentario_gerente.length > 40 ? `${f.comentario_gerente.slice(0, 40)}…` : f.comentario_gerente}
                                                    </small>
                                                )}
                                            </td>
                                            <td className="acciones">
                                                <button
                                                    type="button"
                                                    className="boton-icono"
                                                    onClick={() => abrir({ modo: "editar", flete: f })}
                                                    title={editable && puedeEditar ? "Corregir" : "Ver"}
                                                    aria-label={`Abrir OC ${f.id_flete}`}
                                                >
                                                    <Pencil size={18} />
                                                </button>
                                                {editable && puedeEditar && (
                                                    <button
                                                        type="button"
                                                        className="boton-icono boton-icono--peligro"
                                                        onClick={() => setCancelando(f)}
                                                        title="Cancelar OC"
                                                        aria-label={`Cancelar OC ${f.id_flete}`}
                                                    >
                                                        <Trash2 size={18} />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {!cargando && (
                    <p className="crud__pie">
                        {vista === "pendientes" ? `${pendientes.length} despacho(s) por capturar` : `${fletes.length} OC`}
                    </p>
                )}
            </section>

            {cancelando && (
                <ModalConfirmar
                    titulo={`Cancelar OC ${cancelando.id_flete}`}
                    etiquetaConfirmar="Cancelar OC"
                    tono="primario"
                    descripcion={
                        <p>
                            Se cancela la OC {cancelando.id_flete}
                            {cancelando.adicionales.length > 0 ? ` y sus viajes adicionales (OC ${cancelando.adicionales.map((a) => a.id_flete).join(", ")})` : ""}.
                            {cancelando.id_despacho ? " El despacho regresa a “Por capturar”." : ""}
                        </p>
                    }
                    onConfirmar={confirmarCancelar}
                    onCerrar={() => setCancelando(null)}
                />
            )}

            <Avisos avisos={avisos} onCerrar={quitar} />
        </div>
    );
}
