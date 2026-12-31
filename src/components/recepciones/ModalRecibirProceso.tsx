import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { AlertTriangle, Camera, CheckCircle2, PackagePlus, Plus, Search, Trash2, X } from "lucide-react";
import Modal from "../ui/Modal";
import SelectorFotos from "../ui/SelectorFotos";
import { mensajeError } from "../../api/axios";
import * as temporalesService from "../../services/temporales.service";
import * as recepcionesService from "../../services/recepciones.service";
import { fechaCorta, hoyISO, normalizar } from "../../utils/formato";
import { subirASharePoint } from "../../utils/subirFoto";
import type { CatalogosNoPlaneada, EvidenciaRef, GrupoEvidencia, LineaEsperada, RespuestaLote, TipoCierre } from "../../types/recepcion";
import type { OpcionRecepcion } from "../../types/temporal";

// ============================================================================
// RECIBIR UN PROCESO · operativo+
// ============================================================================
// Un proceso = una línea de producción (lote + SKU + destino).
//
//   Completa   ya no llega más → se compara contra el plan
//   Parcial    llega más después (otro camión u otro día)
//   No llegó   hoy no llegó nada → alerta; el proceso sigue abierto
//
// RECIBIR EN
//   Por defecto, el preenfrío planeado. Si está FUERA DE SERVICIO, la base
//   no deja recibir ahí: se propone su caja temporal (si hay una abierta) u
//   otro preenfrío operando. La fruta queda en el inventario de esa cámara.
//
// SIN TOLERANCIA: en "Completa", una caja de más o de menos ya es alerta.
//
// RECIBIDO NO PLANEADO (supervisor+)
//   Otra calidad o más cajas que no venían en la planeación. Cada renglón
//   lleva SKU, destino (se elige en el momento), cajas, tarimas y lote: se
//   SUGIERE el que le toca a ese SKU (el turno cambia el último dígito) y se
//   puede corregir. Motivo obligatorio. Se guarda como línea nueva de
//   producción, recibida completa en la misma cámara.
//   Si solo llegó lo no planeado, deja lo planeado en "Parcial" y vacío.
//   La sección solo aparece si el backend deja leer sus catálogos.
// ============================================================================

// ============================================================================
// EVIDENCIA (v3)
//   4 fotos OBLIGATORIAS en Completa, Parcial y No llegó (preenfrío o caja
//   temporal). Si se agrega lo no planeado: 4 fotos MÁS. Cámara o galería.
//   Las fotos se suben al dar "Registrar" y viajan con la recepción; el
//   backend las verifica y las guarda en la misma transacción. Si algo
//   falla, al reintentar no se vuelven a subir las que ya subieron.
// ============================================================================

const FOTOS_EVIDENCIA = 4;

const num = (v: number | string | null | undefined) => Number(v ?? 0);

const horaActual = () => {
    const h = new Date();
    return `${String(h.getHours()).padStart(2, "0")}:${String(h.getMinutes()).padStart(2, "0")}`;
};

interface ExtraForm {
    clave: number;
    id_sku: string;
    id_cc: string;
    cajas: string;
    tarimas: string;
    lote: string;
    loteEditado: boolean;
}

let siguienteExtra = 1;

// ----------------------------------------------------------------------------
// Buscador para SKU y destino (son muchos). La lista se abre DENTRO del
// formulario (no flotante) para que el scroll del modal no la recorte.
// ----------------------------------------------------------------------------
interface Opcion {
    valor: string;
    principal: string;
    secundario: string;
}

const MAX_OPCIONES = 50;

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
    const texto0 = elegida ? `${elegida.principal} · ${elegida.secundario}` : "";
    const [texto, setTexto] = useState(texto0);
    const [abierto, setAbierto] = useState(false);
    const [activo, setActivo] = useState(0);
    const raiz = useRef<HTMLDivElement>(null);
    const lista = useRef<HTMLUListElement>(null);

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

    const coincidencias = useMemo(() => {
        const t = normalizar(texto.trim());
        if (!t || texto === texto0) return opciones;
        return opciones.filter((o) => normalizar(`${o.principal} ${o.secundario}`).includes(t));
    }, [opciones, texto, texto0]);
    const visibles = coincidencias.slice(0, MAX_OPCIONES);

    useEffect(() => {
        (lista.current?.children[activo] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
    }, [activo]);

    const elegir = (o: Opcion) => {
        onCambiar(o.valor);
        setTexto(`${o.principal} · ${o.secundario}`);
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
                    ref={lista}
                    role="listbox"
                    style={{
                        margin: "4px 0 0",
                        padding: 4,
                        listStyle: "none",
                        maxHeight: 220,
                        overflowY: "auto",
                        background: "var(--color-superficie, #fff)",
                        border: "1px solid var(--color-borde, #d0d7d4)",
                        borderRadius: 8,
                        boxShadow: "0 6px 18px rgba(0,0,0,.10)"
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
                                <strong className="mono">{o.principal}</strong> · {o.secundario}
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

const OPCIONES: { valor: TipoCierre; texto: string }[] = [
    { valor: "completa", texto: "Completa" },
    { valor: "parcial", texto: "Parcial" },
    { valor: "no_llego", texto: "No llegó" }
];

interface Props {
    linea: LineaEsperada;
    onGuardado: (respuesta: RespuestaLote) => void;
    onCerrar: () => void;
}

export default function ModalRecibirProceso({ linea, onGuardado, onCerrar }: Props) {
    const [fecha, setFecha] = useState(hoyISO());
    const [hora, setHora] = useState(horaActual());
    const [cajas, setCajas] = useState("");
    const [tarimas, setTarimas] = useState("");
    const [cierre, setCierre] = useState<TipoCierre>("completa");
    const [temperatura, setTemperatura] = useState("");
    const [observaciones, setObservaciones] = useState("");
    const [error, setError] = useState("");
    const [enviando, setEnviando] = useState(false);

    // ---- Dónde se recibe ----
    const [planeadaFuera, setPlaneadaFuera] = useState(false);
    const [opciones, setOpciones] = useState<OpcionRecepcion[]>([]);
    const [destino, setDestino] = useState(String(linea.id_camara));

    // ---- Recibido no planeado ----
    // null = sin permiso (operativo) o aún no carga: no se muestra la sección
    const [catNP, setCatNP] = useState<CatalogosNoPlaneada | null>(null);
    const [extras, setExtras] = useState<ExtraForm[]>([]);
    const [motivoNP, setMotivoNP] = useState("");
    // Lo planeado ya se guardó y falló lo no planeado: al reintentar no se duplica
    const [planeadoGuardado, setPlaneadoGuardado] = useState<RespuestaLote | null>(null);

    // ---- Evidencia ----
    const [idLote] = useState(() => crypto.randomUUID());
    const [fotosPlan, setFotosPlan] = useState<File[]>([]);
    const [fotosNP, setFotosNP] = useState<File[]>([]);
    const [progreso, setProgreso] = useState("");
    // Fotos ya subidas (si falla el registro, al reintentar no se suben otra vez)
    const subidas = useRef(new Map<File, EvidenciaRef>());

    useEffect(() => {
        let vivo = true;
        recepcionesService
            .getCatalogosNoPlaneada(linea.id_produccion)
            .then((c) => vivo && setCatNP(c))
            .catch(() => vivo && setCatNP(null));
        return () => {
            vivo = false;
        };
    }, [linea.id_produccion]);

    const agregarExtra = () => {
        setExtras((xs) => [
            ...xs,
            {
                clave: siguienteExtra++,
                id_sku: "",
                // Por defecto el mismo destino de la línea planeada, si sigue activo
                id_cc: catNP?.cedis.find((c) => c.acronimo === linea.acronimo_cc)?.id_cc.toString() ?? "",
                cajas: "",
                tarimas: "",
                lote: linea.codigo_lote ?? "",
                loteEditado: false
            }
        ]);
        setError("");
    };

    const cambiarExtra = (clave: number, cambios: Partial<ExtraForm>) =>
        setExtras((xs) =>
            xs.map((x) => {
                if (x.clave !== clave) return x;
                const nuevo = { ...x, ...cambios };
                // Al cambiar el SKU se sugiere su lote, salvo que lo hayan tecleado
                if (cambios.id_sku !== undefined && !x.loteEditado) {
                    const sku = catNP?.skus.find((s) => String(s.id_sku) === cambios.id_sku);
                    if (sku) nuevo.lote = sku.lote_sugerido;
                }
                return nuevo;
            })
        );

    const opcionesSku = useMemo<Opcion[]>(
        () => (catNP?.skus ?? []).map((s) => ({ valor: String(s.id_sku), principal: s.codigo_sku, secundario: s.calidad })),
        [catNP]
    );
    const opcionesCedis = useMemo<Opcion[]>(
        () =>
            (catNP?.cedis ?? []).map((c) => ({ valor: String(c.id_cc), principal: c.acronimo, secundario: `${c.cliente} ${c.cedis}` })),
        [catNP]
    );

    const loteSugerido = (x: ExtraForm) => catNP?.skus.find((s) => String(s.id_sku) === x.id_sku)?.lote_sugerido ?? null;

    useEffect(() => {
        let vivo = true;
        temporalesService
            .getDestinosRecepcion(linea.id_camara)
            .then((r) => {
                if (!vivo) return;
                const fuera = Boolean(r.planeada?.bloqueada);
                setPlaneadaFuera(fuera);
                setOpciones(r.opciones);
                if (fuera) {
                    const caja = r.opciones.find((o) => o.es_temporal && Number(o.id_camara_origen) === Number(linea.id_camara));
                    setDestino(caja ? String(caja.id_camara) : "");
                }
            })
            .catch(() => {
                // Si falla, se recibe en la planeada como siempre
            });
        return () => {
            vivo = false;
        };
    }, [linea.id_camara]);

    const planCajas = num(linea.cajas_esperadas);
    const planTarimas = num(linea.tarimas_esperadas);
    const yaCajas = num(linea.cajas_recibidas);
    const yaTarimas = num(linea.tarimas_recibidas);
    const yaRecibio = yaCajas + yaTarimas > 0;

    const nCajas = cajas === "" ? 0 : Number(cajas);
    const nTarimas = tarimas === "" ? 0 : Number(tarimas);
    const totalCajas = yaCajas + nCajas;
    const totalTarimas = yaTarimas + nTarimas;
    const difCajas = totalCajas - planCajas;
    const difTarimas = totalTarimas - planTarimas;
    const conDiferencia = cierre === "completa" && (difCajas !== 0 || difTarimas !== 0);
    const capturo = cajas !== "" || tarimas !== "";
    const llegaFruta = cierre !== "no_llego" && nCajas + nTarimas > 0;

    const elegirCierre = (c: TipoCierre) => {
        setCierre(c);
        setError("");
        if (c === "no_llego") {
            setCajas("");
            setTarimas("");
        }
    };

    const igualAlPlan = () => {
        setCajas(String(Math.max(planCajas - yaCajas, 0)));
        setTarimas(String(Math.max(planTarimas - yaTarimas, 0)));
        setCierre("completa");
        setError("");
    };

    // Solo llegó lo no planeado: la línea planeada no se toca (ni sus fotos)
    const soloNoPlaneado = extras.length > 0 && cierre === "parcial" && nCajas === 0 && nTarimas === 0;
    const llevaPlaneado = !planeadoGuardado && !soloNoPlaneado;

    const validar = (): string | null => {
        if (!fecha) return "Indica la fecha de recepción";
        if (fecha > hoyISO()) return "La fecha de recepción no puede ser futura";
        if (!Number.isInteger(nCajas) || nCajas < 0 || !Number.isInteger(nTarimas) || nTarimas < 0)
            return "Cajas y tarimas deben ser enteros mayores o iguales a 0";
        if (cierre === "parcial" && nCajas === 0 && nTarimas === 0 && extras.length === 0 && !planeadoGuardado)
            return "Captura lo que llegó en este viaje";
        if (cierre === "completa" && totalCajas + totalTarimas === 0)
            return 'No se ha recibido nada: si no llegó, márcalo como "No llegó"';
        if (nTarimas > 0 && nCajas > 0 && nTarimas > nCajas) return `${nTarimas} tarimas con ${nCajas} cajas no es posible`;
        if (nTarimas > 0 && nCajas > nTarimas * 60) return `${nCajas} cajas no caben en ${nTarimas} tarimas`;
        if (temperatura.trim() !== "") {
            const t = Number(temperatura);
            if (isNaN(t) || t < -5 || t > 45) return "La temperatura debe estar entre -5 y 45 °C";
        }
        if ((llegaFruta || extras.length > 0) && !destino)
            return `${linea.nombre_camara} está fuera de servicio: elige dónde recibir (caja temporal u otro preenfrío)`;
        for (const [i, x] of extras.entries()) {
            const n = i + 1;
            const c = x.cajas === "" ? 0 : Number(x.cajas);
            const t = x.tarimas === "" ? 0 : Number(x.tarimas);
            if (!x.id_sku) return `No planeado ${n}: elige el SKU`;
            if (!x.id_cc) return `No planeado ${n}: elige el destino`;
            if (!Number.isInteger(c) || c < 0 || !Number.isInteger(t) || t < 0)
                return `No planeado ${n}: cajas y tarimas deben ser enteros`;
            if (c + t === 0) return `No planeado ${n}: captura cajas o tarimas`;
            if (t > 0 && c > 0 && t > c) return `No planeado ${n}: ${t} tarimas con ${c} cajas no es posible`;
            if (t > 0 && c > t * 60) return `No planeado ${n}: ${c} cajas no caben en ${t} tarimas`;
            if (!/^[A-Z][0-9A-Z]{5}-\d{6}-\d$/.test(x.lote.trim().toUpperCase()))
                return `No planeado ${n}: el lote debe tener el formato A01002-471911-1`;
        }
        if (extras.length > 0 && motivoNP.trim().length < 5)
            return "Explica por qué llegó fruta no planeada (al menos 5 caracteres)";
        if (llevaPlaneado && fotosPlan.length !== FOTOS_EVIDENCIA)
            return `Toma las ${FOTOS_EVIDENCIA} fotos de evidencia de la recepción (llevas ${fotosPlan.length})`;
        if (extras.length > 0 && fotosNP.length !== FOTOS_EVIDENCIA)
            return `Lo no planeado lleva ${FOTOS_EVIDENCIA} fotos más (llevas ${fotosNP.length})`;
        return null;
    };

    const errorTexto = (e: unknown) => (e instanceof Error && !("response" in e) ? e.message : mensajeError(e));

    /** Sube las fotos (las que falten) y devuelve sus comprobantes */
    const subirFotos = async (fotos: File[], grupo: GrupoEvidencia): Promise<EvidenciaRef[]> => {
        const refs: EvidenciaRef[] = [];
        for (const [i, f] of fotos.entries()) {
            const ya = subidas.current.get(f);
            if (ya) {
                refs.push(ya);
                continue;
            }
            setProgreso(`Subiendo foto ${i + 1} de ${fotos.length}${grupo === 2 ? " (no planeado)" : ""}…`);
            const s = await recepcionesService.sesionEvidencia({
                id_lote: idLote,
                grupo,
                mime_type: f.type || "image/jpeg",
                tamano_bytes: f.size,
                nombre_original: f.name || null
            });
            const item_id = await subirASharePoint(s.upload_url, f);
            const ref = { token_carga: s.token_carga, item_id };
            subidas.current.set(f, ref);
            refs.push(ref);
        }
        return refs;
    };

    const guardar = async () => {
        const problema = validar();
        if (problema) {
            setError(problema);
            return;
        }
        setError("");
        setEnviando(true);
        const idDestino = destino && Number(destino) !== Number(linea.id_camara) ? Number(destino) : null;
        const temp = temperatura.trim() === "" ? null : Number(temperatura);
        // Solo llegó lo no planeado: la línea planeada no se toca
        const omitirPlaneado = !llevaPlaneado;

        let r: RespuestaLote | null = planeadoGuardado;
        try {
            if (!omitirPlaneado) {
                const evidencias = await subirFotos(fotosPlan, 1);
                setProgreso("Registrando recepción…");
                r = await temporalesService.recibirEn({
                evidencias,
                fecha_recepcion: fecha,
                hora_recepcion: hora,
                id_camara: idDestino,
                temperatura: temperatura.trim() === "" ? null : Number(temperatura),
                observaciones: observaciones.trim() || null,
                lineas: [
                    {
                        id_produccion: linea.id_produccion,
                        cajas: nCajas,
                        tarimas: nTarimas,
                        cierre,
                        observaciones: observaciones.trim() || null
                    }
                ]
                });
            }
        } catch (e) {
            setError(errorTexto(e));
            setEnviando(false);
            setProgreso("");
            return;
        }

        if (extras.length === 0) {
            if (r) onGuardado(r);
            return;
        }

        try {
            const evidenciasNP = await subirFotos(fotosNP, 2);
            setProgreso("Registrando lo no planeado…");
            const np = await recepcionesService.recibirNoPlaneado({
                evidencias: evidenciasNP,
                id_produccion_origen: linea.id_produccion,
                fecha_recepcion: fecha,
                hora_recepcion: hora,
                id_camara: idDestino,
                temperatura: temp,
                motivo: motivoNP.trim(),
                lineas: extras.map((x) => ({
                    id_sku: Number(x.id_sku),
                    id_cc: Number(x.id_cc),
                    cajas: x.cajas === "" ? 0 : Number(x.cajas),
                    tarimas: x.tarimas === "" ? 0 : Number(x.tarimas),
                    codigo_lote: x.lote.trim().toUpperCase()
                }))
            });
            onGuardado({
                mensaje: [r?.mensaje, np.mensaje].filter(Boolean).join(" · "),
                alertas: r?.alertas ?? 0,
                avisos: [...(r?.avisos ?? []), ...np.avisos],
                lineas: r?.lineas ?? []
            });
        } catch (e) {
            if (r) {
                setPlaneadoGuardado(r);
                setError(`Lo planeado SÍ se guardó. Lo no planeado no: ${errorTexto(e)}. Corrige y vuelve a registrar (no se duplica lo planeado).`);
            } else {
                setError(errorTexto(e));
            }
            setEnviando(false);
            setProgreso("");
        }
    };

    const opcionesValidas = opciones.filter((o) => !o.bloqueada);

    return (
        <Modal
            titulo={`Recibir ${linea.codigo_sku}`}
            subtitulo={`${linea.codigo_productor} ${linea.codigo_finca} ${linea.nombre_finca} · Lote ${linea.codigo_lote ?? "—"}`}
            onCerrar={onCerrar}
            bloqueado={enviando}
            pie={
                <>
                    <button type="button" className="boton boton--claro" onClick={onCerrar} disabled={enviando}>
                        Cancelar
                    </button>
                    <button type="button" className="boton boton--primario" onClick={guardar} disabled={enviando}>
                        {enviando ? (
                            <>
                                <span className="spinner spinner--chico" /> {progreso}
                            </>
                        ) : (
                            "Registrar recepción"
                        )}
                    </button>
                </>
            }
        >
            <div className="recibir__resumen">
                <div>
                    <small>Producto</small>
                    <strong>{linea.calidad_sku}</strong>
                </div>
                <div>
                    <small>Destino</small>
                    <strong>{linea.acronimo_cc}</strong>
                </div>
                <div>
                    <small>Empaque</small>
                    <strong>{fechaCorta(linea.fecha_empaque)}</strong>
                </div>
                <div>
                    <small>Plan</small>
                    <strong>
                        {planCajas} cj · {planTarimas} tar
                    </strong>
                </div>
                {yaRecibio && (
                    <div>
                        <small>Ya recibido</small>
                        <strong>
                            {yaCajas} cj · {yaTarimas} tar
                        </strong>
                    </div>
                )}
            </div>

            {planeadaFuera && (
                <div className="alerta alerta--aviso">
                    <AlertTriangle size={16} className="icono-en-linea" /> {linea.nombre_camara} está fuera de servicio: la fruta se recibe en
                    su caja temporal u otro preenfrío.
                </div>
            )}

            {error && <div className="alerta alerta--error">{error}</div>}

            <div className="segmentado recibir__cierre" role="radiogroup" aria-label="Cómo queda el proceso">
                {OPCIONES.map((o) => (
                    <button
                        key={o.valor}
                        type="button"
                        role="radio"
                        aria-checked={cierre === o.valor}
                        className={cierre === o.valor ? "activo" : ""}
                        onClick={() => elegirCierre(o.valor)}
                        disabled={enviando}
                    >
                        {o.texto}
                    </button>
                ))}
            </div>

            <div className="formulario">
                {cierre !== "no_llego" && (
                    <>
                        <label className="campo">
                            <span>Cajas recibidas</span>
                            <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                step={1}
                                value={cajas}
                                onChange={(e) => setCajas(e.target.value)}
                                autoFocus
                                disabled={enviando}
                            />
                        </label>
                        <label className="campo">
                            <span>Tarimas recibidas</span>
                            <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                step={1}
                                value={tarimas}
                                onChange={(e) => setTarimas(e.target.value)}
                                disabled={enviando}
                            />
                            <button type="button" className="enlace enlace--verde" onClick={igualAlPlan} disabled={enviando}>
                                Llenar con lo pendiente del plan
                            </button>
                        </label>

                        {(planeadaFuera || opcionesValidas.length > 1) && (
                            <label className="campo campo--completo">
                                <span>Recibir en</span>
                                <select value={destino} onChange={(e) => setDestino(e.target.value)} disabled={enviando}>
                                    <option value="">{planeadaFuera ? "Elige dónde recibir…" : "Selecciona…"}</option>
                                    {opcionesValidas.map((o) => (
                                        <option key={o.id_camara} value={o.id_camara}>
                                            {o.nombre_camara}
                                            {o.es_temporal ? " · caja temporal" : Number(o.id_camara) === Number(linea.id_camara) ? " · planeada" : ""} ·{" "}
                                            {Math.max(num(o.espacio), 0)} libres
                                        </option>
                                    ))}
                                </select>
                                {planeadaFuera && opcionesValidas.every((o) => !o.es_temporal) && (
                                    <small className="campo__ayuda">No hay caja temporal abierta para esta cámara: ábrela en Mantenimientos o recibe en otro preenfrío.</small>
                                )}
                            </label>
                        )}
                    </>
                )}

                <label className="campo">
                    <span>Fecha de recepción</span>
                    <input type="date" value={fecha} max={hoyISO()} onChange={(e) => setFecha(e.target.value)} disabled={enviando} />
                </label>
                <label className="campo">
                    <span>Hora</span>
                    <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} disabled={enviando} />
                </label>

                {cierre !== "no_llego" && (
                    <label className="campo">
                        <span>
                            Temperatura (°C) <small>(opcional)</small>
                        </span>
                        <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            value={temperatura}
                            onChange={(e) => setTemperatura(e.target.value)}
                            disabled={enviando}
                        />
                    </label>
                )}

                <label className="campo campo--completo">
                    <span>
                        Observaciones <small>(opcional)</small>
                    </span>
                    <input
                        type="text"
                        maxLength={250}
                        value={observaciones}
                        onChange={(e) => setObservaciones(e.target.value)}
                        placeholder={cierre === "no_llego" ? "Motivo, si se sabe" : "Placas, chofer, estado de la fruta…"}
                        disabled={enviando}
                    />
                </label>
            </div>

            {cierre === "completa" && (capturo || yaRecibio) && (
                <p className={`recibir__previa ${conDiferencia ? "recibir__previa--alerta" : ""}`}>
                    {conDiferencia ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />} Total {totalCajas} cj · {totalTarimas} tar
                    {conDiferencia
                        ? ` — diferencia ${difCajas > 0 ? "+" : ""}${difCajas} cj, ${difTarimas > 0 ? "+" : ""}${difTarimas} tar. Se enviará alerta al coordinador.`
                        : " — cuadra con el plan."}
                </p>
            )}
            {cierre === "parcial" && capturo && (
                <p className="recibir__previa">
                    <CheckCircle2 size={16} /> Llevará {totalCajas} cj · {totalTarimas} tar de {planCajas} cj · {planTarimas} tar. El proceso sigue abierto.
                </p>
            )}
            {cierre === "no_llego" && (
                <p className="recibir__previa recibir__previa--alerta">
                    <AlertTriangle size={16} /> Se avisará al coordinador. El proceso sigue abierto por si llega después.
                </p>
            )}

            {/* ---- Evidencia de recepción (obligatoria) ---- */}
            {llevaPlaneado && (
                <section style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--color-borde, #e3e8e6)" }}>
                    <strong>
                        <Camera size={16} className="icono-en-linea" /> Evidencia de recepción *
                    </strong>
                    <small className="campo__ayuda" style={{ display: "block", marginBottom: 6 }}>
                        {FOTOS_EVIDENCIA} fotos obligatorias{cierre === "no_llego" ? ", también cuando no llegó" : ""}. Cámara o galería.
                    </small>
                    <SelectorFotos
                        fotos={fotosPlan}
                        max={FOTOS_EVIDENCIA}
                        etiqueta="Fotos de la recepción"
                        deshabilitado={enviando}
                        onCambio={setFotosPlan}
                    />
                </section>
            )}

            {/* ---- Recibido no planeado (supervisor+) ---- */}
            {catNP && (
                <section
                    style={{
                        marginTop: 16,
                        paddingTop: 12,
                        borderTop: "1px solid var(--color-borde, #e3e8e6)"
                    }}
                >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <strong>
                            <PackagePlus size={16} className="icono-en-linea" /> Recibido no planeado
                        </strong>
                        <button
                            type="button"
                            className="enlace enlace--verde"
                            onClick={agregarExtra}
                            disabled={enviando || extras.length >= 20}
                        >
                            <Plus size={14} /> Agregar calidad o cajas
                        </button>
                    </div>
                    {extras.length === 0 ? (
                        <small className="campo__ayuda">
                            ¿Llegó otra calidad o más cajas que no venían en la planeación? Agrégalas aquí.
                        </small>
                    ) : (
                        <>
                            {cierre === "parcial" && nCajas + nTarimas === 0 && !planeadoGuardado && (
                                <p className="recibir__previa">
                                    <CheckCircle2 size={16} /> Solo se registrará lo no planeado: {linea.codigo_sku} queda sin cambios.
                                </p>
                            )}
                            {planeadoGuardado && (
                                <p className="recibir__previa">
                                    <CheckCircle2 size={16} /> Lo planeado ya quedó registrado. Falta lo no planeado.
                                </p>
                            )}
                            {extras.map((x, i) => {
                                const sugerido = loteSugerido(x);
                                const distinto = sugerido && x.lote.trim().toUpperCase() !== sugerido;
                                return (
                                    <div
                                        key={x.clave}
                                        style={{
                                            marginTop: 10,
                                            padding: 10,
                                            border: "1px solid var(--color-borde, #e3e8e6)",
                                            borderRadius: 8
                                        }}
                                    >
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                            <small>
                                                <strong>No planeado {i + 1}</strong>
                                            </small>
                                            <button
                                                type="button"
                                                className="boton-icono"
                                                onClick={() => setExtras((xs) => xs.filter((y) => y.clave !== x.clave))}
                                                disabled={enviando}
                                                title="Quitar"
                                                aria-label={`Quitar no planeado ${i + 1}`}
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                        <div className="formulario">
                                            <div className="campo campo--completo">
                                                <span>SKU / calidad</span>
                                                <Buscador
                                                    etiqueta="SKU"
                                                    placeholder="Escribe código o calidad…"
                                                    opciones={opcionesSku}
                                                    valor={x.id_sku}
                                                    onCambiar={(v) => cambiarExtra(x.clave, { id_sku: v })}
                                                    deshabilitado={enviando}
                                                />
                                            </div>
                                            <div className="campo campo--completo">
                                                <span>Destino</span>
                                                <Buscador
                                                    etiqueta="Destino"
                                                    placeholder="Escribe acrónimo, cliente o CEDIS…"
                                                    opciones={opcionesCedis}
                                                    valor={x.id_cc}
                                                    onCambiar={(v) => cambiarExtra(x.clave, { id_cc: v })}
                                                    deshabilitado={enviando}
                                                />
                                            </div>
                                            <label className="campo">
                                                <span>Cajas</span>
                                                <input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={0}
                                                    step={1}
                                                    value={x.cajas}
                                                    onChange={(e) => cambiarExtra(x.clave, { cajas: e.target.value })}
                                                    disabled={enviando}
                                                />
                                            </label>
                                            <label className="campo">
                                                <span>Tarimas</span>
                                                <input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={0}
                                                    step={1}
                                                    value={x.tarimas}
                                                    onChange={(e) => cambiarExtra(x.clave, { tarimas: e.target.value })}
                                                    disabled={enviando}
                                                />
                                            </label>
                                            <label className="campo campo--completo">
                                                <span>Lote</span>
                                                <input
                                                    type="text"
                                                    className="mono"
                                                    maxLength={15}
                                                    value={x.lote}
                                                    onChange={(e) =>
                                                        cambiarExtra(x.clave, { lote: e.target.value.toUpperCase(), loteEditado: true })
                                                    }
                                                    placeholder="A01002-471911-1"
                                                    disabled={enviando}
                                                />
                                                {sugerido && (
                                                    <small className="campo__ayuda">
                                                        Sugerido para este SKU: <span className="mono">{sugerido}</span>
                                                        {distinto && (
                                                            <>
                                                                {" · "}
                                                                <button
                                                                    type="button"
                                                                    className="enlace enlace--verde"
                                                                    onClick={() => cambiarExtra(x.clave, { lote: sugerido, loteEditado: false })}
                                                                    disabled={enviando}
                                                                >
                                                                    Usar sugerido
                                                                </button>
                                                            </>
                                                        )}
                                                    </small>
                                                )}
                                            </label>
                                        </div>
                                    </div>
                                );
                            })}
                            <label className="campo campo--completo" style={{ marginTop: 10 }}>
                                <span>Motivo de lo no planeado *</span>
                                <input
                                    type="text"
                                    maxLength={180}
                                    value={motivoNP}
                                    onChange={(e) => setMotivoNP(e.target.value)}
                                    placeholder="Ej. Cambio de calidad en empaque"
                                    disabled={enviando}
                                />
                            </label>
                            <div style={{ marginTop: 10 }}>
                                <strong>
                                    <Camera size={16} className="icono-en-linea" /> Evidencia de lo no planeado *
                                </strong>
                                <small className="campo__ayuda" style={{ display: "block", marginBottom: 6 }}>
                                    {FOTOS_EVIDENCIA} fotos más, aparte de las de la recepción.
                                </small>
                                <SelectorFotos
                                    fotos={fotosNP}
                                    max={FOTOS_EVIDENCIA}
                                    etiqueta="Fotos de lo no planeado"
                                    deshabilitado={enviando}
                                    onCambio={setFotosNP}
                                />
                            </div>
                        </>
                    )}
                </section>
            )}
        </Modal>
    );
}
