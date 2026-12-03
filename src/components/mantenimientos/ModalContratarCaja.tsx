import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { MapPin, Search, Snowflake, Warehouse, X } from "lucide-react";
import Modal from "../ui/Modal";
import api, { mensajeError } from "../../api/axios";
import * as temporalesService from "../../services/temporales.service";
import * as lineasService from "../../services/lineasFleteras.service";
import * as cajasService from "../../services/cajasRefrigeradas.service";
import * as tractosService from "../../services/tractocamiones.service";
import * as permisosService from "../../services/permisos.service";
import type { CajaRefrigerada } from "../../types/cajaRefrigerada";
import type { LineaFletera } from "../../types/lineaFletera";
import type { Tractocamion } from "../../types/tractocamion";
import type { CamaraMantenimiento, RespuestaMantenimiento } from "../../types/mantenimiento";

// ============================================================================
// CONTRATAR CAJA TEMPORAL (preenfrío en caja refrigerada)
// ============================================================================
// Permiso: mantenimientos.contratar_caja (lo asigna el admin).
//
// La caja se liga a:
//   · Una cámara   fuera de servicio (uno o más días) o LLENA aunque opere.
//   · Una zona     sin cámaras de preenfrío (Tabasco): funciona con reglas
//                  de preenfrío.
//
// Línea fletera y caja refrigerada se eligen con BUSCADOR (son muchas).
// La CAJA y el TRACTO (si la renta lo incluye) se eligen de la lista o se
// dan de alta ahí mismo; el backend los registra en la misma operación.
//
// Al guardar, la caja funciona como una cámara más: Recepciones, Bloques y
// pulpeos, Procesos en cámara y Movimientos. El COSTO de la renta lo captura
// el coordinador de transporte en Costos de transporte.
// ============================================================================

type Liga = "camara" | "zona";
type ModoTracto = "sin" | "elegir" | "nuevo";

const placa = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");

// ----------------------------------------------------------------------------
// Buscador (la lista se abre dentro del formulario: el modal no la recorta)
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
    const raiz = useRef<HTMLDivElement | null>(null);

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

    const normal = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const coincidencias = useMemo(() => {
        const t = normal(texto.trim());
        if (!t || texto === texto0) return opciones;
        return opciones.filter((o) => normal(`${o.principal} ${o.secundario ?? ""}`).includes(t));
    }, [opciones, texto, texto0]);
    const visibles = coincidencias.slice(0, 50);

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
            if (e.key === "Escape") e.stopPropagation();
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
                    style={{ width: "100%", paddingLeft: 32, paddingRight: valor ? 36 : undefined }}
                />
                {valor && !deshabilitado && (
                    <button
                        type="button"
                        className="boton-icono"
                        onClick={() => {
                            onCambiar("");
                            setTexto("");
                            setAbierto(true);
                        }}
                        title="Quitar"
                        aria-label={`Quitar ${etiqueta.toLowerCase()}`}
                        style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)" }}
                    >
                        <X size={14} />
                    </button>
                )}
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
                                    background: i === activo ? "rgba(46,125,90,.12)" : "transparent",
                                    fontWeight: o.valor === valor ? 600 : 400
                                }}
                            >
                                <strong>{o.principal}</strong>
                                {o.secundario ? ` · ${o.secundario}` : ""}
                            </li>
                        ))
                    )}
                    {coincidencias.length > 50 && (
                        <li style={{ padding: "6px 10px", fontSize: 12, opacity: 0.65 }}>
                            {coincidencias.length - 50} más: sigue escribiendo para afinar…
                        </li>
                    )}
                </ul>
            )}
        </div>
    );
}
const CAPACIDAD_SUGERIDA = 26;
const num = (v: number | string | null | undefined) => Number(v ?? 0);

interface Props {
    /** Cámaras de la pestaña Cámaras (preenfríos y conservaciones) */
    camaras: CamaraMantenimiento[];
    /** Si se abrió desde la tarjeta de una cámara */
    camaraInicial?: CamaraMantenimiento | null;
    onGuardado: (r: RespuestaMantenimiento) => void;
    onCerrar: () => void;
}

export default function ModalContratarCaja({ camaras, camaraInicial, onGuardado, onCerrar }: Props) {
    const [liga, setLiga] = useState<Liga>(camaraInicial || camaras.length ? "camara" : "zona");
    const [idCamara, setIdCamara] = useState(camaraInicial ? String(camaraInicial.id_camara) : "");
    const [idZona, setIdZona] = useState("");
    const [idLinea, setIdLinea] = useState("");
    const [idCaja, setIdCaja] = useState("");
    const [capacidad, setCapacidad] = useState(String(CAPACIDAD_SUGERIDA));
    // Alta de caja / tracto en el momento
    const [cajaNueva, setCajaNueva] = useState(false);
    const [nuevaCaja, setNuevaCaja] = useState({ placas: "", eco: "", largo: "53" });
    const [modoTracto, setModoTracto] = useState<ModoTracto>("sin");
    const [idTracto, setIdTracto] = useState("");
    const [nuevoTracto, setNuevoTracto] = useState({ placas: "", eco: "" });
    const [tractosCat, setTractosCat] = useState<Tractocamion[]>([]);

    const [zonas, setZonas] = useState<{ id_zona: number; nombre: string }[]>([]);
    const [lineas, setLineas] = useState<LineaFletera[]>([]);
    const [cajasCat, setCajasCat] = useState<CajaRefrigerada[]>([]);
    const [ocupadas, setOcupadas] = useState<Set<string>>(new Set());
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [enviando, setEnviando] = useState(false);

    useEffect(() => {
        let vivo = true;
        Promise.all([
            permisosService.getMios(),
            lineasService.getLineas(1),
            cajasService.getCajas(1),
            temporalesService.getCajas(),
            tractosService.getTractocamiones(1)
        ])
            .then(([mios, l, k, abiertas, tr]) => {
                if (!vivo) return;
                const z = (mios as unknown as { zonas_detalle?: { id_zona: number; nombre: string }[] }).zonas_detalle ?? [];
                setZonas(z);
                if (z.length === 1) setIdZona(String(z[0].id_zona));
                setLineas([...l].sort((a, b) => a.razon_social.localeCompare(b.razon_social, "es")));
                setCajasCat(k);
                setOcupadas(
                    new Set(
                        abiertas
                        .map((c) => c.placas_caja)
                        .filter((placa): placa is string => placa !== null)
                    )
                );
                setTractosCat(tr);
            })
            .catch((e) => vivo && setError(mensajeError(e)))
            .finally(() => vivo && setCargando(false));
        return () => {
            vivo = false;
        };
    }, []);

    const camara = camaras.find((c) => String(c.id_camara) === idCamara) ?? null;
    const cajasDeLinea = useMemo(
        () => cajasCat.filter((c) => (c.id_linea_fletera === null || String(c.id_linea_fletera) === idLinea) && !ocupadas.has(c.placas)),
        [cajasCat, idLinea, ocupadas]
    );
    const opcionesLinea = useMemo<Opcion[]>(
        () => lineas.map((l) => ({ valor: String(l.id_linea_fletera), principal: l.razon_social, secundario: l.rfc ?? undefined })),
        [lineas]
    );
    const opcionesCaja = useMemo<Opcion[]>(
        () =>
            cajasDeLinea.map((c) => ({
                valor: String(c.id_caja_refrigerada),
                principal: c.placas,
                secundario: `Eco ${c.numero_economico}${c.largo_pies ? ` · ${c.largo_pies}'` : ""}`
            })),
        [cajasDeLinea]
    );

    const opcionesTracto = useMemo<Opcion[]>(
        () =>
            tractosCat
                .filter((t) => t.id_linea_fletera === null || String(t.id_linea_fletera) === idLinea)
                .map((t) => ({ valor: String(t.id_tractocamion), principal: t.placas, secundario: `Eco ${t.numero_economico}` })),
        [tractosCat, idLinea]
    );

    const motivo = liga === "zona" ? "Zona sin preenfrío" : camara ? (camara.bloqueada ? "Cámara fuera de servicio" : "Cámara llena / más espacio") : "";

    const guardar = async () => {
        setError("");
        const cap = Number(capacidad);
        if (liga === "camara" && !idCamara) return setError("Elige la cámara que cubre la caja.");
        if (liga === "zona" && !idZona) return setError("Elige la zona.");
        if (!idLinea) return setError("Elige la línea fletera.");
        if (!cajaNueva && !idCaja) return setError("Elige la caja refrigerada o dala de alta.");
        if (cajaNueva) {
            const pl = placa(nuevaCaja.placas);
            if (!pl || pl.length > 10) return setError("Placas de la caja: obligatorias, máximo 10 sin guiones.");
            if (!nuevaCaja.eco.trim()) return setError("Escribe el número económico de la caja.");
            if (cajasCat.some((k) => placa(k.placas) === pl)) return setError("Esas placas ya están registradas: elige la caja de la lista.");
        }
        if (modoTracto === "elegir" && !idTracto) return setError("Elige el tractocamión o márcalo como nuevo.");
        if (modoTracto === "nuevo") {
            const pl = placa(nuevoTracto.placas);
            if (!pl || pl.length > 10) return setError("Placas del tracto: obligatorias, máximo 10 sin guiones.");
            if (!nuevoTracto.eco.trim()) return setError("Escribe el número económico del tracto.");
            if (tractosCat.some((t) => placa(t.placas) === pl)) return setError("Esas placas ya están registradas: elige el tracto de la lista.");
        }
        if (!Number.isInteger(cap) || cap < 1 || cap > 40) return setError("La capacidad es de 1 a 40 tarimas.");
        setEnviando(true);
        try {
            const { data } = await api.post<RespuestaMantenimiento>("/temporales/contratar", {
                id_camara_origen: liga === "camara" ? Number(idCamara) : null,
                id_zona: liga === "zona" ? Number(idZona) : null,
                id_linea_fletera: Number(idLinea),
                caja: cajaNueva
                    ? {
                          nuevo: {
                              placas: placa(nuevaCaja.placas),
                              numero_economico: nuevaCaja.eco.trim().toUpperCase(),
                              largo_pies: nuevaCaja.largo ? Number(nuevaCaja.largo) : null
                          }
                      }
                    : { id: Number(idCaja) },
                tracto:
                    modoTracto === "elegir"
                        ? { id: Number(idTracto) }
                        : modoTracto === "nuevo"
                          ? { nuevo: { placas: placa(nuevoTracto.placas), numero_economico: nuevoTracto.eco.trim().toUpperCase() } }
                          : null,
                capacidad: cap
            });
            onGuardado(data);
        } catch (e) {
            setError(mensajeError(e));
            setEnviando(false);
        }
    };

    return (
        <Modal
            titulo="Contratar caja refrigerada"
            subtitulo="Preenfrío temporal en caja de línea fletera"
            onCerrar={onCerrar}
            bloqueado={enviando}
            pie={
                <>
                    <button type="button" className="boton boton--claro" onClick={onCerrar} disabled={enviando}>
                        Cancelar
                    </button>
                    <button type="button" className="boton boton--primario" onClick={guardar} disabled={enviando || cargando}>
                        {enviando ? <span className="spinner spinner--chico" /> : "Contratar caja"}
                    </button>
                </>
            }
        >
            {error && <div className="alerta alerta--error">{error}</div>}

            {cargando ? (
                <div className="spinner" />
            ) : (
                <>
                    <div className="segmentado reubicar__modos" role="radiogroup" aria-label="La caja cubre">
                        <button
                            type="button"
                            role="radio"
                            aria-checked={liga === "camara"}
                            className={liga === "camara" ? "activo" : ""}
                            onClick={() => setLiga("camara")}
                            disabled={camaras.length === 0}
                        >
                            <Snowflake size={16} /> Cubre una cámara
                        </button>
                        <button type="button" role="radio" aria-checked={liga === "zona"} className={liga === "zona" ? "activo" : ""} onClick={() => setLiga("zona")}>
                            <MapPin size={16} /> Zona sin preenfrío
                        </button>
                    </div>

                    <div className="formulario">
                        {liga === "camara" ? (
                            <label className="campo campo--completo">
                                <span>Cámara que cubre</span>
                                <select value={idCamara} onChange={(e) => setIdCamara(e.target.value)} disabled={enviando}>
                                    <option value="">Selecciona…</option>
                                    {camaras.map((c) => (
                                        <option key={c.id_camara} value={c.id_camara}>
                                            {c.nombre_camara} · {c.bloqueada ? "fuera de servicio" : `${c.tarimas_dentro} tarima(s) dentro`}
                                        </option>
                                    ))}
                                </select>
                                <small className="campo__ayuda">Fuera de servicio, o llena aunque opere bien.</small>
                            </label>
                        ) : (
                            <label className="campo campo--completo">
                                <span>Zona</span>
                                <select value={idZona} onChange={(e) => setIdZona(e.target.value)} disabled={enviando}>
                                    <option value="">Selecciona…</option>
                                    {zonas.map((z) => (
                                        <option key={z.id_zona} value={z.id_zona}>
                                            {z.nombre}
                                        </option>
                                    ))}
                                </select>
                                <small className="campo__ayuda">Para zonas sin cámara de preenfrío (por ejemplo, Tabasco).</small>
                            </label>
                        )}

                        <div className="campo campo--completo">
                            <span>Línea fletera</span>
                            <Buscador
                                etiqueta="Línea fletera"
                                placeholder="Escribe nombre o RFC…"
                                opciones={opcionesLinea}
                                valor={idLinea}
                                onCambiar={(v) => {
                                    setIdLinea(v);
                                    setIdCaja("");
                                    setIdTracto("");
                                }}
                                deshabilitado={enviando}
                            />
                        </div>

                        <div className="campo campo--completo">
                            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                                Caja refrigerada
                                <button
                                    type="button"
                                    className="enlace enlace--verde"
                                    onClick={() => setCajaNueva((v) => !v)}
                                    disabled={enviando || !idLinea}
                                >
                                    {cajaNueva ? "Elegir de la lista" : "+ Nueva caja"}
                                </button>
                            </span>
                            {cajaNueva ? (
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
                                    <input
                                        type="text"
                                        className="mono"
                                        maxLength={14}
                                        placeholder="Placas"
                                        aria-label="Placas de la caja"
                                        value={nuevaCaja.placas}
                                        onChange={(e) => setNuevaCaja((c) => ({ ...c, placas: e.target.value.toUpperCase() }))}
                                        disabled={enviando}
                                    />
                                    <input
                                        type="text"
                                        className="mono"
                                        maxLength={10}
                                        placeholder="No. económico"
                                        aria-label="Número económico de la caja"
                                        value={nuevaCaja.eco}
                                        onChange={(e) => setNuevaCaja((c) => ({ ...c, eco: e.target.value.toUpperCase() }))}
                                        disabled={enviando}
                                    />
                                    <input
                                        type="number"
                                        min={1}
                                        placeholder="Largo (pies)"
                                        aria-label="Largo de la caja en pies"
                                        value={nuevaCaja.largo}
                                        onChange={(e) => setNuevaCaja((c) => ({ ...c, largo: e.target.value }))}
                                        disabled={enviando}
                                    />
                                </div>
                            ) : (
                                <>
                                    <Buscador
                                        etiqueta="Caja refrigerada"
                                        placeholder={idLinea ? "Escribe placas o eco…" : "Elige primero la línea"}
                                        opciones={opcionesCaja}
                                        valor={idCaja}
                                        onCambiar={setIdCaja}
                                        deshabilitado={enviando || !idLinea}
                                    />
                                    {idLinea && cajasDeLinea.length === 0 && (
                                        <small className="campo__ayuda">Sin cajas libres de esta línea: usa “+ Nueva caja”.</small>
                                    )}
                                </>
                            )}
                        </div>

                        <div className="campo campo--completo">
                            <span>Tractocamión</span>
                            <div className="segmentado" role="radiogroup" aria-label="Tractocamión" style={{ marginBottom: 6 }}>
                                {(
                                    [
                                        ["sin", "Sin tracto"],
                                        ["elegir", "Elegir"],
                                        ["nuevo", "Nuevo"]
                                    ] as [ModoTracto, string][]
                                ).map(([v, t]) => (
                                    <button
                                        key={v}
                                        type="button"
                                        role="radio"
                                        aria-checked={modoTracto === v}
                                        className={modoTracto === v ? "activo" : ""}
                                        onClick={() => setModoTracto(v)}
                                        disabled={enviando || (v !== "sin" && !idLinea)}
                                    >
                                        {t}
                                    </button>
                                ))}
                            </div>
                            {modoTracto === "elegir" && (
                                <Buscador
                                    etiqueta="Tractocamión"
                                    placeholder="Escribe placas o eco…"
                                    opciones={opcionesTracto}
                                    valor={idTracto}
                                    onCambiar={setIdTracto}
                                    deshabilitado={enviando}
                                />
                            )}
                            {modoTracto === "nuevo" && (
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
                                    <input
                                        type="text"
                                        className="mono"
                                        maxLength={14}
                                        placeholder="Placas"
                                        aria-label="Placas del tracto"
                                        value={nuevoTracto.placas}
                                        onChange={(e) => setNuevoTracto((t) => ({ ...t, placas: e.target.value.toUpperCase() }))}
                                        disabled={enviando}
                                    />
                                    <input
                                        type="text"
                                        className="mono"
                                        maxLength={10}
                                        placeholder="No. económico"
                                        aria-label="Número económico del tracto"
                                        value={nuevoTracto.eco}
                                        onChange={(e) => setNuevoTracto((t) => ({ ...t, eco: e.target.value.toUpperCase() }))}
                                        disabled={enviando}
                                    />
                                </div>
                            )}
                            {modoTracto === "sin" && <small className="campo__ayuda">Solo si la renta incluye el tracto.</small>}
                        </div>

                        <label className="campo">
                            <span>Capacidad (tarimas)</span>
                            <input type="number" min={1} max={40} value={capacidad} onChange={(e) => setCapacidad(e.target.value)} disabled={enviando} />
                        </label>
                    </div>

                    {motivo && (
                        <p className="formulario__nota">
                            {liga === "camara" && camara ? (
                                <>
                                    {Number(camara.tipo_camara) === 1 ? <Snowflake size={14} className="icono-en-linea" /> : <Warehouse size={14} className="icono-en-linea" />}{" "}
                                    {motivo}: la caja cubre <strong>{camara.nombre_camara}</strong> ({num(camara.tarimas_dentro)} tarima(s) dentro).
                                </>
                            ) : (
                                <>
                                    <MapPin size={14} className="icono-en-linea" /> {motivo}: la caja funciona como preenfrío de la zona.
                                </>
                            )}{" "}
                            El costo de la renta lo captura Transporte.
                        </p>
                    )}
                </>
            )}
        </Modal>
    );
}
