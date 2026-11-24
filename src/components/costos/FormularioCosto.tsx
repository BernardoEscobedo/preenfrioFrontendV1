import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Plus, Save, Search, Trash2, Truck, X } from "lucide-react";
import { mensajeError } from "../../api/axios";
import * as costosService from "../../services/costosTransporte.service";
import { fechaCorta, hoyISO, normalizar } from "../../utils/formato";
import type { CatalogosCosto, DatosCosto, DespachoPendiente, FleteCosto, RespuestaCosto } from "../../types/costoTransporte";

// ============================================================================
// FORMULARIO DEL COSTO DE TRANSPORTE
// ============================================================================
// Tres modos:
//   despacho     costo de un despacho que ya salió (flete con fruta, tipo 1)
//   editar       corregir una OC capturada, por autorizar o rechazada
//                (autorizada o cancelada: solo lectura, salvo cita y OV)
//   noplaneado   viaje vacío (2) o de materiales (3), sin despacho
//
// El PRESUPUESTO es la tarifa del VIAJE. En el flete con fruta es DESVIACIÓN
// (pide motivos de nivel 2 y 3 y va con el gerente) si:
//   · no hay tarifa vigente, o
//   · el monto del viaje pasa la tarifa, o
//   · lleva cualquier gasto adicional, aunque el total no pase la tarifa.
// Los no planeados y los viajes adicionales (LOCAL) siempre los piden.
// Cita y orden de venta del despacho las captura Transporte aquí.
// ============================================================================

export type ModoCosto = { modo: "despacho"; despacho: DespachoPendiente } | { modo: "editar"; flete: FleteCosto } | { modo: "noplaneado" };

const UNIDADES: Record<number, string> = { 1: "Sencillo", 2: "Caja full" };
const num = (v: number | string | null | undefined) => Number(v ?? 0);
const pesos = (v: number) => v.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const montoValido = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;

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

let siguiente = 1;

// ----------------------------------------------------------------------------
// Buscador con lista dentro del formulario
// ----------------------------------------------------------------------------
interface Opcion {
    valor: string;
    principal: string;
    secundario?: string;
}

function Buscador({
    opciones,
    valor,
    onCambiar,
    placeholder,
    etiqueta,
    deshabilitado
}: {
    opciones: Opcion[];
    valor: string;
    onCambiar: (v: string) => void;
    placeholder: string;
    etiqueta: string;
    deshabilitado?: boolean;
}) {
    const elegida = opciones.find((o) => o.valor === valor) ?? null;
    const texto0 = elegida ? [elegida.principal, elegida.secundario].filter(Boolean).join(" · ") : "";
    const [texto, setTexto] = useState(texto0);
    const [abierto, setAbierto] = useState(false);
    const [activo, setActivo] = useState(0);
    const raiz = useRef<HTMLDivElement>(null);

    useEffect(() => setTexto(texto0), [texto0]);
    useEffect(() => {
        const fuera = (e: MouseEvent) => {
            if (raiz.current && !raiz.current.contains(e.target as Node)) {
                setAbierto(false);
                setTexto(texto0);
            }
        };
        document.addEventListener("mousedown", fuera);
        return () => document.removeEventListener("mousedown", fuera);
    }, [texto0]);

    const visibles = useMemo(() => {
        const t = normalizar(texto.trim());
        const lista = !t || texto === texto0 ? opciones : opciones.filter((o) => normalizar(`${o.principal} ${o.secundario ?? ""}`).includes(t));
        return lista.slice(0, 50);
    }, [opciones, texto, texto0]);

    const elegir = (o: Opcion) => {
        onCambiar(o.valor);
        setTexto([o.principal, o.secundario].filter(Boolean).join(" · "));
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
            setTexto(texto0);
        }
    };

    return (
        <div ref={raiz}>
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
                    aria-label={etiqueta}
                    autoComplete="off"
                    value={texto}
                    placeholder={placeholder}
                    disabled={deshabilitado}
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
            </div>
            {abierto && !deshabilitado && (
                <ul
                    role="listbox"
                    style={{
                        margin: "4px 0 0",
                        padding: 4,
                        listStyle: "none",
                        maxHeight: 220,
                        overflowY: "auto",
                        background: "var(--color-superficie, #fff)",
                        border: "1px solid var(--color-borde, #d0d7d4)",
                        borderRadius: 8
                    }}
                >
                    {visibles.length === 0 ? (
                        <li style={{ padding: "8px 10px", opacity: 0.7 }}>Sin coincidencias</li>
                    ) : (
                        visibles.map((o, i) => (
                            <li
                                key={o.valor}
                                role="option"
                                aria-selected={o.valor === valor}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    elegir(o);
                                }}
                                onMouseEnter={() => setActivo(i)}
                                style={{
                                    padding: "7px 10px",
                                    borderRadius: 6,
                                    cursor: "pointer",
                                    background: i === activo ? "rgba(46,125,90,.12)" : "transparent"
                                }}
                            >
                                <strong>{o.principal}</strong>
                                {o.secundario ? ` · ${o.secundario}` : ""}
                            </li>
                        ))
                    )}
                </ul>
            )}
        </div>
    );
}

// ----------------------------------------------------------------------------
interface Props {
    cat: CatalogosCosto;
    modo: ModoCosto;
    onCerrar: () => void;
    onGuardado: (r: RespuestaCosto) => void;
}

export default function FormularioCosto({ cat, modo, onCerrar, onGuardado }: Props) {
    const flete = modo.modo === "editar" ? modo.flete : null;
    const despacho = modo.modo === "despacho" ? modo.despacho : null;
    const tipo = modo.modo === "despacho" ? 1 : flete ? Number(flete.tipo) : null; // null = no planeado nuevo
    const editable = cat.puede_editar && (!flete || [1, 2, 4].includes(Number(flete.estado)));
    const conDespacho = Boolean(despacho || (flete && flete.id_despacho));

    // ---- Viaje no planeado ----
    const [tipoNP, setTipoNP] = useState<string>(flete && flete.tipo !== 1 ? String(flete.tipo) : "2");
    const [zona, setZona] = useState(String(flete?.id_zona ?? cat.zona_fija ?? cat.zonas[0]?.id_zona ?? ""));
    const [idCc, setIdCc] = useState(flete?.id_cc && flete.tipo !== 1 ? String(flete.id_cc) : "");
    const [idLinea, setIdLinea] = useState(flete && flete.tipo !== 1 ? String(flete.id_linea_fletera) : "");
    const [unidad, setUnidad] = useState(flete?.tipo_unidad ? String(flete.tipo_unidad) : "1");
    const [fecha, setFecha] = useState(flete?.fecha_txt ?? hoyISO());

    // ---- Costo ----
    const [monto, setMonto] = useState(
        flete ? String(num(flete.monto_viaje)) : despacho?.tarifa !== null && despacho?.tarifa !== undefined ? String(num(despacho.tarifa)) : ""
    );
    const [conceptos, setConceptos] = useState<ConceptoForm[]>(
        (flete?.conceptos ?? []).map((k) => ({
            clave: siguiente++,
            id_concepto: String(k.id_concepto),
            monto: String(num(k.monto)),
            comentario: k.comentario ?? ""
        }))
    );
    const [adicionales, setAdicionales] = useState<AdicionalForm[]>(
        (flete?.adicionales ?? []).map((a) => ({
            clave: siguiente++,
            id_flete: a.id_flete,
            idLinea: String(a.id_linea_fletera),
            unidad: String(a.tipo_unidad ?? 1),
            monto: String(num(a.monto_viaje)),
            n2: a.id_motivo_n2 ? String(a.id_motivo_n2) : "",
            n3: a.id_motivo_n3 ? String(a.id_motivo_n3) : "",
            comentario: a.justificacion ?? ""
        }))
    );
    const [n2, setN2] = useState(flete?.id_motivo_n2 ? String(flete.id_motivo_n2) : "");
    const [n3, setN3] = useState(flete?.id_motivo_n3 ? String(flete.id_motivo_n3) : "");
    const [justificacion, setJustificacion] = useState(flete?.justificacion ?? "");

    // ---- Cita y OV ----
    const citaInicial = despacho?.cita ?? flete?.cita ?? "";
    const ovInicial = despacho?.orden_venta ?? flete?.orden_venta ?? "";
    const [cita, setCita] = useState(citaInicial);
    const [ov, setOv] = useState(ovInicial);

    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    // ---- Derivados ----
    const tipoEfectivo = tipo ?? Number(tipoNP);
    const presupuesto =
        tipoEfectivo === 1
            ? despacho
                ? despacho.tarifa === null
                    ? null
                    : num(despacho.tarifa)
                : flete?.presupuesto === null || flete?.presupuesto === undefined
                  ? null
                  : num(flete.presupuesto)
            : null;
    const montoViaje = montoValido(monto) ? Number(monto) : 0;
    const totalGastos = conceptos.reduce((s, k) => s + (montoValido(k.monto) ? Number(k.monto) : 0), 0);
    const totalAdic = adicionales.reduce((s, a) => s + (montoValido(a.monto) ? Number(a.monto) : 0), 0);
    const total = montoViaje + totalGastos;

    // El presupuesto es la tarifa del VIAJE; los gastos adicionales siempre son desviación
    const viajeExcede = presupuesto !== null && montoViaje > presupuesto;
    const razones: string[] = [];
    if (tipoEfectivo !== 1) razones.push("es un viaje no planeado");
    else {
        if (presupuesto === null) razones.push("no hay tarifa vigente para esta ruta y unidad");
        else if (viajeExcede) razones.push(`el viaje pasa la tarifa por ${pesos(montoViaje - presupuesto)}`);
        if (totalGastos > 0) razones.push(`lleva ${pesos(totalGastos)} de gastos adicionales`);
    }
    const esDesviacion = razones.length > 0;

    const hijosDe = (padre: number | null) =>
        padre === null ? [] : cat.relaciones.filter((r) => Number(r.id_padre) === padre).map((r) => Number(r.id_hijo));
    const motivosN2 = (n1: number | null) => {
        const h = hijosDe(n1);
        return cat.motivos.filter((m) => m.nivel === 2 && (h.length === 0 || h.includes(m.id_motivo)));
    };
    const motivosN3 = (n2v: string) => {
        const h = hijosDe(n2v ? Number(n2v) : null);
        return cat.motivos.filter((m) => m.nivel === 3 && (h.length === 0 || h.includes(m.id_motivo)));
    };
    const n1Principal = tipoEfectivo === 1 ? cat.id_motivo_fuera_presupuesto : cat.id_motivo_no_planeado;

    const opcionesLinea = useMemo<Opcion[]>(
        () => cat.lineas_fleteras.map((l) => ({ valor: String(l.id_linea_fletera), principal: l.razon_social })),
        [cat]
    );
    const opcionesCedis = useMemo<Opcion[]>(
        () => cat.cedis.map((c) => ({ valor: String(c.id_cc), principal: c.acronimo, secundario: `${c.cliente} ${c.cedis}` })),
        [cat]
    );

    // ---- Validación ----
    const problema = (): string | null => {
        if (tipo === null || (flete && flete.tipo !== 1)) {
            if (!zona) return "Elige la zona de origen.";
            if (!idLinea) return "Elige la línea fletera.";
            if (!fecha) return "Indica la fecha del viaje.";
        }
        if (!montoValido(monto)) return "Captura el monto del viaje.";
        for (const [i, k] of conceptos.entries()) {
            if (!k.id_concepto) return `Gasto adicional ${i + 1}: elige el concepto.`;
            if (!montoValido(k.monto)) return `Gasto adicional ${i + 1}: captura el monto.`;
        }
        if (esDesviacion && (!n2 || !n3)) return `Es desviación (${razones.join(" y ")}): elige el motivo de nivel 2 y de nivel 3.`;
        for (const [i, a] of adicionales.entries()) {
            if (!a.idLinea) return `Viaje adicional ${i + 1}: elige la línea fletera.`;
            if (!montoValido(a.monto) || Number(a.monto) <= 0) return `Viaje adicional ${i + 1}: captura el monto.`;
            if (!a.n2 || !a.n3) return `Viaje adicional ${i + 1}: elige los motivos.`;
        }
        return null;
    };

    const datos = (): DatosCosto => ({
        monto_viaje: montoViaje,
        id_motivo_n2: esDesviacion && n2 ? Number(n2) : null,
        id_motivo_n3: esDesviacion && n3 ? Number(n3) : null,
        justificacion: justificacion.trim() || null,
        conceptos: conceptos.map((k) => ({ id_concepto: Number(k.id_concepto), monto: Number(k.monto), comentario: k.comentario.trim() || null })),
        adicionales: adicionales.map((a) => ({
            id_flete: a.id_flete,
            id_linea_fletera: Number(a.idLinea),
            tipo_unidad: Number(a.unidad),
            monto_viaje: Number(a.monto),
            id_motivo_n2: Number(a.n2),
            id_motivo_n3: Number(a.n3),
            justificacion: a.comentario.trim() || null
        })),
        viaje:
            tipoEfectivo === 1
                ? null
                : {
                      tipo: Number(tipoNP) as 2 | 3,
                      id_zona: Number(zona),
                      id_cc: idCc ? Number(idCc) : null,
                      id_linea_fletera: Number(idLinea),
                      tipo_unidad: Number(unidad),
                      fecha
                  },
        ...(conDespacho ? { cita: cita.trim().toUpperCase() || null, orden_venta: ov.trim().toUpperCase() || null } : {})
    });

    const guardar = async () => {
        const p = problema();
        if (p) return setError(p);
        setError("");
        setGuardando(true);
        try {
            const r =
                modo.modo === "despacho"
                    ? await costosService.capturarDespacho(modo.despacho.id_despacho, datos())
                    : modo.modo === "editar"
                      ? await costosService.corregir(modo.flete.id_flete, datos())
                      : await costosService.capturarNoPlaneado(datos());
            onGuardado(r);
        } catch (e) {
            setError(mensajeError(e));
            setGuardando(false);
        }
    };

    // Autorizada / cancelada: solo cita y OV
    const guardarSoloCita = async () => {
        const id = despacho?.id_despacho ?? flete?.id_despacho;
        if (!id) return;
        setGuardando(true);
        setError("");
        try {
            onGuardado(await costosService.guardarCita(id, cita.trim().toUpperCase() || null, ov.trim().toUpperCase() || null));
        } catch (e) {
            setError(mensajeError(e));
            setGuardando(false);
        }
    };

    const titulo =
        modo.modo === "despacho"
            ? `Costo del despacho ${modo.despacho.folio_despacho}`
            : modo.modo === "editar"
              ? `OC ${modo.flete.id_flete} · ${modo.flete.tipo_texto}`
              : "Nuevo flete no planeado";

    const bloqueado = !editable || guardando;

    return (
        <section className="panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h3 style={{ margin: 0 }}>
                    <Truck size={18} className="icono-en-linea" /> {titulo}
                </h3>
                <button type="button" className="boton-icono" onClick={onCerrar} title="Cerrar" aria-label="Cerrar formulario">
                    <X size={18} />
                </button>
            </div>

            {/* ---- Encabezado del despacho / OC ---- */}
            {(despacho || (flete && flete.tipo === 1)) && (
                <div className="asistente__resumen" style={{ marginTop: 12 }}>
                    <div>
                        <small>Despacho</small>
                        <strong>
                            {despacho?.folio_despacho ?? flete?.folio_despacho} · {fechaCorta(despacho?.fecha_despacho ?? flete?.fecha_txt ?? "")}
                        </strong>
                    </div>
                    <div>
                        <small>Destino</small>
                        <strong>
                            {despacho?.acronimo_cc ?? flete?.acronimo_cc} · {despacho?.cliente ?? flete?.cliente} {despacho?.cedis ?? flete?.cedis}
                        </strong>
                    </div>
                    <div>
                        <small>Línea · Unidad</small>
                        <strong>
                            {despacho?.razon_social ?? flete?.razon_social} ·{" "}
                            {UNIDADES[Number(despacho?.tipo_unidad ?? flete?.tipo_unidad ?? 1)]}
                        </strong>
                    </div>
                    <div>
                        <small>Carga</small>
                        <strong>
                            {num(despacho?.cantidad_tarimas ?? flete?.cantidad_tarimas)} tar · {num(despacho?.cantidad_cajas ?? flete?.cantidad_cajas)} cj
                        </strong>
                    </div>
                    <div>
                        <small>Tarifa del viaje ({despacho?.zona ?? flete?.zona_texto})</small>
                        <strong>{presupuesto === null ? "Sin tarifa vigente" : pesos(presupuesto)}</strong>
                    </div>
                    {(despacho?.fecha_cita || flete?.fecha_cita_txt) && (
                        <div>
                            <small>Fecha de cita</small>
                            <strong>{fechaCorta(despacho?.fecha_cita ?? flete?.fecha_cita_txt ?? "")}</strong>
                        </div>
                    )}
                </div>
            )}

            {flete && Number(flete.estado) === 4 && flete.comentario_gerente && (
                <div className="alerta alerta--error" style={{ marginTop: 10 }}>
                    <strong>Rechazada por el gerente:</strong> {flete.comentario_gerente}. Corrige y guarda: regresa a autorización.
                </div>
            )}
            {flete && Number(flete.requiere_revision) === 1 && (
                <div className="alerta alerta--aviso" style={{ marginTop: 10 }}>
                    Revisa el costo y guarda para confirmarlo (el despacho cambió o faltan los motivos de la desviación).
                </div>
            )}
            {!editable && flete && (
                <p className="importacion__nota" style={{ marginTop: 10 }}>
                    La OC está {flete.estado_texto.toLowerCase()}: el costo ya no se corrige.
                </p>
            )}

            {/* ---- Viaje no planeado ---- */}
            {tipoEfectivo !== 1 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12 }}>
                    <label className="campo">
                        <span>
                            Tipo de viaje <em className="campo__requerido">*</em>
                        </span>
                        <select className="selector" value={tipoNP} onChange={(e) => setTipoNP(e.target.value)} disabled={bloqueado || Boolean(flete)}>
                            <option value="2">Vacío</option>
                            <option value="3">Materiales</option>
                        </select>
                    </label>
                    <label className="campo">
                        <span>
                            Zona de origen <em className="campo__requerido">*</em>
                        </span>
                        <select className="selector" value={zona} onChange={(e) => setZona(e.target.value)} disabled={bloqueado || cat.zona_fija !== null}>
                            <option value="">Selecciona…</option>
                            {cat.zonas.map((z) => (
                                <option key={z.id_zona} value={z.id_zona}>
                                    {z.nombre}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="campo">
                        <span>
                            Fecha <em className="campo__requerido">*</em>
                        </span>
                        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} disabled={bloqueado} />
                    </label>
                    <label className="campo">
                        <span>Unidad</span>
                        <select className="selector" value={unidad} onChange={(e) => setUnidad(e.target.value)} disabled={bloqueado}>
                            <option value="1">{UNIDADES[1]}</option>
                            <option value="2">{UNIDADES[2]}</option>
                        </select>
                    </label>
                    <div className="campo" style={{ gridColumn: "span 2" }}>
                        <span>
                            Línea fletera <em className="campo__requerido">*</em>
                        </span>
                        <Buscador
                            etiqueta="Línea fletera"
                            placeholder="Escribe para buscar…"
                            opciones={opcionesLinea}
                            valor={idLinea}
                            onCambiar={setIdLinea}
                            deshabilitado={bloqueado}
                        />
                    </div>
                    <div className="campo" style={{ gridColumn: "span 2" }}>
                        <span>Destino (opcional)</span>
                        <Buscador
                            etiqueta="Destino"
                            placeholder="Acrónimo, cliente o CEDIS…"
                            opciones={opcionesCedis}
                            valor={idCc}
                            onCambiar={setIdCc}
                            deshabilitado={bloqueado}
                        />
                    </div>
                </div>
            )}

            {/* ---- Monto ---- */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12 }}>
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
                        disabled={bloqueado}
                        placeholder="0.00"
                    />
                </label>
            </div>

            {/* ---- Gastos adicionales (antes de los motivos: también son desviación) ---- */}
            <div style={{ marginTop: 16 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <strong>Gastos adicionales</strong>
                    {editable && (
                        <button
                            type="button"
                            className="enlace enlace--verde"
                            onClick={() => setConceptos((cs) => [...cs, { clave: siguiente++, id_concepto: "", monto: "", comentario: "" }])}
                            disabled={guardando || cat.conceptos.length === 0 || conceptos.length >= 20}
                        >
                            <Plus size={14} /> Agregar
                        </button>
                    )}
                </div>
                {conceptos.length === 0 && (
                    <small className="campo__ayuda">Estadías, maniobras, casetas… No entran en la tarifa: cualquier gasto adicional es desviación.</small>
                )}
                {conceptos.map((k) => (
                    <div
                        key={k.clave}
                        style={{ display: "grid", gridTemplateColumns: "minmax(140px, 2fr) minmax(100px, 1fr) minmax(140px, 2fr) auto", gap: 8, marginTop: 8 }}
                    >
                        <select
                            className="selector"
                            value={k.id_concepto}
                            onChange={(e) => setConceptos((cs) => cs.map((x) => (x.clave === k.clave ? { ...x, id_concepto: e.target.value } : x)))}
                            disabled={bloqueado}
                            aria-label="Concepto"
                        >
                            <option value="">Concepto…</option>
                            {cat.conceptos.map((c) => (
                                <option key={c.id_concepto} value={c.id_concepto}>
                                    {c.nombre}
                                </option>
                            ))}
                        </select>
                        <input
                            type="number"
                            min={0}
                            step="0.01"
                            inputMode="decimal"
                            value={k.monto}
                            onChange={(e) => setConceptos((cs) => cs.map((x) => (x.clave === k.clave ? { ...x, monto: e.target.value } : x)))}
                            disabled={bloqueado}
                            placeholder="Monto"
                            aria-label="Monto"
                        />
                        <input
                            type="text"
                            maxLength={250}
                            value={k.comentario}
                            onChange={(e) => setConceptos((cs) => cs.map((x) => (x.clave === k.clave ? { ...x, comentario: e.target.value } : x)))}
                            disabled={bloqueado}
                            placeholder="Comentario"
                            aria-label="Comentario"
                        />
                        {editable ? (
                            <button
                                type="button"
                                className="boton-icono"
                                onClick={() => setConceptos((cs) => cs.filter((x) => x.clave !== k.clave))}
                                disabled={guardando}
                                title="Quitar"
                                aria-label="Quitar gasto adicional"
                            >
                                <Trash2 size={16} />
                            </button>
                        ) : (
                            <span />
                        )}
                    </div>
                ))}
            </div>

            {/* ---- Resultado y motivos ---- */}
            {montoValido(monto) && (
                <p className={esDesviacion ? "modal__advertencia" : "importacion__nota"} style={{ marginTop: 12 }}>
                    {esDesviacion
                        ? `Es desviación: ${razones.join(" y ")}. Indica los motivos; va con el gerente.`
                        : "Viaje dentro de la tarifa y sin gastos adicionales."}
                </p>
            )}

            {esDesviacion && (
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
                            disabled={bloqueado}
                        >
                            <option value="">Selecciona…</option>
                            {motivosN2(n1Principal).map((m) => (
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
                        <select className="selector" value={n3} onChange={(e) => setN3(e.target.value)} disabled={bloqueado || !n2}>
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
                            disabled={bloqueado}
                            placeholder="Opcional"
                        />
                    </label>
                </div>
            )}

            {/* ---- Viajes adicionales (solo flete con fruta) ---- */}
            {tipoEfectivo === 1 && (
                <div style={{ marginTop: 16 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <strong>Viajes adicionales</strong>
                        {editable && (
                            <button
                                type="button"
                                className="enlace enlace--verde"
                                onClick={() =>
                                    setAdicionales((as) => [
                                        ...as,
                                        { clave: siguiente++, id_flete: null, idLinea: "", unidad: "1", monto: "", n2: "", n3: "", comentario: "" }
                                    ])
                                }
                                disabled={guardando || adicionales.length >= 10}
                            >
                                <Plus size={14} /> Agregar viaje
                            </button>
                        )}
                    </div>
                    {adicionales.length === 0 && (
                        <small className="campo__ayuda">Un viaje extra con otra línea (por ejemplo el LOCAL): lleva su propia OC y va con el gerente.</small>
                    )}
                    {adicionales.map((a, i) => (
                        <div key={a.clave} style={{ marginTop: 10, padding: 12, border: "1px solid var(--color-borde, #d0d7d4)", borderRadius: 8 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                <strong>
                                    Viaje adicional {i + 1}
                                    {a.id_flete ? ` · OC ${a.id_flete}` : " · OC nueva"}
                                </strong>
                                {editable && (
                                    <button
                                        type="button"
                                        className="boton-icono"
                                        onClick={() => setAdicionales((as) => as.filter((x) => x.clave !== a.clave))}
                                        disabled={guardando}
                                        title="Quitar"
                                        aria-label={`Quitar viaje adicional ${i + 1}`}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                )}
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                                <div className="campo" style={{ gridColumn: "span 2" }}>
                                    <span>Línea fletera *</span>
                                    <Buscador
                                        etiqueta="Línea fletera"
                                        placeholder="Escribe para buscar…"
                                        opciones={opcionesLinea}
                                        valor={a.idLinea}
                                        onCambiar={(v) => setAdicionales((as) => as.map((x) => (x.clave === a.clave ? { ...x, idLinea: v } : x)))}
                                        deshabilitado={bloqueado}
                                    />
                                </div>
                                <label className="campo">
                                    <span>Unidad</span>
                                    <select
                                        className="selector"
                                        value={a.unidad}
                                        onChange={(e) => setAdicionales((as) => as.map((x) => (x.clave === a.clave ? { ...x, unidad: e.target.value } : x)))}
                                        disabled={bloqueado}
                                    >
                                        <option value="1">{UNIDADES[1]}</option>
                                        <option value="2">{UNIDADES[2]}</option>
                                    </select>
                                </label>
                                <label className="campo">
                                    <span>Monto *</span>
                                    <input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        inputMode="decimal"
                                        value={a.monto}
                                        onChange={(e) => setAdicionales((as) => as.map((x) => (x.clave === a.clave ? { ...x, monto: e.target.value } : x)))}
                                        disabled={bloqueado}
                                    />
                                </label>
                                <label className="campo">
                                    <span>Motivo nivel 2 *</span>
                                    <select
                                        className="selector"
                                        value={a.n2}
                                        onChange={(e) =>
                                            setAdicionales((as) => as.map((x) => (x.clave === a.clave ? { ...x, n2: e.target.value, n3: "" } : x)))
                                        }
                                        disabled={bloqueado}
                                    >
                                        <option value="">Selecciona…</option>
                                        {motivosN2(cat.id_motivo_no_planeado).map((m) => (
                                            <option key={m.id_motivo} value={m.id_motivo}>
                                                {m.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="campo">
                                    <span>Motivo nivel 3 *</span>
                                    <select
                                        className="selector"
                                        value={a.n3}
                                        onChange={(e) => setAdicionales((as) => as.map((x) => (x.clave === a.clave ? { ...x, n3: e.target.value } : x)))}
                                        disabled={bloqueado || !a.n2}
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
                                        onChange={(e) => setAdicionales((as) => as.map((x) => (x.clave === a.clave ? { ...x, comentario: e.target.value } : x)))}
                                        disabled={bloqueado}
                                        placeholder="Ej. LOCAL Mc Allen"
                                    />
                                </label>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* ---- Cita y OV (Transporte) ---- */}
            {conDespacho && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 16 }}>
                    <label className="campo">
                        <span>Cita</span>
                        <input
                            type="text"
                            className="mono"
                            maxLength={50}
                            value={cita}
                            onChange={(e) => setCita(e.target.value.toUpperCase())}
                            disabled={!cat.puede_editar || guardando}
                        />
                    </label>
                    <label className="campo">
                        <span>Orden de venta</span>
                        <input
                            type="text"
                            className="mono"
                            maxLength={50}
                            value={ov}
                            onChange={(e) => setOv(e.target.value.toUpperCase())}
                            disabled={!cat.puede_editar || guardando}
                        />
                    </label>
                </div>
            )}

            {error && (
                <div className="alerta alerta--error" style={{ marginTop: 12 }}>
                    {error}
                </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 16 }}>
                <span>
                    Viaje {pesos(montoViaje)}
                    {presupuesto !== null ? ` (tarifa ${pesos(presupuesto)})` : ""} + gastos {pesos(totalGastos)} = <strong>{pesos(total)}</strong>
                    {totalAdic > 0 && (
                        <>
                            {" "}
                            · viajes adicionales <strong>{pesos(totalAdic)}</strong> · total OC <strong>{pesos(total + totalAdic)}</strong>
                        </>
                    )}
                </span>
                {editable ? (
                    <button type="button" className="boton boton--primario boton--auto" onClick={guardar} disabled={guardando}>
                        <Save size={16} /> {guardando ? "Guardando…" : modo.modo === "editar" ? "Guardar corrección" : "Guardar costo"}
                    </button>
                ) : (
                    conDespacho &&
                    cat.puede_editar && (
                        <button
                            type="button"
                            className="boton boton--primario boton--auto"
                            onClick={guardarSoloCita}
                            disabled={guardando || (cita === citaInicial && ov === ovInicial)}
                        >
                            <Save size={16} /> Guardar cita y OV
                        </button>
                    )
                )}
            </div>
        </section>
    );
}
