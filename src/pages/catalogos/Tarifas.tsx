import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { CalendarX, ChevronDown, ChevronRight, MapPin, Pencil, Plus, RefreshCw, Route, Search, Trash2, X } from "lucide-react";
import EncabezadoPagina from "../../components/layout/EncabezadoPagina";
import ModalConfirmar from "../../components/ui/ModalConfirmar";
import Avisos from "../../components/ui/Avisos";
import { useAvisos } from "../../hooks/useAvisos";
import { mensajeError } from "../../api/axios";
import * as tarifasService from "../../services/tarifas.service";
import { fechaCorta, normalizar } from "../../utils/formato";
import { UNIDADES } from "../../types/tarifa";
import type { CatalogosTarifas, RutaSinTarifa, Tarifa, TipoUnidad } from "../../types/tarifa";
import "../../styles/crud.css";
// ============================================================================
// CATÁLOGO · RUTAS Y TARIFAS
// ============================================================================
// Una RUTA es zona de origen → CEDIS cliente y se tarifa por TIPO DE UNIDAD:
// Sencillo o Caja full. Cada ruta + unidad guarda el historial de sus
// tarifas por vigencia:
//   · Nuevo monto     cierra la tarifa actual el día anterior y abre la nueva
//                     (el historial no se pisa: los fletes guardan la suya).
//   · Corregir        arregla un error de captura. Si algún flete ya la usa
//                     solo cambian observaciones y fecha fin. La unidad no
//                     se corrige.
//   · Terminar        le pone fecha fin (la ruta deja de tener tarifa).
//   · Borrar          solo si ningún flete la usa.
//
// Sugerencias: rutas (zona → CEDIS) con producción reciente y SIN ninguna
// tarifa vigente. Si la ruta ya tiene sencillo y le falta full, no aparece.
//
// PERMISOS POR USUARIO (los manda el backend en /catalogos):
//   puede_editar  cat_tarifas.editar   Nueva, Nuevo monto, Corregir
//   puede_baja    cat_tarifas.baja     Terminar, Borrar
// Cada quien trabaja las zonas que tiene asignadas.
// ============================================================================
interface RutaAgrupada {
    clave: string;
    id_zona: number;
    zona: string;
    id_cc: number;
    acronimo_cc: string;
    cliente: string;
    cedis: string;
    tipo_unidad: TipoUnidad;
    vigente: Tarifa | null;
    programada: Tarifa | null;
    historial: Tarifa[];
}
type Modo = { tipo: "nueva" } | { tipo: "corregir"; tarifa: Tarifa };
const num = (v: number | string | null | undefined) => Number(v ?? 0);
const pesos = (v: number | string) => num(v).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const hoy = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const vigencia = (t: Tarifa) => `${fechaCorta(t.vigente_desde)} → ${t.vigente_hasta ? fechaCorta(t.vigente_hasta) : "sin fin"}`;
const unidad = (u: number) => UNIDADES[u as TipoUnidad] ?? "—";
const CHIP: Record<Tarifa["situacion"], string> = { vigente: "chip--verde", programada: "chip--azul", vencida: "chip--gris" };
const TEXTO: Record<Tarifa["situacion"], string> = { vigente: "Vigente", programada: "Programada", vencida: "Vencida" };
// ----------------------------------------------------------------------------
// Buscador de CEDIS (son muchos)
// ----------------------------------------------------------------------------
interface OpcionCedis {
    id_cc: number;
    acronimo: string;
    cliente: string;
    cedis: string;
}
const MAX_OPCIONES = 50;
function BuscadorCedis({
    opciones,
    valor,
    onCambiar,
    deshabilitado
}: {
    opciones: OpcionCedis[];
    valor: string;
    onCambiar: (id: string) => void;
    deshabilitado?: boolean;
}) {
    const etiqueta = (o: OpcionCedis) => `${o.acronimo} · ${o.cliente} ${o.cedis}`;
    const elegida = opciones.find((o) => String(o.id_cc) === valor) ?? null;
    const nombre = elegida ? etiqueta(elegida) : "";
    const [texto, setTexto] = useState(nombre);
    const [abierto, setAbierto] = useState(false);
    const [activo, setActivo] = useState(0);
    const raiz = useRef<HTMLDivElement>(null);
    const lista = useRef<HTMLUListElement>(null);
    useEffect(() => setTexto(nombre), [nombre]);
    useEffect(() => {
        const fuera = (e: MouseEvent) => {
            if (raiz.current && !raiz.current.contains(e.target as Node)) {
                setAbierto(false);
                setTexto(nombre);
            }
        };
        document.addEventListener("mousedown", fuera);
        return () => document.removeEventListener("mousedown", fuera);
    }, [nombre]);
    const coincidencias = useMemo(() => {
        const t = normalizar(texto.trim());
        if (!t || texto === nombre) return opciones;
        return opciones.filter((o) => normalizar(`${o.acronimo} ${o.cliente} ${o.cedis}`).includes(t));
    }, [opciones, texto, nombre]);
    const visibles = coincidencias.slice(0, MAX_OPCIONES);
    useEffect(() => {
        (lista.current?.children[activo] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
    }, [activo]);
    const elegir = (o: OpcionCedis) => {
        onCambiar(String(o.id_cc));
        setTexto(etiqueta(o));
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
            setTexto(nombre);
        }
    };
    return (
        <div ref={raiz} style={{ position: "relative" }}>
            <Search
                size={16}
                aria-hidden="true"
                style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.55, pointerEvents: "none" }}
            />
            <input
                type="text"
                role="combobox"
                aria-expanded={abierto}
                aria-label="CEDIS destino"
                autoComplete="off"
                disabled={deshabilitado}
                value={texto}
                placeholder="Escribe acrónimo, cliente o CEDIS…"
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
                style={{ width: "100%", paddingLeft: 32 }}
            />
            {abierto && !deshabilitado && (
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
                        visibles.map((o, i) => (
                            <li
                                key={o.id_cc}
                                role="option"
                                aria-selected={String(o.id_cc) === valor}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    elegir(o);
                                }}
                                onMouseEnter={() => setActivo(i)}
                                style={{
                                    padding: "8px 10px",
                                    borderRadius: 6,
                                    cursor: "pointer",
                                    background: i === activo ? "rgba(46,125,90,.12)" : "transparent"
                                }}
                            >
                                <strong>{o.acronimo}</strong> · {o.cliente} {o.cedis}
                            </li>
                        ))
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
// ----------------------------------------------------------------------------
// Página
// ----------------------------------------------------------------------------
export default function Tarifas() {
    const { avisos, mostrar, quitar } = useAvisos();
    const [catalogos, setCatalogos] = useState<CatalogosTarifas | null>(null);
    const [tarifas, setTarifas] = useState<Tarifa[]>([]);
    const [sinTarifa, setSinTarifa] = useState<RutaSinTarifa[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [zona, setZona] = useState(0);
    const [buscar, setBuscar] = useState("");
    const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
    // Formulario
    const [modo, setModo] = useState<Modo | null>(null);
    const [fZona, setFZona] = useState("");
    const [fCc, setFCc] = useState("");
    const [fUnidad, setFUnidad] = useState("");
    const [fMonto, setFMonto] = useState("");
    const [fDesde, setFDesde] = useState(hoy());
    const [fHasta, setFHasta] = useState("");
    const [fObs, setFObs] = useState("");
    const [guardando, setGuardando] = useState(false);
    // Confirmaciones
    const [borrando, setBorrando] = useState<Tarifa | null>(null);
    const [terminando, setTerminando] = useState<Tarifa | null>(null);
    const [fechaFin, setFechaFin] = useState(hoy());
    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const idZona = zona || null;
            const [c, t, s] = await Promise.all([
                tarifasService.getCatalogos(),
                tarifasService.getTarifas(idZona),
                tarifasService.getSinTarifa(idZona)
            ]);
            setCatalogos(c);
            setTarifas(t);
            setSinTarifa(s);
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setCargando(false);
        }
    }, [zona]);
    useEffect(() => {
        cargar();
    }, [cargar]);
    const zonaFija = catalogos?.zona_fija ?? null;
    // Nueva, Nuevo monto y Corregir (cat_tarifas.editar)
    const puedeEditar = Boolean(catalogos?.puede_editar);
    // Terminar y Borrar (cat_tarifas.baja)
    const puedeBaja = Boolean((catalogos as (CatalogosTarifas & { puede_baja?: boolean }) | null)?.puede_baja);
    // ---- Agrupar por ruta + unidad ----
    const rutas: RutaAgrupada[] = useMemo(() => {
        const mapa = new Map<string, RutaAgrupada>();
        for (const t of tarifas) {
            const tipo = Number(t.tipo_unidad) as TipoUnidad;
            const clave = `${t.id_zona}-${t.id_cc}-${tipo}`;
            let r = mapa.get(clave);
            if (!r) {
                r = {
                    clave,
                    id_zona: t.id_zona,
                    zona: t.zona,
                    id_cc: t.id_cc,
                    acronimo_cc: t.acronimo_cc,
                    cliente: t.cliente,
                    cedis: t.cedis,
                    tipo_unidad: tipo,
                    vigente: null,
                    programada: null,
                    historial: []
                };
                mapa.set(clave, r);
            }
            r.historial.push(t);
            if (t.situacion === "vigente") r.vigente = t;
            // El historial viene de la más nueva a la más vieja: queda la programada más próxima
            if (t.situacion === "programada") r.programada = t;
        }
        return [...mapa.values()];
    }, [tarifas]);
    const visibles = useMemo(() => {
        const t = normalizar(buscar.trim());
        if (!t) return rutas;
        return rutas.filter((r) =>
            normalizar(`${r.zona} ${r.acronimo_cc} ${r.cliente} ${r.cedis} ${unidad(r.tipo_unidad)}`).includes(t)
        );
    }, [rutas, buscar]);
    const conteo = {
        vigentes: rutas.filter((r) => r.vigente).length,
        programadas: rutas.filter((r) => r.programada).length,
        sinTarifa: sinTarifa.length
    };
    const alternarRuta = (clave: string) =>
        setAbiertas((s) => {
            const n = new Set(s);
            if (n.has(clave)) n.delete(clave);
            else n.add(clave);
            return n;
        });
    // ---- Formulario ----
    const abrirNueva = (id_zona?: number, id_cc?: number, tipo_unidad?: number) => {
        setModo({ tipo: "nueva" });
        setFZona(String(id_zona ?? zonaFija ?? (zona || "")));
        setFCc(id_cc ? String(id_cc) : "");
        setFUnidad(tipo_unidad ? String(tipo_unidad) : "");
        setFMonto("");
        setFDesde(hoy());
        setFHasta("");
        setFObs("");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };
    const abrirCorregir = (t: Tarifa) => {
        setModo({ tipo: "corregir", tarifa: t });
        setFZona(String(t.id_zona));
        setFCc(String(t.id_cc));
        setFUnidad(String(t.tipo_unidad));
        setFMonto(String(num(t.monto)));
        setFDesde(t.vigente_desde);
        setFHasta(t.vigente_hasta ?? "");
        setFObs(t.observaciones ?? "");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };
    const corrigiendo = modo?.tipo === "corregir" ? modo.tarifa : null;
    const bloqueada = Boolean(corrigiendo && corrigiendo.usos > 0);
    const rutaForm =
        rutas.find((r) => r.id_zona === Number(fZona) && r.id_cc === Number(fCc) && r.tipo_unidad === Number(fUnidad)) ?? null;
    const ultimaRuta = rutaForm?.historial[0] ?? null;
    const montoOk = fMonto.trim() !== "" && Number(fMonto) > 0;
    const fechasOk = Boolean(fDesde) && (!fHasta || fHasta >= fDesde);
    const listo = Boolean(fZona) && Boolean(fCc) && Boolean(fUnidad) && montoOk && fechasOk && !guardando;
    const guardar = async () => {
        if (!listo || !modo) return;
        setGuardando(true);
        try {
            const comunes = {
                monto: Number(fMonto),
                vigente_desde: fDesde,
                vigente_hasta: fHasta || null,
                observaciones: fObs.trim() || null
            };
            const r =
                modo.tipo === "nueva"
                    ? await tarifasService.crear({
                          id_zona: Number(fZona),
                          id_cc: Number(fCc),
                          tipo_unidad: Number(fUnidad) as TipoUnidad,
                          ...comunes
                      })
                    : await tarifasService.corregir(modo.tarifa.id_tarifa, comunes);
            mostrar("exito", r.mensaje);
            (r.avisos ?? []).forEach((a) => mostrar("info", a));
            setModo(null);
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setGuardando(false);
        }
    };
    const confirmarBorrado = async () => {
        if (!borrando) return;
        try {
            const r = await tarifasService.eliminar(borrando.id_tarifa);
            mostrar("exito", r.mensaje);
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setBorrando(null);
        }
    };
    const confirmarTerminar = async () => {
        if (!terminando) return;
        try {
            const r = await tarifasService.terminar(terminando.id_tarifa, fechaFin);
            mostrar("exito", r.mensaje);
            cargar();
        } catch (e) {
            mostrar("error", mensajeError(e));
        } finally {
            setTerminando(null);
        }
    };
    // Corregir con puede_editar; Terminar y Borrar con puede_baja
    const acciones = (t: Tarifa) =>
        (puedeEditar || puedeBaja) && (
            <>
                {puedeEditar && (
                    <button type="button" className="boton-icono" onClick={() => abrirCorregir(t)} title="Corregir" aria-label="Corregir tarifa">
                        <Pencil size={18} />
                    </button>
                )}
                {puedeBaja && !t.vigente_hasta && (
                    <button
                        type="button"
                        className="boton-icono"
                        onClick={() => {
                            setFechaFin(t.vigente_desde > hoy() ? t.vigente_desde : hoy());
                            setTerminando(t);
                        }}
                        title="Terminar vigencia"
                        aria-label="Terminar vigencia"
                    >
                        <CalendarX size={18} />
                    </button>
                )}
                {puedeBaja && t.usos === 0 && (
                    <button
                        type="button"
                        className="boton-icono boton-icono--peligro"
                        onClick={() => setBorrando(t)}
                        title="Borrar"
                        aria-label="Borrar tarifa"
                    >
                        <Trash2 size={18} />
                    </button>
                )}
            </>
        );
    return (
        <div className="crud">
            <EncabezadoPagina titulo="Rutas y tarifas" subtitulo="Tarifa del viaje por zona de origen, CEDIS destino y tipo de unidad">
                {puedeEditar && (
                    <button type="button" className="boton-encabezado boton-encabezado--primario" onClick={() => abrirNueva()}>
                        <Plus size={18} />
                        <span>Nueva tarifa</span>
                    </button>
                )}
            </EncabezadoPagina>
            {/* Resumen */}
            <section className="crud__resumen">
                <div className="mini-kpi">
                    <Route size={22} />
                    <div>
                        <strong>{conteo.vigentes}</strong>
                        <span>Tarifas vigentes</span>
                    </div>
                </div>
                <div className="mini-kpi mini-kpi--gris">
                    <Route size={22} />
                    <div>
                        <strong>{conteo.programadas}</strong>
                        <span>Con cambio programado</span>
                    </div>
                </div>
                <div className={`mini-kpi ${conteo.sinTarifa > 0 ? "mini-kpi--ambar" : ""}`}>
                    <MapPin size={22} />
                    <div>
                        <strong>{conteo.sinTarifa}</strong>
                        <span>Rutas sin tarifa</span>
                    </div>
                </div>
            </section>
            {/* Alta / corrección */}
            {modo && catalogos && (
                <section className="panel">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <h3 style={{ margin: 0 }}>{corrigiendo ? "Corregir tarifa" : "Nueva tarifa"}</h3>
                        <button type="button" className="boton-icono" onClick={() => setModo(null)} title="Cerrar" aria-label="Cerrar formulario">
                            <X size={18} />
                        </button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12 }}>
                        <label className="campo">
                            <span>
                                Zona de origen <em className="campo__requerido">*</em>
                            </span>
                            <select
                                className="selector"
                                value={fZona}
                                onChange={(e) => setFZona(e.target.value)}
                                disabled={Boolean(corrigiendo) || zonaFija !== null}
                            >
                                <option value="">Selecciona…</option>
                                {catalogos.zonas.map((z) => (
                                    <option key={z.id_zona} value={z.id_zona}>
                                        {z.nombre}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <div className="campo" style={{ gridColumn: "span 2" }}>
                            <span>
                                CEDIS destino <em className="campo__requerido">*</em>
                            </span>
                            <BuscadorCedis opciones={catalogos.cedis} valor={fCc} onCambiar={setFCc} deshabilitado={Boolean(corrigiendo)} />
                        </div>
                        <label className="campo">
                            <span>
                                Tipo de unidad <em className="campo__requerido">*</em>
                            </span>
                            <select className="selector" value={fUnidad} onChange={(e) => setFUnidad(e.target.value)} disabled={Boolean(corrigiendo)}>
                                <option value="">Selecciona…</option>
                                <option value="1">{UNIDADES[1]}</option>
                                <option value="2">{UNIDADES[2]}</option>
                            </select>
                        </label>
                        <label className="campo">
                            <span>
                                Monto del viaje <em className="campo__requerido">*</em>
                            </span>
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                inputMode="decimal"
                                value={fMonto}
                                onChange={(e) => setFMonto(e.target.value)}
                                disabled={bloqueada}
                                placeholder="0.00"
                            />
                        </label>
                        <label className="campo">
                            <span>
                                Vigente desde <em className="campo__requerido">*</em>
                            </span>
                            <input type="date" value={fDesde} onChange={(e) => setFDesde(e.target.value)} disabled={bloqueada} />
                        </label>
                        <label className="campo">
                            <span>Vigente hasta</span>
                            <input type="date" value={fHasta} min={fDesde} onChange={(e) => setFHasta(e.target.value)} />
                        </label>
                        <label className="campo" style={{ gridColumn: "1 / -1" }}>
                            <span>Observaciones</span>
                            <input type="text" maxLength={250} value={fObs} onChange={(e) => setFObs(e.target.value)} placeholder="Opcional" />
                        </label>
                    </div>
                    {corrigiendo && (
                        <p className="importacion__nota" style={{ marginTop: 8 }}>
                            La zona, el CEDIS y el tipo de unidad no se corrigen. Si se capturó mal la unidad, bórrala (si ningún flete la usa) o
                            termínala y captura la correcta.
                        </p>
                    )}
                    {bloqueada && corrigiendo && (
                        <p className="modal__advertencia" style={{ marginTop: 8 }}>
                            {corrigiendo.usos} flete(s) ya usan esta tarifa: solo cambian la fecha fin y las observaciones. Si el precio cambió,
                            captura una tarifa nueva desde la fecha del cambio.
                        </p>
                    )}
                    {!corrigiendo && ultimaRuta && !ultimaRuta.vigente_hasta && fDesde > ultimaRuta.vigente_desde && (
                        <p className="importacion__nota" style={{ marginTop: 8 }}>
                            La tarifa actual de {unidad(Number(fUnidad)).toLowerCase()} de {pesos(ultimaRuta.monto)} se cerrará el día anterior
                            al {fechaCorta(fDesde)}.
                        </p>
                    )}
                    {!corrigiendo && ultimaRuta && fDesde <= ultimaRuta.vigente_desde && (
                        <p className="modal__advertencia" style={{ marginTop: 8 }}>
                            Esta ruta ya tiene tarifa de {unidad(Number(fUnidad)).toLowerCase()} desde el {fechaCorta(ultimaRuta.vigente_desde)}:
                            la nueva debe empezar después, o corrige la existente.
                        </p>
                    )}
                    {fHasta && fHasta < fDesde && (
                        <p className="modal__advertencia" style={{ marginTop: 8 }}>
                            La fecha fin no puede ser antes del inicio.
                        </p>
                    )}
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                        <button type="button" className="boton boton--primario boton--auto" disabled={!listo} onClick={guardar}>
                            {guardando ? "Guardando…" : corrigiendo ? "Guardar corrección" : "Guardar tarifa"}
                        </button>
                    </div>
                </section>
            )}
            <section className="panel">
                {/* Barra de herramientas */}
                <div className="crud__barra">
                    <label className="buscador">
                        <Search size={18} />
                        <input
                            type="search"
                            value={buscar}
                            onChange={(e) => setBuscar(e.target.value)}
                            placeholder="Buscar CEDIS, cliente, zona o unidad…"
                        />
                    </label>
                    {zonaFija === null && catalogos && (
                        <div className="segmentado" role="tablist">
                            {[{ id_zona: 0, nombre: "Todas" }, ...catalogos.zonas].map((z) => (
                                <button
                                    key={z.id_zona}
                                    type="button"
                                    role="tab"
                                    aria-selected={zona === z.id_zona}
                                    className={zona === z.id_zona ? "activo" : ""}
                                    onClick={() => setZona(z.id_zona)}
                                >
                                    {z.nombre}
                                </button>
                            ))}
                        </div>
                    )}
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
                {/* Rutas sin tarifa */}
                {sinTarifa.length > 0 && (
                    <div style={{ margin: "4px 0 12px" }}>
                        <p className="importacion__nota" style={{ marginBottom: 6 }}>
                            Rutas con producción de los últimos 60 días y sin tarifa vigente
                            {puedeEditar ? " (clic para capturarla)" : ""}:
                        </p>
                        <div className="filtros-activos">
                            {sinTarifa.map((s) => {
                                const texto = `${s.zona} → ${s.acronimo_cc}`;
                                const detalle = `${s.cliente} ${s.cedis} · ${s.lineas} línea(s), último empaque ${fechaCorta(s.ultimo_empaque)}`;
                                return puedeEditar ? (
                                    <button
                                        key={`${s.id_zona}-${s.id_cc}`}
                                        type="button"
                                        className="chip chip--ambar"
                                        onClick={() => abrirNueva(s.id_zona, s.id_cc)}
                                        title={detalle}
                                        style={{ cursor: "pointer", border: "none" }}
                                    >
                                        {texto}
                                    </button>
                                ) : (
                                    <span key={`${s.id_zona}-${s.id_cc}`} className="chip chip--ambar" title={detalle}>
                                        {texto}
                                    </span>
                                );
                            })}
                        </div>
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
                {/* Tabla */}
                {cargando && rutas.length === 0 ? (
                    <div className="crud__vacio">
                        <div className="spinner" />
                        <p>Cargando tarifas…</p>
                    </div>
                ) : visibles.length === 0 && !error ? (
                    <div className="crud__vacio">
                        <Route size={40} />
                        <p>{buscar ? `Ninguna ruta coincide con "${buscar}".` : "Todavía no hay tarifas capturadas."}</p>
                        {!buscar && puedeEditar && (
                            <button type="button" className="boton boton--primario boton--auto" onClick={() => abrirNueva()}>
                                <Plus size={18} /> Capturar la primera
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="tabla-contenedor">
                        <table className="tabla tabla--crud">
                            <thead>
                                <tr>
                                    <th />
                                    <th>Origen</th>
                                    <th>Destino</th>
                                    <th>Unidad</th>
                                    <th>Tarifa vigente</th>
                                    <th>Vigencia</th>
                                    <th>Próximo cambio</th>
                                    <th>Fletes</th>
                                    <th className="acciones">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibles.map((r) => (
                                    <FilaRuta
                                        key={r.clave}
                                        ruta={r}
                                        abierta={abiertas.has(r.clave)}
                                        onAlternar={() => alternarRuta(r.clave)}
                                        acciones={acciones}
                                        nuevoMonto={
                                            puedeEditar ? (
                                                <button
                                                    type="button"
                                                    className="enlace enlace--verde"
                                                    onClick={() => abrirNueva(r.id_zona, r.id_cc, r.tipo_unidad)}
                                                >
                                                    <Plus size={14} /> {r.vigente ? "Nuevo monto" : "Agregar tarifa"}
                                                </button>
                                            ) : null
                                        }
                                    />
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {!cargando && visibles.length > 0 && (
                    <p className="crud__pie">
                        Mostrando {visibles.length} de {rutas.length} ruta(s)
                    </p>
                )}
            </section>
            {borrando && (
                <ModalConfirmar
                    titulo="Borrar tarifa"
                    etiquetaConfirmar="Borrar"
                    tono="primario"
                    descripcion={
                        <p>
                            Se borra la tarifa de {unidad(borrando.tipo_unidad).toLowerCase()} de {pesos(borrando.monto)} de {borrando.zona} →{" "}
                            {borrando.acronimo_cc} ({vigencia(borrando)}). Ningún flete la usa.
                        </p>
                    }
                    onConfirmar={confirmarBorrado}
                    onCerrar={() => setBorrando(null)}
                />
            )}
            {terminando && (
                <ModalConfirmar
                    titulo="Terminar vigencia"
                    etiquetaConfirmar="Terminar"
                    tono="primario"
                    descripcion={
                        <div style={{ display: "grid", gap: 8 }}>
                            <p style={{ margin: 0 }}>
                                {terminando.zona} → {terminando.acronimo_cc} · {unidad(terminando.tipo_unidad)} · {pesos(terminando.monto)}.
                                Después de esta fecha la ruta queda sin tarifa de esa unidad y los fletes nuevos piden motivos de desviación.
                            </p>
                            <label className="campo">
                                <span>Vigente hasta</span>
                                <input type="date" value={fechaFin} min={terminando.vigente_desde} onChange={(e) => setFechaFin(e.target.value)} />
                            </label>
                        </div>
                    }
                    onConfirmar={confirmarTerminar}
                    onCerrar={() => setTerminando(null)}
                />
            )}
            <Avisos avisos={avisos} onCerrar={quitar} />
        </div>
    );
}
// ----------------------------------------------------------------------------
// Fila de una ruta + unidad, con su historial desplegable
// ----------------------------------------------------------------------------
function FilaRuta({
    ruta: r,
    abierta,
    onAlternar,
    acciones,
    nuevoMonto
}: {
    ruta: RutaAgrupada;
    abierta: boolean;
    onAlternar: () => void;
    acciones: (t: Tarifa) => ReactNode;
    nuevoMonto: ReactNode;
}) {
    const actual = r.vigente;
    const usos = r.historial.reduce((s, t) => s + t.usos, 0);
    return (
        <>
            <tr>
                <td>
                    <button
                        type="button"
                        className="boton-icono"
                        onClick={onAlternar}
                        aria-expanded={abierta}
                        aria-label={abierta ? "Ocultar historial" : "Ver historial"}
                        title={abierta ? "Ocultar historial" : `Ver historial (${r.historial.length})`}
                    >
                        {abierta ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                </td>
                <td data-etiqueta="Origen">{r.zona}</td>
                <td data-etiqueta="Destino">
                    <div className="celda-doble">
                        <span>{r.acronimo_cc}</span>
                        <small>
                            {r.cliente} · {r.cedis}
                        </small>
                    </div>
                </td>
                <td data-etiqueta="Unidad">
                    <span className={`chip ${r.tipo_unidad === 2 ? "chip--azul" : "chip--gris"}`}>{unidad(r.tipo_unidad)}</span>
                </td>
                <td data-etiqueta="Tarifa vigente">
                    {actual ? <strong>{pesos(actual.monto)}</strong> : <span className="chip chip--ambar">Sin tarifa vigente</span>}
                </td>
                <td data-etiqueta="Vigencia">{actual ? vigencia(actual) : "—"}</td>
                <td data-etiqueta="Próximo cambio">
                    {r.programada ? (
                        <div className="celda-doble">
                            <span>{pesos(r.programada.monto)}</span>
                            <small>desde {fechaCorta(r.programada.vigente_desde)}</small>
                        </div>
                    ) : (
                        "—"
                    )}
                </td>
                <td data-etiqueta="Fletes">{usos}</td>
                <td className="acciones">{nuevoMonto}</td>
            </tr>
            {abierta &&
                r.historial.map((t) => (
                    <tr key={t.id_tarifa} className={t.situacion === "vencida" ? "fila--baja" : ""}>
                        <td />
                        <td colSpan={3} data-etiqueta="Historial">
                            <span className={`chip ${CHIP[t.situacion]}`}>{TEXTO[t.situacion]}</span>
                            {t.observaciones && <small style={{ marginLeft: 8, opacity: 0.75 }}>{t.observaciones}</small>}
                        </td>
                        <td data-etiqueta="Monto">{pesos(t.monto)}</td>
                        <td data-etiqueta="Vigencia">{vigencia(t)}</td>
                        <td data-etiqueta="Capturó">
                            <small>
                                {t.usuario ?? "—"} · {t.fecha_registro}
                            </small>
                        </td>
                        <td data-etiqueta="Fletes">{t.usos}</td>
                        <td className="acciones">{acciones(t)}</td>
                    </tr>
                ))}
        </>
    );
}
