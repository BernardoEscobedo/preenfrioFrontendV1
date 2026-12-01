import { useEffect, useMemo, useRef, useState } from "react";
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Boxes,
    Camera,
    Check,
    CheckCircle2,
    Container,
    Layers,
    ShieldAlert,
    ShieldCheck,
    Store,
    Tractor,
    Truck,
    UserRound,
    Video,
    X
} from "lucide-react";
import Modal from "../ui/Modal";
import SelectorPieza from "./SelectorPieza";
import { mensajeError } from "../../api/axios";
import * as despachoService from "../../services/despachoCompleto.service";
import * as lineasService from "../../services/lineasFleteras.service";
import * as operadoresService from "../../services/operadores.service";
import * as tractosService from "../../services/tractocamiones.service";
import { normalizarPlaca } from "../../services/tractocamiones.service";
import * as cajasService from "../../services/cajasRefrigeradas.service";
import { fechaCorta, hoyISO, normalizar } from "../../utils/formato";
import { comprimirFoto, subirASharePoint } from "../../utils/subirFoto";
import CamaraFoto from "../ui/CamaraFoto";
import type { LineaFletera } from "../../types/lineaFletera";
import type { Operador } from "../../types/operador";
import type { Tractocamion } from "../../types/tractocamion";
import type { CajaRefrigerada } from "../../types/cajaRefrigerada";
import type {
    BloqueDespacho,
    ClienteDisponible,
    DespachoCompletoPayload,
    DirectoDisponible,
    EvidenciaSubida,
    GranelDisponible,
    NuevaCaja,
    Pieza,
    RespuestaDespachoCompleto,
    TarimaDespacho
} from "../../types/despachoNuevo";
import "../../styles/despachoTarimas.css";

// ============================================================================
// ASISTENTE DE DESPACHO · operativo+
// ============================================================================
//   1 Destino     cliente/CEDIS al que va el camión. Los que SOLO tienen fruta
//                 directa de finca (aún no recibida) salen al final en AMARILLO.
//   2 Fruta       · Tarimas en cámara: tarimas de los bloques (enteras).
//                   Sin "otros clientes" solo salen las tarimas con fruta
//                   del destino, aunque el bloque sea mixto.
//                 · A granel / sin bloque: fruta RECIBIDA en preenfrío o
//                   conservación que no está armada en bloques (CEDA,
//                   granel). Sale por cajas.
//                 · Directo de finca: producción sin preenfrío (por cajas)
//                 Un mismo camión puede llevar de las tres.
//   3 Línea       línea fletera registrada
//   4 Operador    de esa línea (o independiente) · alta ahí mismo
//   5 Unidad      tracto + sencillo (1 caja) o full (2 cajas) · altas
//   6 Inspección  inspección de cada caja con sus 4 FOTOS obligatorias
//                 (solo si se aprueba; una caja rechazada no se carga y no
//                 lleva evidencia) y datos de salida.
//                 La FECHA DE CITA se toma sola de Producción (fecha de
//                 entrega de la fruta que sube; si son varias, la más
//                 próxima). La CITA y la ORDEN DE VENTA las agrega
//                 Transporte después: aquí no se capturan.
//   Las fotos se toman con la CÁMARA EN VIVO del dispositivo (pide permiso
//   la primera vez) y se pueden ir tomando una tras otra; también se pueden
//   elegir de la galería.
//   7 Evidencias  fotos de la carga (mínimo 1, máximo 12) y 1 video
//                 opcional. Aquí se confirma.
//
// EVIDENCIAS: las fotos se quedan en el navegador hasta Confirmar. Ahí se
// suben (SharePoint o R2) y el despacho se guarda junto con ellas; si algo
// falla, el backend borra los archivos y no se guarda nada.
//
// A GRANEL Y DIRECTO
//   Se propone todo lo disponible y se puede despachar una parte; el resto
//   queda para otro camión. Pueden ir con 0 tarimas.
//
// Al confirmar se guarda TODO y el despacho queda CERRADO (el camión salió).
// ============================================================================

const num = (v: number | string | null | undefined) => Number(v ?? 0);
const digitos = (t: string) => t.replace(/\D/g, "");
const horaActual = () => {
    const h = new Date();
    return `${String(h.getHours()).padStart(2, "0")}:${String(h.getMinutes()).padStart(2, "0")}`;
};

const PASOS = ["Destino", "Fruta", "Línea", "Operador", "Unidad", "Inspección", "Evidencias"] as const;

const REGLAS = { FOTOS_POR_CAJA: 4, MIN_FOTOS_CARGA: 1, MAX_FOTOS_CARGA: 12, VIDEO_MB: 200 } as const;

// ----------------------------------------------------------------------------
// Fotos con vista previa (inocuidad por caja y carga)
// ----------------------------------------------------------------------------
function SelectorFotos({
    fotos,
    max,
    etiqueta,
    deshabilitado,
    onCambio
}: {
    fotos: File[];
    max: number;
    etiqueta: string;
    deshabilitado?: boolean;
    onCambio: (fotos: File[]) => void;
}) {
    const entrada = useRef<HTMLInputElement | null>(null);
    const [procesando, setProcesando] = useState(false);
    const [camara, setCamara] = useState(false);
    // Copia viva de las fotos: la cámara entrega varias seguidas
    const actuales = useRef(fotos);
    actuales.current = fotos;

    const agregarUna = async (f: File) => {
        setProcesando(true);
        try {
            const lista = [...actuales.current, await comprimirFoto(f)].slice(0, max);
            actuales.current = lista;
            onCambio(lista);
        } finally {
            setProcesando(false);
        }
    };
    const vistas = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
    useEffect(() => () => vistas.forEach((u) => URL.revokeObjectURL(u)), [vistas]);

    const agregar = async (lista: FileList | null) => {
        if (!lista?.length) return;
        setProcesando(true);
        try {
            const nuevas: File[] = [];
            for (const f of Array.from(lista)) {
                if (!f.type.startsWith("image/")) continue;
                if (fotos.length + nuevas.length >= max) break;
                nuevas.push(await comprimirFoto(f));
            }
            onCambio([...fotos, ...nuevas]);
        } finally {
            setProcesando(false);
        }
    };

    return (
        <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {vistas.map((u, i) => (
                    <div key={u} style={{ position: "relative", width: 72, height: 72 }}>
                        <img src={u} alt={`${etiqueta} ${i + 1}`} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8 }} />
                        {!deshabilitado && (
                            <button
                                type="button"
                                onClick={() => onCambio(fotos.filter((_, k) => k !== i))}
                                aria-label={`Quitar foto ${i + 1}`}
                                title="Quitar"
                                style={{
                                    position: "absolute",
                                    top: -6,
                                    right: -6,
                                    width: 22,
                                    height: 22,
                                    borderRadius: 999,
                                    border: "none",
                                    background: "#b91c1c",
                                    color: "#fff",
                                    display: "grid",
                                    placeItems: "center",
                                    cursor: "pointer"
                                }}
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                ))}
                {fotos.length < max && (
                    <>
                        <button
                            type="button"
                            className="boton boton--claro boton--auto"
                            onClick={() => setCamara(true)}
                            disabled={deshabilitado || procesando}
                        >
                            <Camera size={16} /> {procesando ? "Procesando…" : fotos.length ? "Tomar más" : "Tomar fotos"}
                        </button>
                        <button type="button" className="enlace" onClick={() => entrada.current?.click()} disabled={deshabilitado || procesando}>
                            Galería
                        </button>
                    </>
                )}
            </div>
            <small className="campo__ayuda">
                {etiqueta}: {fotos.length} de {max}
            </small>
            <input
                ref={entrada}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                    agregar(e.target.files);
                    e.target.value = "";
                }}
            />
            {camara && (
                <CamaraFoto titulo={etiqueta} llevadas={fotos.length} max={max} onFoto={agregarUna} onCerrar={() => setCamara(false)} />
            )}
        </div>
    );
}
type OrigenFruta = "camara" | "granel" | "directo";

// Amarillo para lo que aún no se recibe (directo de finca)
const AMARILLO = { background: "rgba(245, 158, 11, 0.10)", borderColor: "#f59e0b" } as const;

interface EstadoPieza<N> {
    nuevo: boolean;
    id: string;
    datos: N;
}

interface CapturaCaja {
    placas: string;
    numero_economico: string;
    largo_pies: string;
}

interface Inspeccion {
    resultado: 1 | 0 | null;
    observaciones: string;
}

interface CapturaCantidad {
    cajas: string;
    tarimas: string;
}

const cajaVacia = (): EstadoPieza<CapturaCaja> => ({
    nuevo: false,
    id: "",
    datos: { placas: "", numero_economico: "", largo_pies: "" }
});

const claveGranel = (g: { id_camara: number; id_produccion: number }) => `${g.id_camara}|${g.id_produccion}`;

/** Problema de una captura por cajas, o null si está bien */
const problemaCantidad = (maxCajas: number, maxTarimas: number | null, c: CapturaCantidad, textoMax: string): string | null => {
    const cj = c.cajas === "" ? NaN : Number(c.cajas);
    const tar = c.tarimas === "" ? 0 : Number(c.tarimas);
    if (!Number.isInteger(cj) || cj <= 0) return "Captura las cajas que salen.";
    if (cj > maxCajas) return `${textoMax} ${maxCajas} cajas.`;
    if (!Number.isInteger(tar) || tar < 0) return "Las tarimas van en enteros (0 si es granel).";
    if (tar > cj) return `${tar} tarimas con ${cj} cajas no es posible.`;
    if (maxTarimas !== null && tar > maxTarimas) return `Solo hay ${maxTarimas} tarima(s) de este lote en la cámara.`;
    return null;
};

const problemaDirecta = (p: DirectoDisponible, c: CapturaCantidad) =>
    problemaCantidad(num(p.cajas_pendientes), null, c, "Solo quedan por despachar");

const problemaGranel = (g: GranelDisponible, c: CapturaCantidad) =>
    problemaCantidad(num(g.cajas_disponibles), num(g.tarimas_disponibles), c, "Sin bloque solo hay");

interface Props {
    onGuardado: (r: RespuestaDespachoCompleto) => void;
    onCerrar: () => void;
}

export default function AsistenteDespacho({ onGuardado, onCerrar }: Props) {
    const [paso, setPaso] = useState(0);
    const [error, setError] = useState("");
    const [enviando, setEnviando] = useState(false);

    // ---- Catálogos ----
    const [clientes, setClientes] = useState<ClienteDisponible[]>([]);
    const [lineas, setLineas] = useState<LineaFletera[]>([]);
    const [operadores, setOperadores] = useState<Operador[]>([]);
    const [tractos, setTractos] = useState<Tractocamion[]>([]);
    const [cajasCat, setCajasCat] = useState<CajaRefrigerada[]>([]);
    const [cargando, setCargando] = useState(true);

    // ---- 1 Destino ----
    const [idCc, setIdCc] = useState<number | null>(null);
    const [buscarCliente, setBuscarCliente] = useState("");

    // ---- 2 Fruta ----
    const [origen, setOrigen] = useState<OrigenFruta>("camara");
    const [bloques, setBloques] = useState<BloqueDespacho[]>([]);
    const [granel, setGranel] = useState<GranelDisponible[]>([]);
    const [directo, setDirecto] = useState<DirectoDisponible[]>([]);
    const [todos, setTodos] = useState(false);
    const [cargandoFruta, setCargandoFruta] = useState(false);
    const [elegidas, setElegidas] = useState<Set<number>>(new Set());
    const [graneles, setGraneles] = useState<Record<string, CapturaCantidad>>({});
    const [directas, setDirectas] = useState<Record<number, CapturaCantidad>>({});
    const [confirmaReasignacion, setConfirmaReasignacion] = useState(false);
    const [buscarFruta, setBuscarFruta] = useState("");

    // ---- 3 a 5 Transporte ----
    const [idLinea, setIdLinea] = useState("");
    const [buscarLinea, setBuscarLinea] = useState("");
    const [operador, setOperador] = useState<EstadoPieza<{ nombre: string; celular: string }>>({
        nuevo: false,
        id: "",
        datos: { nombre: "", celular: "" }
    });
    const [tracto, setTracto] = useState<EstadoPieza<{ placas: string; numero_economico: string }>>({
        nuevo: false,
        id: "",
        datos: { placas: "", numero_economico: "" }
    });
    const [tipoUnidad, setTipoUnidad] = useState<1 | 2>(1);
    const [cajas, setCajas] = useState<EstadoPieza<CapturaCaja>[]>([cajaVacia(), cajaVacia()]);

    // ---- 6 Confirmar ----
    const [inspeccion, setInspeccion] = useState<Inspeccion[]>([
        { resultado: null, observaciones: "" },
        { resultado: null, observaciones: "" }
    ]);
    const [fecha, setFecha] = useState(hoyISO());
    const [hora, setHora] = useState(horaActual());
    const [temperatura, setTemperatura] = useState("");
    const [observaciones, setObservaciones] = useState("");

    // ---- Evidencias ----
    const [idLote] = useState(() => crypto.randomUUID());
    const [fotosCaja, setFotosCaja] = useState<File[][]>([[], []]);
    const [fotosCarga, setFotosCarga] = useState<File[]>([]);
    const [video, setVideo] = useState<File | null>(null);
    const [progreso, setProgreso] = useState("");
    const entradaVideo = useRef<HTMLInputElement | null>(null);

    // ---- Carga inicial ----
    useEffect(() => {
        let vivo = true;
        Promise.all([
            despachoService.getClientesDisponibles(),
            lineasService.getLineas(1),
            operadoresService.getOperadores(1),
            tractosService.getTractocamiones(1),
            cajasService.getCajas(1)
        ])
            .then(([cl, li, op, tr, cj]) => {
                if (!vivo) return;
                setClientes(cl);
                setLineas(li.sort((a, b) => a.razon_social.localeCompare(b.razon_social, "es")));
                setOperadores(op);
                setTractos(tr);
                setCajasCat(cj);
            })
            .catch((e) => vivo && setError(mensajeError(e)))
            .finally(() => vivo && setCargando(false));
        return () => {
            vivo = false;
        };
    }, []);

    // ---- Fruta del destino ----
    useEffect(() => {
        if (idCc === null) return;
        let vivo = true;
        setCargandoFruta(true);
        despachoService
            .getFruta(idCc, todos)
            .then((r) => {
                if (!vivo) return;
                setBloques(r.bloques);
                setGranel(r.granel);
                setDirecto(r.directo);
                // Se abre la pestaña que tenga fruta (tarimas → granel → directo)
                setOrigen((o) => {
                    const hay = { camara: r.bloques.length > 0, granel: r.granel.length > 0, directo: r.directo.length > 0 };
                    if (hay[o]) return o;
                    if (hay.camara) return "camara";
                    if (hay.granel) return "granel";
                    if (hay.directo) return "directo";
                    return o;
                });
            })
            .catch((e) => vivo && setError(mensajeError(e)))
            .finally(() => vivo && setCargandoFruta(false));
        return () => {
            vivo = false;
        };
    }, [idCc, todos]);

    // ---- Derivados ----
    const destino = clientes.find((c) => c.id_cc === idCc) ?? null;
    const lineaNum = idLinea ? Number(idLinea) : null;
    const compatible = (l: number | null) => l === null || l === lineaNum;

    const clientesVisibles = useMemo(() => {
        const t = normalizar(buscarCliente.trim());
        return t ? clientes.filter((c) => normalizar(`${c.cliente} ${c.cedis} ${c.acronimo_cc}`).includes(t)) : clientes;
    }, [clientes, buscarCliente]);

    const lineasVisibles = useMemo(() => {
        const t = normalizar(buscarLinea.trim());
        if (!t) return lineas;
        return lineas.filter((l) => normalizar(`${l.razon_social} ${l.rfc ?? ""} ${l.telefono_contacto ?? ""}`).includes(t));
    }, [lineas, buscarLinea]);

    const todasTarimas = useMemo(() => bloques.flatMap((b) => b.tarimas), [bloques]);
    const textoFruta = normalizar(buscarFruta.trim());

    const bloquesVisibles = useMemo(() => {
        if (!textoFruta) return bloques;
        return bloques
            .map((b) => ({
                ...b,
                tarimas: b.tarimas.filter((t) =>
                    normalizar(
                        `${b.codigo_bloque} T${t.posicion} ${t.nombre_camara} ` +
                            t.lotes
                                .map(
                                    (l) =>
                                        `${l.codigo_lote ?? ""} ${l.codigo_sku ?? ""} ${l.calidad_sku ?? ""} ${l.codigo_productor ?? ""} ${l.codigo_finca ?? ""} ${l.nombre_finca ?? ""} ${l.acronimo_cc ?? ""}`
                                )
                                .join(" ")
                    ).includes(textoFruta)
                )
            }))
            .filter((b) => b.tarimas.length > 0);
    }, [bloques, textoFruta]);

    const granelVisibles = useMemo(() => {
        if (!textoFruta) return granel;
        return granel.filter((g) =>
            normalizar(
                `${g.codigo_lote ?? ""} ${g.codigo_sku ?? ""} ${g.calidad_sku ?? ""} ${g.codigo_productor ?? ""} ${g.codigo_finca ?? ""} ${g.nombre_finca ?? ""} ${g.acronimo_cc ?? ""} ${g.nombre_camara}`
            ).includes(textoFruta)
        );
    }, [granel, textoFruta]);

    const directoVisibles = useMemo(() => {
        if (!textoFruta) return directo;
        return directo.filter((p) =>
            normalizar(
                `${p.codigo_lote ?? ""} ${p.codigo_sku ?? ""} ${p.calidad_sku ?? ""} ${p.codigo_productor ?? ""} ${p.codigo_finca ?? ""} ${p.nombre_finca ?? ""} ${p.acronimo_cc ?? ""}`
            ).includes(textoFruta)
        );
    }, [directo, textoFruta]);

    const seleccion = todasTarimas.filter((t) => elegidas.has(t.id_tarima));
    const granelElegidos = granel.filter((g) => graneles[claveGranel(g)]);
    const directasElegidas = directo.filter((p) => directas[p.id_produccion]);

    const tarCamara = seleccion.length;
    const cajCamara = seleccion.reduce((s, t) => s + num(t.cajas), 0);
    const tarGranel = granelElegidos.reduce((s, g) => s + num(graneles[claveGranel(g)].tarimas), 0);
    const cajGranel = granelElegidos.reduce((s, g) => s + num(graneles[claveGranel(g)].cajas), 0);
    const tarDirecto = directasElegidas.reduce((s, p) => s + num(directas[p.id_produccion].tarimas), 0);
    const cajDirecto = directasElegidas.reduce((s, p) => s + num(directas[p.id_produccion].cajas), 0);
    const totalTar = tarCamara + tarGranel + tarDirecto;
    const totalCaj = cajCamara + cajGranel + cajDirecto;
    const hayOtroCliente =
        seleccion.some((t) => t.de_otro_cliente) ||
        granelElegidos.some((g) => g.de_otro_cliente) ||
        directasElegidas.some((p) => p.de_otro_cliente);

    // Fecha de cita: la fecha de entrega de Producción de lo que sube.
    // Si la fruta trae varias, se toma la más próxima.
    const fechasCita = useMemo(() => {
        const f = new Set<string>();
        const poner = (v: string | null | undefined) => {
            if (v) f.add(String(v).slice(0, 10));
        };
        seleccion.forEach((t) => t.lotes.forEach((l) => poner(l.fecha_entrega)));
        granelElegidos.forEach((g) => poner(g.fecha_entrega));
        directasElegidas.forEach((p) => poner(p.fecha_entrega));
        return [...f].sort();
    }, [seleccion, granelElegidos, directasElegidas]);
    const fechaCita = fechasCita[0] ?? "";

    // Lo que viaja, por lote
    const porLote = useMemo(() => {
        const m = new Map<string, { lote: string; sku: string; cajas: number; origen: string }>();
        for (const t of seleccion) {
            for (const l of t.lotes) {
                const k = `t${l.id_produccion}`;
                const a = m.get(k) ?? { lote: l.codigo_lote ?? "—", sku: l.codigo_sku ?? "", cajas: 0, origen: "" };
                a.cajas += num(l.cantidad_cajas);
                m.set(k, a);
            }
        }
        for (const g of granelElegidos) {
            const k = `g${g.id_produccion}`;
            const a = m.get(k) ?? { lote: g.codigo_lote ?? "—", sku: g.codigo_sku ?? "", cajas: 0, origen: " (granel)" };
            a.cajas += num(graneles[claveGranel(g)].cajas);
            m.set(k, a);
        }
        for (const p of directasElegidas) {
            m.set(`d${p.id_produccion}`, {
                lote: p.codigo_lote ?? "—",
                sku: p.codigo_sku ?? "",
                cajas: num(directas[p.id_produccion].cajas),
                origen: " (directo)"
            });
        }
        return [...m.values()];
    }, [seleccion, granelElegidos, graneles, directasElegidas, directas]);

    const alternarTarima = (id: number) =>
        setElegidas((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });

    const alternarBloque = (b: BloqueDespacho) =>
        setElegidas((s) => {
            const n = new Set(s);
            const todasDentro = b.tarimas.every((t) => n.has(t.id_tarima));
            b.tarimas.forEach((t) => (todasDentro ? n.delete(t.id_tarima) : n.add(t.id_tarima)));
            return n;
        });

    // Al marcar, se propone todo lo disponible
    const alternarGranel = (g: GranelDisponible) =>
        setGraneles((s) => {
            const n = { ...s };
            const k = claveGranel(g);
            if (n[k]) delete n[k];
            else n[k] = { cajas: String(num(g.cajas_disponibles)), tarimas: String(num(g.tarimas_disponibles)) };
            return n;
        });

    const ponerGranel = (k: string, campo: keyof CapturaCantidad, v: string) =>
        setGraneles((s) => ({ ...s, [k]: { ...s[k], [campo]: v } }));

    const alternarDirecta = (p: DirectoDisponible) =>
        setDirectas((s) => {
            const n = { ...s };
            if (n[p.id_produccion]) delete n[p.id_produccion];
            else n[p.id_produccion] = { cajas: String(num(p.cajas_pendientes)), tarimas: String(num(p.tarimas_pendientes)) };
            return n;
        });

    const ponerDirecta = (id: number, campo: keyof CapturaCantidad, v: string) =>
        setDirectas((s) => ({ ...s, [id]: { ...s[id], [campo]: v } }));

    const opcionesOperador = operadores
        .filter((o) => compatible(o.id_linea_fletera))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
        .map((o) => ({ id: o.id_operador, texto: o.nombre, detalle: o.celular + (o.id_linea_fletera === null ? " · independiente" : "") }));

    const opcionesTracto = tractos
        .filter((t) => compatible(t.id_linea_fletera))
        .sort((a, b) => a.placas.localeCompare(b.placas, "es"))
        .map((t) => ({ id: t.id_tractocamion, texto: t.placas, detalle: `Eco ${t.numero_economico}` }));

    const opcionesCaja = (indice: number) =>
        cajasCat
            .filter((c) => compatible(c.id_linea_fletera))
            .filter((c) => indice === 0 || String(c.id_caja_refrigerada) !== cajas[0].id || cajas[0].nuevo)
            .sort((a, b) => a.placas.localeCompare(b.placas, "es"))
            .map((c) => ({
                id: c.id_caja_refrigerada,
                texto: c.placas,
                detalle: `Eco ${c.numero_economico}${c.largo_pies ? ` · ${c.largo_pies}'` : ""}`
            }));

    const cambiarLinea = (v: string) => {
        setIdLinea(v);
        const nueva = v ? Number(v) : null;
        const ok = (l: number | null) => l === null || l === nueva;
        const op = operadores.find((o) => String(o.id_operador) === operador.id);
        if (op && !ok(op.id_linea_fletera)) setOperador((s) => ({ ...s, id: "" }));
        const tr = tractos.find((t) => String(t.id_tractocamion) === tracto.id);
        if (tr && !ok(tr.id_linea_fletera)) setTracto((s) => ({ ...s, id: "" }));
        setCajas((cs) =>
            cs.map((c) => {
                const k = cajasCat.find((x) => String(x.id_caja_refrigerada) === c.id);
                return k && !ok(k.id_linea_fletera) ? { ...c, id: "" } : c;
            })
        );
    };

    // ---- Validación por paso ----
    const errorPaso = (p: number): string | null => {
        if (p === 0) return idCc === null ? "Elige el destino del despacho." : null;
        if (p === 1) {
            if (seleccion.length === 0 && granelElegidos.length === 0 && directasElegidas.length === 0)
                return "Elige las tarimas de cámara, la fruta a granel o la fruta directa que sube al camión.";
            for (const g of granelElegidos) {
                const problema = problemaGranel(g, graneles[claveGranel(g)]);
                if (problema) return `${g.codigo_lote ?? g.id_produccion} · ${g.codigo_sku} (${g.nombre_camara}): ${problema}`;
            }
            for (const d of directasElegidas) {
                const problema = problemaDirecta(d, directas[d.id_produccion]);
                if (problema) return `${d.codigo_lote ?? d.id_produccion} · ${d.codigo_sku}: ${problema}`;
            }
            if (hayOtroCliente && !confirmaReasignacion) return "Confirma la reasignación de la fruta de otro cliente.";
            return null;
        }
        if (p === 2) return idLinea ? null : "Elige la línea fletera.";
        if (p === 3) {
            if (!operador.nuevo) return operador.id ? null : "Elige el operador o dalo de alta.";
            const nombre = operador.datos.nombre.trim();
            const cel = digitos(operador.datos.celular);
            if (!nombre) return "Escribe el nombre del operador.";
            if (cel.length !== 10) return "El celular debe tener 10 dígitos.";
            const dup = operadores.find((o) => digitos(o.celular) === cel);
            if (dup) return `Ese celular ya es de ${dup.nombre}: elígelo de la lista.`;
            return null;
        }
        if (p === 4) {
            if (!tracto.nuevo && !tracto.id) return "Elige el tractocamión o dalo de alta.";
            if (tracto.nuevo) {
                const pl = normalizarPlaca(tracto.datos.placas);
                if (!pl || pl.length > 10) return "Placas del tracto: obligatorias, máximo 10 sin guiones.";
                if (!tracto.datos.numero_economico.trim()) return "Escribe el número económico del tracto.";
                if (tractos.some((t) => normalizarPlaca(t.placas) === pl)) return "Esas placas ya están registradas: elige el tracto de la lista.";
            }
            const usadas: string[] = [];
            for (let i = 0; i < tipoUnidad; i++) {
                const c = cajas[i];
                if (!c.nuevo && !c.id) return `Elige la caja ${i + 1} o dala de alta.`;
                if (c.nuevo) {
                    const pl = normalizarPlaca(c.datos.placas);
                    if (!pl || pl.length > 10) return `Placas de la caja ${i + 1}: obligatorias, máximo 10 sin guiones.`;
                    if (!c.datos.numero_economico.trim()) return `Escribe el número económico de la caja ${i + 1}.`;
                    if (cajasCat.some((k) => normalizarPlaca(k.placas) === pl))
                        return `Las placas de la caja ${i + 1} ya están registradas: elígela de la lista.`;
                    if (c.datos.largo_pies && (!Number.isInteger(Number(c.datos.largo_pies)) || Number(c.datos.largo_pies) <= 0))
                        return `El largo de la caja ${i + 1} debe ser un entero.`;
                    usadas.push(`n:${pl}`);
                } else usadas.push(`i:${c.id}`);
            }
            if (new Set(usadas).size !== usadas.length) return "Las dos cajas deben ser distintas.";
            return null;
        }
        if (p === 6) {
            if (fotosCarga.length < REGLAS.MIN_FOTOS_CARGA) return `Toma al menos ${REGLAS.MIN_FOTOS_CARGA} foto de la carga.`;
            if (fotosCarga.length > REGLAS.MAX_FOTOS_CARGA) return `Máximo ${REGLAS.MAX_FOTOS_CARGA} fotos de la carga.`;
            if (video && video.size > REGLAS.VIDEO_MB * 1024 * 1024) return `El video excede ${REGLAS.VIDEO_MB} MB.`;
            return null;
        }
        for (let i = 0; i < tipoUnidad; i++) {
            if (inspeccion[i].resultado === null) return `Registra la inspección de la caja ${i + 1}.`;
            if (inspeccion[i].resultado === 0) return `La caja ${i + 1} no pasó la inspección: no se carga. Cambia la unidad.`;
            if (fotosCaja[i].length !== REGLAS.FOTOS_POR_CAJA)
                return `La caja ${i + 1} lleva ${fotosCaja[i].length} foto(s) de inocuidad y deben ser ${REGLAS.FOTOS_POR_CAJA}.`;
        }
        if (!fecha) return "Indica la fecha de despacho.";
        if (fecha > hoyISO()) return "La fecha de despacho no puede ser futura.";
        if (!hora) return "Indica la hora de salida.";
        if (temperatura.trim() !== "") {
            const t = Number(temperatura);
            if (isNaN(t) || t < -5 || t > 45) return "La temperatura debe estar entre -5 y 45 °C.";
        }
        return null;
    };

    const siguiente = () => {
        const e = errorPaso(paso);
        if (e) return setError(e);
        setError("");
        setPaso((p) => Math.min(p + 1, PASOS.length - 1));
    };

    const anterior = () => {
        setError("");
        setPaso((p) => Math.max(p - 1, 0));
    };

    // ---- Confirmar ----
    const piezaCaja = (c: EstadoPieza<CapturaCaja>): Pieza<NuevaCaja> =>
        c.nuevo
            ? {
                  nuevo: {
                      placas: normalizarPlaca(c.datos.placas),
                      numero_economico: c.datos.numero_economico.trim().toUpperCase(),
                      largo_pies: c.datos.largo_pies ? Number(c.datos.largo_pies) : null
                  }
              }
            : { id: Number(c.id) };

    const confirmar = async () => {
        for (let p = 0; p < PASOS.length; p++) {
            const e = errorPaso(p);
            if (e) {
                setPaso(p);
                return setError(e);
            }
        }
        setError("");
        setEnviando(true);

        // ---- Subir evidencias (se guardan junto con el despacho) ----
        const archivos: { file: File; categoria: 1 | 2; num_caja: 1 | 2 | null; tipo: 1 | 2 }[] = [
            ...Array.from({ length: tipoUnidad }, (_, i) =>
                fotosCaja[i].map((file) => ({ file, categoria: 1 as const, num_caja: (i + 1) as 1 | 2, tipo: 1 as const }))
            ).flat(),
            ...fotosCarga.map((file) => ({ file, categoria: 2 as const, num_caja: null, tipo: 1 as const })),
            ...(video ? [{ file: video, categoria: 2 as const, num_caja: null, tipo: 2 as const }] : [])
        ];
        const evidencias: EvidenciaSubida[] = [];
        try {
            for (const [i, a] of archivos.entries()) {
                setProgreso(`Subiendo ${i + 1} de ${archivos.length}…`);
                const sesion = await despachoService.sesionEvidencia({
                    id_lote: idLote,
                    categoria: a.categoria,
                    num_caja: a.num_caja,
                    tipo_archivo: a.tipo,
                    mime_type: a.file.type,
                    tamano_bytes: a.file.size,
                    nombre_original: a.file.name || null
                });
                const itemId = await subirASharePoint(sesion.upload_url, a.file);
                evidencias.push({ token_carga: sesion.token_carga, item_id: itemId });
            }
        } catch (e) {
            setError(`No se pudieron subir las evidencias: ${e instanceof Error && !("response" in e) ? e.message : mensajeError(e)}`);
            setEnviando(false);
            setProgreso("");
            return;
        }
        setProgreso("Guardando despacho…");

        const payload: DespachoCompletoPayload = {
            id_cc: idCc as number,
            fecha_despacho: fecha,
            hora_salida: hora,
            // Cita y orden de venta las agrega Transporte después
            orden_venta: null,
            cita: null,
            fecha_cita: fechaCita || null,
            temperatura_salida: temperatura.trim() === "" ? null : Number(temperatura),
            observaciones: observaciones.trim() || null,
            confirmar_reasignacion: hayOtroCliente && confirmaReasignacion,
            id_tarimas: seleccion.map((t) => t.id_tarima),
            lineas_granel: granelElegidos.map((g) => ({
                id_camara: g.id_camara,
                id_produccion: g.id_produccion,
                cantidad_cajas: Number(graneles[claveGranel(g)].cajas),
                cantidad_tarimas: Number(graneles[claveGranel(g)].tarimas || 0)
            })),
            lineas_directas: directasElegidas.map((p) => ({
                id_produccion: p.id_produccion,
                cantidad_cajas: Number(directas[p.id_produccion].cajas),
                cantidad_tarimas: Number(directas[p.id_produccion].tarimas || 0)
            })),
            transporte: {
                id_linea_fletera: Number(idLinea),
                operador: operador.nuevo
                    ? { nuevo: { nombre: operador.datos.nombre.trim().toUpperCase(), celular: digitos(operador.datos.celular) } }
                    : { id: Number(operador.id) },
                tractocamion: tracto.nuevo
                    ? {
                          nuevo: {
                              placas: normalizarPlaca(tracto.datos.placas),
                              numero_economico: tracto.datos.numero_economico.trim().toUpperCase()
                          }
                      }
                    : { id: Number(tracto.id) },
                tipo_unidad: tipoUnidad,
                cajas: cajas.slice(0, tipoUnidad).map(piezaCaja)
            },
            inspeccion: inspeccion.slice(0, tipoUnidad).map((i) => ({
                inocuidad: 1 as const,
                observaciones: i.observaciones.trim() || null
            })),
            evidencias
        };
        try {
            onGuardado(await despachoService.confirmarDespacho(payload));
        } catch (e) {
            setError(mensajeError(e));
            setEnviando(false);
            setProgreso("");
        }
    };

    // ---- Textos del resumen ----
    const lineaSel = lineas.find((l) => String(l.id_linea_fletera) === idLinea);
    const textoOperador = operador.nuevo
        ? `${operador.datos.nombre.toUpperCase()} (nuevo)`
        : operadores.find((o) => String(o.id_operador) === operador.id)?.nombre ?? "—";
    const textoTracto = tracto.nuevo
        ? `${normalizarPlaca(tracto.datos.placas)} (nuevo)`
        : tractos.find((t) => String(t.id_tractocamion) === tracto.id)?.placas ?? "—";
    const textoCaja = (i: number) => {
        const c = cajas[i];
        return c.nuevo
            ? `${normalizarPlaca(c.datos.placas)} (nueva)`
            : cajasCat.find((k) => String(k.id_caja_refrigerada) === c.id)?.placas ?? "—";
    };

    const ponerCaja = (i: number, cambios: Partial<EstadoPieza<CapturaCaja>>) =>
        setCajas((cs) => cs.map((c, k) => (k === i ? { ...c, ...cambios } : c)));
    const ponerDatosCaja = (i: number, campo: keyof CapturaCaja, v: string) =>
        setCajas((cs) => cs.map((c, k) => (k === i ? { ...c, datos: { ...c.datos, [campo]: v } } : c)));
    const ponerInspeccion = (i: number, cambios: Partial<Inspeccion>) =>
        setInspeccion((is) => is.map((x, k) => (k === i ? { ...x, ...cambios } : x)));

    const ultimo = paso === PASOS.length - 1;

    const tarjetaTarima = (t: TarimaDespacho) => {
        const activa = elegidas.has(t.id_tarima);
        const tipo = t.mixta ? "Mixta" : num(t.cajas) < 40 ? "Incompleta" : "Completa";
        return (
            <button
                key={t.id_tarima}
                type="button"
                className={`dt__tarima ${activa ? "dt__tarima--activa" : ""} ${t.de_otro_cliente ? "dt__tarima--otro" : ""}`}
                onClick={() => alternarTarima(t.id_tarima)}
                aria-pressed={activa}
            >
                <span className="dt__tarima-cabeza">
                    {activa ? <CheckCircle2 size={16} /> : null}
                    <strong>Tarima {t.posicion}</strong>
                    <span className={`chip ${t.mixta ? "chip--ambar" : tipo === "Incompleta" ? "chip--azul" : "chip--gris"}`}>{tipo}</span>
                </span>
                <span className="dt__cajas">{num(t.cajas)} cj</span>
                {t.lotes.map((l) => (
                    <small key={l.id_produccion}>
                        {l.codigo_sku} · {num(l.cantidad_cajas)} cj · {l.codigo_finca} {l.nombre_finca}
                        {t.de_otro_cliente && l.id_cc !== idCc ? ` · ${l.acronimo_cc}` : ""}
                    </small>
                ))}
                <small>
                    {t.nombre_camara}
                    {t.ultima_temperatura !== null ? ` · ${num(t.ultima_temperatura)} °C` : ""}
                </small>
            </button>
        );
    };

    // Captura de cajas y tarimas (granel y directo)
    const capturaCantidades = (
        c: CapturaCantidad,
        maxCajas: number,
        problema: string | null,
        onCambio: (campo: keyof CapturaCantidad, v: string) => void
    ) => (
        <div className="stock__cantidades">
            <label className="campo">
                <span>Cajas que salen</span>
                <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={maxCajas}
                    step={1}
                    value={c.cajas}
                    onChange={(e) => onCambio("cajas", e.target.value)}
                />
            </label>
            <label className="campo">
                <span>
                    Tarimas <small>(0 si es granel)</small>
                </span>
                <input type="number" inputMode="numeric" min={0} step={1} value={c.tarimas} onChange={(e) => onCambio("tarimas", e.target.value)} />
            </label>
            {problema && <small className="campo__mensaje stock__problema">{problema}</small>}
        </div>
    );

    const tarjetaGranel = (g: GranelDisponible) => {
        const k = claveGranel(g);
        const c = graneles[k];
        const problema = c ? problemaGranel(g, c) : null;
        return (
            <div key={k} className={`stock ${c ? "stock--activo" : ""} ${g.de_otro_cliente ? "stock--otro" : ""} ${problema ? "stock--error" : ""}`}>
                <label className="stock__elegir">
                    <input type="checkbox" checked={Boolean(c)} onChange={() => alternarGranel(g)} />
                    <div>
                        <strong>
                            {g.codigo_productor} {g.codigo_finca} {g.nombre_finca}
                        </strong>
                        <small>
                            <span className="mono">{g.codigo_lote ?? "—"}</span> · {g.codigo_sku} {g.calidad_sku}
                        </small>
                        <small>
                            {g.nombre_camara} · empaque {fechaCorta(g.fecha_empaque)}
                            {g.fecha_entrega ? ` · cita ${fechaCorta(g.fecha_entrega)}` : ""}
                            {g.de_otro_cliente ? ` · planeada para ${g.acronimo_cc ?? g.cliente}` : ""}
                        </small>
                    </div>
                </label>
                <div className="stock__lado">
                    <span className="chip chip--azul">{num(g.tarimas_disponibles) > 0 ? "Sin bloque" : "A granel"}</span>
                    <span>
                        {num(g.cajas_disponibles)} cj
                        {num(g.tarimas_disponibles) > 0 ? ` · ${num(g.tarimas_disponibles)} tar` : ""}
                    </span>
                </div>
                {c && capturaCantidades(c, num(g.cajas_disponibles), problema, (campo, v) => ponerGranel(k, campo, v))}
            </div>
        );
    };

    const tarjetaDirecta = (p: DirectoDisponible) => {
        const c = directas[p.id_produccion];
        const problema = c ? problemaDirecta(p, c) : null;
        return (
            <div
                key={p.id_produccion}
                className={`stock ${c ? "stock--activo" : ""} ${p.de_otro_cliente ? "stock--otro" : ""} ${problema ? "stock--error" : ""}`}
            >
                <label className="stock__elegir">
                    <input type="checkbox" checked={Boolean(c)} onChange={() => alternarDirecta(p)} />
                    <div>
                        <strong>
                            {p.codigo_productor} {p.codigo_finca} {p.nombre_finca}
                        </strong>
                        <small>
                            <span className="mono">{p.codigo_lote ?? "—"}</span> · {p.codigo_sku} {p.calidad_sku}
                        </small>
                        <small>
                            Empaque {fechaCorta(p.fecha_empaque)}
                            {p.fecha_entrega ? ` · entrega ${fechaCorta(p.fecha_entrega)}` : ""}
                            {p.de_otro_cliente ? ` · planeada para ${p.acronimo_cc ?? p.cliente}` : ""}
                        </small>
                    </div>
                </label>
                <div className="stock__lado">
                    <span className="chip chip--ambar">Directo · sin recibir</span>
                    <span>
                        {num(p.cajas_pendientes)} cj pendientes
                        {num(p.cajas_despachadas) > 0 ? ` de ${num(p.cajas_planeadas)}` : ""}
                    </span>
                </div>
                {c && capturaCantidades(c, num(p.cajas_pendientes), problema, (campo, v) => ponerDirecta(p.id_produccion, campo, v))}
            </div>
        );
    };

    // ---- Vista ----
    return (
        <Modal
            titulo="Nuevo despacho"
            subtitulo={destino ? `${destino.cliente} · ${destino.cedis}` : "Se confirma cuando la unidad sale"}
            onCerrar={onCerrar}
            bloqueado={enviando}
            pie={
                <>
                    {paso > 0 ? (
                        <button type="button" className="boton boton--claro" onClick={anterior} disabled={enviando}>
                            <ArrowLeft size={16} /> Atrás
                        </button>
                    ) : (
                        <button type="button" className="boton boton--claro" onClick={onCerrar} disabled={enviando}>
                            Cancelar
                        </button>
                    )}
                    {ultimo ? (
                        <button type="button" className="boton boton--primario" onClick={confirmar} disabled={enviando}>
                            {enviando ? (
                                <>
                                    <span className="spinner spinner--chico" /> {progreso}
                                </>
                            ) : (
                                <>
                                    <Check size={16} /> Confirmar despacho
                                </>
                            )}
                        </button>
                    ) : (
                        <button type="button" className="boton boton--primario" onClick={siguiente} disabled={enviando || cargando}>
                            Siguiente <ArrowRight size={16} />
                        </button>
                    )}
                </>
            }
        >
            <ol className="asistente__pasos">
                {PASOS.map((p, i) => (
                    <li key={p} className={`asistente__paso ${i === paso ? "asistente__paso--actual" : ""} ${i < paso ? "asistente__paso--hecho" : ""}`}>
                        <span>{i < paso ? <Check size={12} /> : i + 1}</span>
                        {p}
                    </li>
                ))}
            </ol>

            {error && <div className="alerta alerta--error">{error}</div>}

            {cargando ? (
                <div className="crud__vacio">
                    <div className="spinner" />
                    <p>Cargando stock y catálogos…</p>
                </div>
            ) : (
                <>
                    {/* ======== 1 DESTINO ======== */}
                    {paso === 0 && (
                        <div className="asistente__cuerpo">
                            <input
                                className="asistente__buscar"
                                type="search"
                                value={buscarCliente}
                                onChange={(e) => setBuscarCliente(e.target.value)}
                                placeholder="Buscar cliente o CEDIS…"
                                autoFocus
                            />
                            {clientesVisibles.length === 0 ? (
                                <p className="pieza__vacio">No hay fruta pendiente de despachar.</p>
                            ) : (
                                <div className="asistente__tarjetas">
                                    {clientesVisibles.map((c) => {
                                        const activa = c.id_cc === idCc;
                                        return (
                                            <button
                                                key={c.id_cc}
                                                type="button"
                                                className={`asistente__tarjeta ${activa ? "asistente__tarjeta--activa" : ""}`}
                                                style={c.solo_directo && !activa ? AMARILLO : undefined}
                                                title={c.solo_directo ? "Fruta directa de finca: todavía no se recibe en preenfrío ni conservación" : undefined}
                                                onClick={() => {
                                                    if (c.id_cc !== idCc) {
                                                        setIdCc(c.id_cc);
                                                        setElegidas(new Set());
                                                        setGraneles({});
                                                        setDirectas({});
                                                        setBuscarFruta("");
                                                        setTodos(false);
                                                        setConfirmaReasignacion(false);
                                                        setOrigen("camara");
                                                    }
                                                }}
                                            >
                                                {c.solo_directo ? <Tractor size={18} color="#b45309" /> : <Store size={18} />}
                                                <div>
                                                    <strong>
                                                        {c.cliente} · {c.cedis}
                                                    </strong>
                                                    <small>
                                                        {num(c.procesos)} proceso(s) · {num(c.tarimas_disponibles)} tar ·{" "}
                                                        {num(c.cajas_disponibles).toLocaleString("es-MX")} cj
                                                        {c.fecha_entrega_proxima ? ` · cita ${fechaCorta(c.fecha_entrega_proxima)}` : ""}
                                                    </small>
                                                    {c.solo_directo ? (
                                                        <small className="dt__directo" style={{ color: "#b45309", fontWeight: 600 }}>
                                                            Sin recibir · solo directo de finca
                                                        </small>
                                                    ) : (
                                                        c.con_directo && (
                                                            <small className="dt__directo" style={{ color: "#b45309" }}>
                                                                Incluye fruta directa de finca (sin recibir)
                                                            </small>
                                                        )
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ======== 2 FRUTA ======== */}
                    {paso === 1 && (
                        <div className="asistente__cuerpo">
                            <div className="asistente__barra">
                                <div className="segmentado" role="tablist">
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={origen === "camara"}
                                        className={origen === "camara" ? "activo" : ""}
                                        onClick={() => setOrigen("camara")}
                                    >
                                        <Layers size={16} /> Tarimas en cámara {tarCamara > 0 && <span>{tarCamara}</span>}
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={origen === "granel"}
                                        className={origen === "granel" ? "activo" : ""}
                                        onClick={() => setOrigen("granel")}
                                    >
                                        <Boxes size={16} /> A granel / sin bloque{" "}
                                        {granelElegidos.length > 0 ? <span>{granelElegidos.length}</span> : granel.length > 0 ? <span>{granel.length}</span> : null}
                                    </button>
                                    {directo.length > 0 && (
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={origen === "directo"}
                                            className={origen === "directo" ? "activo" : ""}
                                            onClick={() => setOrigen("directo")}
                                        >
                                            <Tractor size={16} /> Directo de finca{" "}
                                            {directasElegidas.length > 0 ? <span>{directasElegidas.length}</span> : <span>{directo.length}</span>}
                                        </button>
                                    )}
                                </div>
                                <span className="chip chip--azul">
                                    {totalTar} tar · {totalCaj} cj
                                </span>
                            </div>

                            <label className="interruptor">
                                <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
                                Incluir fruta de otros clientes
                            </label>

                            <input
                                className="asistente__buscar"
                                type="search"
                                value={buscarFruta}
                                onChange={(e) => setBuscarFruta(e.target.value)}
                                placeholder="Buscar lote, SKU, descripción, finca, cámara o bloque…"
                            />

                            {cargandoFruta ? (
                                <div className="crud__vacio">
                                    <div className="spinner" />
                                </div>
                            ) : origen === "camara" ? (
                                <>
                                    <p className="pieza__vacio">Toca las tarimas que suben al camión. Cada tarima sube entera, con lo que lleva.</p>
                                    {granel.length > 0 && (
                                        <div className="alerta alerta--aviso">
                                            <AlertTriangle size={16} className="icono-en-linea" /> Hay {granel.reduce((s, g) => s + num(g.cajas_disponibles), 0)}{" "}
                                            cajas recibidas sin armar en bloques.{" "}
                                            <button type="button" className="enlace enlace--verde" onClick={() => setOrigen("granel")}>
                                                Despáchalas en “A granel / sin bloque”
                                            </button>
                                        </div>
                                    )}
                                    {bloques.length === 0 ? (
                                        <p className="pieza__vacio">No hay tarimas de bloque en cámara para este destino.</p>
                                    ) : bloquesVisibles.length === 0 ? (
                                        <p className="pieza__vacio">Ninguna tarima coincide con "{buscarFruta}".</p>
                                    ) : (
                                        <div className="dt__bloques">
                                            {bloquesVisibles.map((b) => {
                                                const todasDentro = b.tarimas.every((t) => elegidas.has(t.id_tarima));
                                                const ocultas = Number(b.tarimas[0]?.ocultas_bloque ?? 0);
                                                return (
                                                    <div key={b.id_bloque} className="dt__bloque">
                                                        <div className="dt__bloque-cabeza">
                                                            <Layers size={16} />
                                                            <strong className="mono">{b.codigo_bloque}</strong>
                                                            <small>
                                                                {b.tarimas.length} tarima(s) disponibles · {b.tarimas[0]?.nombre_camara}
                                                            </small>
                                                            <button type="button" className="enlace enlace--verde" onClick={() => alternarBloque(b)}>
                                                                {todasDentro ? "Quitar todas" : "Todas"}
                                                            </button>
                                                        </div>
                                                        <div className="dt__rejilla">{b.tarimas.map(tarjetaTarima)}</div>
                                                        {!todos && ocultas > 0 && (
                                                            <small className="pieza__vacio">
                                                                {ocultas} tarima(s) de otro cliente oculta(s) en este bloque. Activa “Incluir fruta de otros
                                                                clientes” para verlas.
                                                            </small>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </>
                            ) : origen === "granel" ? (
                                <>
                                    <p className="pieza__vacio">
                                        Fruta recibida en preenfrío o conservación que no está armada en bloques. Marca el lote y ajusta las cajas si
                                        solo sube una parte; el resto queda en la cámara.
                                    </p>
                                    {granel.length === 0 ? (
                                        <p className="pieza__vacio">No hay fruta a granel o sin bloque para este destino.</p>
                                    ) : granelVisibles.length === 0 ? (
                                        <p className="pieza__vacio">Ningún lote coincide con "{buscarFruta}".</p>
                                    ) : (
                                        <div className="asistente__stock">{granelVisibles.map(tarjetaGranel)}</div>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div className="alerta alerta--aviso" style={AMARILLO}>
                                        <AlertTriangle size={16} className="icono-en-linea" /> Fruta <strong>sin recibir</strong>: no tiene preenfrío
                                        asignado y sale directo de la finca. Marca el lote y ajusta las cajas si solo sube una parte.
                                    </div>
                                    {directoVisibles.length === 0 ? (
                                        <p className="pieza__vacio">Ningún lote coincide con "{buscarFruta}".</p>
                                    ) : (
                                        <div className="asistente__stock">{directoVisibles.map(tarjetaDirecta)}</div>
                                    )}
                                </>
                            )}

                            {porLote.length > 0 && (
                                <p className="formulario__nota">
                                    Suben {totalTar} tarima(s) y {totalCaj} cajas:{" "}
                                    {porLote.map((l) => `${l.lote} ${l.sku} ${l.cajas} cj${l.origen}`).join(" · ")}
                                </p>
                            )}

                            {hayOtroCliente && (
                                <div className="alerta alerta--aviso">
                                    <AlertTriangle size={16} className="icono-en-linea" /> Elegiste fruta planeada para otro cliente.
                                    <label className="interruptor asistente__confirma">
                                        <input type="checkbox" checked={confirmaReasignacion} onChange={(e) => setConfirmaReasignacion(e.target.checked)} />
                                        Confirmo la reasignación a {destino?.acronimo_cc}
                                    </label>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ======== 3 LÍNEA ======== */}
                    {paso === 2 && (
                        <div className="asistente__cuerpo">
                            <input
                                className="asistente__buscar"
                                type="search"
                                value={buscarLinea}
                                onChange={(e) => setBuscarLinea(e.target.value)}
                                placeholder="Buscar línea fletera, RFC o teléfono…"
                                autoFocus
                            />
                            {lineas.length === 0 ? (
                                <p className="pieza__vacio">No hay líneas fleteras activas. Regístrala en Catálogos › Líneas fleteras.</p>
                            ) : lineasVisibles.length === 0 ? (
                                <p className="pieza__vacio">Ninguna línea fletera coincide con "{buscarLinea}".</p>
                            ) : (
                                <div className="asistente__tarjetas">
                                    {lineasVisibles.map((l) => (
                                        <button
                                            key={l.id_linea_fletera}
                                            type="button"
                                            className={`asistente__tarjeta ${String(l.id_linea_fletera) === idLinea ? "asistente__tarjeta--activa" : ""}`}
                                            onClick={() => cambiarLinea(String(l.id_linea_fletera))}
                                        >
                                            <Truck size={18} />
                                            <div>
                                                <strong>{l.razon_social}</strong>
                                                <small>
                                                    {l.rfc} · {l.telefono_contacto}
                                                </small>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ======== 4 OPERADOR ======== */}
                    {paso === 3 && (
                        <div className="asistente__cuerpo">
                            <SelectorPieza
                                titulo={`Operador · ${lineaSel?.razon_social ?? ""}`}
                                nuevo={operador.nuevo}
                                idElegido={operador.id}
                                opciones={opcionesOperador}
                                vacio="Esta línea no tiene operadores registrados."
                                textoNuevo="Nuevo operador"
                                onElegir={(id) => setOperador((s) => ({ ...s, id }))}
                                onModoNuevo={(nuevo) => setOperador((s) => ({ ...s, nuevo }))}
                            >
                                <label className="campo campo--completo">
                                    <span>Nombre completo</span>
                                    <input
                                        type="text"
                                        maxLength={100}
                                        value={operador.datos.nombre}
                                        onChange={(e) => setOperador((s) => ({ ...s, datos: { ...s.datos, nombre: e.target.value } }))}
                                        placeholder="Ej. JUAN PÉREZ LÓPEZ"
                                        autoFocus
                                    />
                                </label>
                                <label className="campo">
                                    <span>Celular (10 dígitos)</span>
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={14}
                                        value={operador.datos.celular}
                                        onChange={(e) => setOperador((s) => ({ ...s, datos: { ...s.datos, celular: e.target.value } }))}
                                    />
                                </label>
                            </SelectorPieza>
                        </div>
                    )}

                    {/* ======== 5 UNIDAD ======== */}
                    {paso === 4 && (
                        <div className="asistente__cuerpo">
                            <SelectorPieza
                                titulo="Tractocamión"
                                nuevo={tracto.nuevo}
                                idElegido={tracto.id}
                                opciones={opcionesTracto}
                                vacio="Esta línea no tiene tractos registrados."
                                textoNuevo="Nuevo tracto"
                                onElegir={(id) => setTracto((s) => ({ ...s, id }))}
                                onModoNuevo={(nuevo) => setTracto((s) => ({ ...s, nuevo }))}
                            >
                                <label className="campo">
                                    <span>Placas</span>
                                    <input
                                        type="text"
                                        className="mono"
                                        maxLength={14}
                                        value={tracto.datos.placas}
                                        onChange={(e) => setTracto((s) => ({ ...s, datos: { ...s.datos, placas: e.target.value.toUpperCase() } }))}
                                        autoFocus
                                    />
                                </label>
                                <label className="campo">
                                    <span>Número económico</span>
                                    <input
                                        type="text"
                                        className="mono"
                                        maxLength={10}
                                        value={tracto.datos.numero_economico}
                                        onChange={(e) => setTracto((s) => ({ ...s, datos: { ...s.datos, numero_economico: e.target.value.toUpperCase() } }))}
                                    />
                                </label>
                            </SelectorPieza>

                            <div className="segmentado asistente__unidad" role="radiogroup" aria-label="Tipo de unidad">
                                {([1, 2] as const).map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        role="radio"
                                        aria-checked={tipoUnidad === t}
                                        className={tipoUnidad === t ? "activo" : ""}
                                        onClick={() => setTipoUnidad(t)}
                                    >
                                        <Container size={16} /> {t === 1 ? "Sencillo · 1 caja" : "Full · 2 cajas"}
                                    </button>
                                ))}
                            </div>

                            {Array.from({ length: tipoUnidad }, (_, i) => (
                                <SelectorPieza
                                    key={i}
                                    titulo={tipoUnidad === 2 ? `Caja refrigerada ${i + 1}` : "Caja refrigerada"}
                                    nuevo={cajas[i].nuevo}
                                    idElegido={cajas[i].id}
                                    opciones={opcionesCaja(i)}
                                    vacio="Esta línea no tiene cajas registradas."
                                    textoNuevo="Nueva caja"
                                    onElegir={(id) => ponerCaja(i, { id })}
                                    onModoNuevo={(nuevo) => ponerCaja(i, { nuevo })}
                                >
                                    <label className="campo">
                                        <span>Placas</span>
                                        <input
                                            type="text"
                                            className="mono"
                                            maxLength={14}
                                            value={cajas[i].datos.placas}
                                            onChange={(e) => ponerDatosCaja(i, "placas", e.target.value.toUpperCase())}
                                        />
                                    </label>
                                    <label className="campo">
                                        <span>Número económico</span>
                                        <input
                                            type="text"
                                            className="mono"
                                            maxLength={10}
                                            value={cajas[i].datos.numero_economico}
                                            onChange={(e) => ponerDatosCaja(i, "numero_economico", e.target.value.toUpperCase())}
                                        />
                                    </label>
                                    <label className="campo">
                                        <span>
                                            Largo (pies) <small>(opcional)</small>
                                        </span>
                                        <input
                                            type="number"
                                            min={1}
                                            value={cajas[i].datos.largo_pies}
                                            onChange={(e) => ponerDatosCaja(i, "largo_pies", e.target.value)}
                                            placeholder="53"
                                        />
                                    </label>
                                </SelectorPieza>
                            ))}
                        </div>
                    )}

                    {/* ======== 6 CONFIRMAR ======== */}
                    {paso === 5 && (
                        <div className="asistente__cuerpo">
                            <div className="asistente__resumen">
                                <div>
                                    <small>Destino</small>
                                    <strong>
                                        {destino?.cliente} · {destino?.cedis}
                                    </strong>
                                </div>
                                <div>
                                    <small>Carga</small>
                                    <strong>
                                        {totalTar} tarima(s) · {totalCaj} cj
                                    </strong>
                                </div>
                                <div>
                                    <small>Origen</small>
                                    <strong>
                                        {[
                                            tarCamara ? `${tarCamara} tar de bloque` : "",
                                            granelElegidos.length ? `${cajGranel} cj a granel` : "",
                                            directasElegidas.length ? `${cajDirecto} cj directo` : ""
                                        ]
                                            .filter(Boolean)
                                            .join(" + ")}
                                    </strong>
                                </div>
                                <div>
                                    <small>Línea</small>
                                    <strong>{lineaSel?.razon_social}</strong>
                                </div>
                                <div>
                                    <small>
                                        <UserRound size={11} className="icono-en-linea" /> Operador
                                    </small>
                                    <strong>{textoOperador}</strong>
                                </div>
                                <div>
                                    <small>Tracto · Unidad</small>
                                    <strong>
                                        <span className="mono">{textoTracto}</span> · {tipoUnidad === 2 ? "Full" : "Sencillo"}
                                    </strong>
                                </div>
                            </div>

                            <h3 className="asistente__subtitulo">Inspección de inocuidad</h3>
                            <p className="pieza__vacio">Limpieza, olores, plagas y que la caja no esté dañada. Aplica a toda la fruta que sube.</p>
                            {Array.from({ length: tipoUnidad }, (_, i) => {
                                const ins = inspeccion[i];
                                return (
                                    <div key={i} className={`inspeccion ${ins.resultado === 0 ? "inspeccion--rechazada" : ""}`}>
                                        <strong>
                                            Caja {tipoUnidad === 2 ? i + 1 : ""} <span className="mono">{textoCaja(i)}</span>
                                        </strong>
                                        <div className="segmentado">
                                            <button type="button" className={ins.resultado === 1 ? "activo" : ""} onClick={() => ponerInspeccion(i, { resultado: 1 })}>
                                                <ShieldCheck size={16} /> Aprobada
                                            </button>
                                            <button type="button" className={ins.resultado === 0 ? "activo" : ""} onClick={() => {
                                                ponerInspeccion(i, { resultado: 0 });
                                                setFotosCaja((fc) => fc.map((x, k) => (k === i ? [] : x)));
                                            }}>
                                                <ShieldAlert size={16} /> Rechazada
                                            </button>
                                        </div>
                                        <input
                                            type="text"
                                            maxLength={500}
                                            value={ins.observaciones}
                                            onChange={(e) => ponerInspeccion(i, { observaciones: e.target.value })}
                                            placeholder="Observaciones (opcional)"
                                        />
                                        {ins.resultado === 0 && (
                                            <small className="campo__mensaje">Una caja rechazada no se carga. Regresa al paso Unidad y cambia la caja.</small>
                                        )}
                                        {ins.resultado === 1 && (
                                            <SelectorFotos
                                                fotos={fotosCaja[i]}
                                                max={REGLAS.FOTOS_POR_CAJA}
                                                etiqueta={`Fotos de inocuidad (obligatorias, ${REGLAS.FOTOS_POR_CAJA})`}
                                                deshabilitado={enviando}
                                                onCambio={(f) => setFotosCaja((fc) => fc.map((x, k) => (k === i ? f : x)))}
                                            />
                                        )}
                                    </div>
                                );
                            })}

                            <h3 className="asistente__subtitulo">Datos de salida</h3>
                            <div className="formulario">
                                <label className="campo">
                                    <span>Fecha de despacho</span>
                                    <input type="date" value={fecha} max={hoyISO()} onChange={(e) => setFecha(e.target.value)} />
                                </label>
                                <label className="campo">
                                    <span>Hora de salida</span>
                                    <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
                                </label>
                                <div className="campo">
                                    <span>Fecha de cita</span>
                                    <input type="text" value={fechaCita ? fechaCorta(fechaCita) : "Sin fecha en Producción"} disabled />
                                    <small className="campo__ayuda">
                                        {fechasCita.length > 1
                                            ? `De Producción. La fruta trae ${fechasCita.length} fechas (${fechasCita.map((f) => fechaCorta(f)).join(", ")}): se toma la más próxima.`
                                            : "De Producción (fecha de entrega)."}
                                        {fechaCita && fecha && fechaCita < fecha ? " Ojo: ya pasó, la fruta va atrasada." : ""}
                                    </small>
                                </div>
                                <label className="campo">
                                    <span>Temperatura de salida (°C)</span>
                                    <input type="number" inputMode="decimal" step="0.1" value={temperatura} onChange={(e) => setTemperatura(e.target.value)} />
                                </label>
                                <label className="campo campo--completo">
                                    <span>Observaciones</span>
                                    <input type="text" maxLength={250} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
                                </label>
                            </div>
                            <p className="pieza__vacio">La cita y la orden de venta las agrega Transporte después.</p>
                        </div>
                    )}

                    {/* ======== 7 EVIDENCIAS ======== */}
                    {paso === 6 && (
                        <div className="asistente__cuerpo">
                            <h3 className="asistente__subtitulo">Evidencias de la carga</h3>
                            <p className="pieza__vacio">
                                Tarimas acomodadas, puertas, sello y termógrafo. Mínimo {REGLAS.MIN_FOTOS_CARGA}, máximo {REGLAS.MAX_FOTOS_CARGA} fotos y 1 video
                                opcional.
                            </p>
                            <SelectorFotos
                                fotos={fotosCarga}
                                max={REGLAS.MAX_FOTOS_CARGA}
                                etiqueta="Fotos de la carga"
                                deshabilitado={enviando}
                                onCambio={setFotosCarga}
                            />

                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 }}>
                                <button
                                    type="button"
                                    className="boton boton--claro boton--auto"
                                    onClick={() => entradaVideo.current?.click()}
                                    disabled={enviando}
                                >
                                    <Video size={16} /> {video ? "Cambiar video" : "Agregar video (opcional)"}
                                </button>
                                {video && (
                                    <>
                                        <small>
                                            {video.name} · {(video.size / 1048576).toFixed(1)} MB
                                        </small>
                                        <button type="button" className="enlace" onClick={() => setVideo(null)} disabled={enviando}>
                                            Quitar
                                        </button>
                                    </>
                                )}
                                <input
                                    ref={entradaVideo}
                                    type="file"
                                    accept="video/*"
                                    capture="environment"
                                    hidden
                                    onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        e.target.value = "";
                                        if (!f) return;
                                        if (!f.type.startsWith("video/")) return setError("El archivo debe ser un video.");
                                        if (f.size > REGLAS.VIDEO_MB * 1024 * 1024) return setError(`El video excede ${REGLAS.VIDEO_MB} MB.`);
                                        setError("");
                                        setVideo(f);
                                    }}
                                />
                            </div>

                            <div className="asistente__resumen" style={{ marginTop: 16 }}>
                                <div>
                                    <small>Inocuidad</small>
                                    <strong>
                                        {fotosCaja
                                            .slice(0, tipoUnidad)
                                            .map((f, i) => `Caja ${i + 1}: ${f.length}/${REGLAS.FOTOS_POR_CAJA}`)
                                            .join(" · ")}
                                    </strong>
                                </div>
                                <div>
                                    <small>Carga</small>
                                    <strong>
                                        {fotosCarga.length} foto(s){video ? " + 1 video" : ""}
                                    </strong>
                                </div>
                                <div>
                                    <small>Despacho</small>
                                    <strong>
                                        {destino?.acronimo_cc} · {totalTar} tar · {totalCaj} cj
                                    </strong>
                                </div>
                            </div>

                            <p className="asistente__aviso">
                                <CheckCircle2 size={16} className="icono-en-linea" />{" "}
                                <span>
                                    Al confirmar, las tarimas salen de sus bloques, la fruta de cámara (en tarimas y a granel) se descuenta, la directa se
                                    marca como despachada y el despacho queda <strong>cerrado</strong>.
                                </span>
                            </p>
                        </div>
                    )}
                </>
            )}
        </Modal>
    );
}
