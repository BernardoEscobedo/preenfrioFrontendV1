import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, ExternalLink, Image as ImageIcon, RefreshCw, ShieldCheck, Video, X } from "lucide-react";
import api, { mensajeError } from "../../api/axios";
import { fechaHora } from "../../utils/formato";

// ============================================================================
// EVIDENCIAS DEL DESPACHO (solo consulta)
// ============================================================================
//   GET /evidencias/despachos/:id                          lista
//   GET /evidencias/despachos/archivo/:id_evidencia/url    enlace temporal
//
// Agrupa por categoría:
//   1 INOCUIDAD   4 fotos por caja (Caja 1, Caja 2 si es full)
//   2 CARGA       fotos de la carga y el video
// Las evidencias anteriores a las categorías salen como carga.
//
// Los enlaces caducan (R2: 15 min): se piden al cargar y se vuelven a pedir
// al abrir una foto si ya tienen más de 10 minutos.
// ============================================================================

interface Evidencia {
    id_evidencia: number;
    tipo_archivo: number; // 1 foto · 2 video
    categoria?: number | null; // 1 inocuidad · 2 carga
    num_caja?: number | null;
    nombre_archivo: string;
    fecha_hora?: string | null;
    usuario?: string | null;
    nombre_empleado?: string | null;
    apellidos_empleado?: string | null;
}

interface Enlace {
    url: string;
    pedido: number;
}

const VIGENCIA_MS = 10 * 60 * 1000;

export default function EvidenciasDespacho({ idDespacho }: { idDespacho: number }) {
    const [evidencias, setEvidencias] = useState<Evidencia[]>([]);
    const [enlaces, setEnlaces] = useState<Record<number, Enlace>>({});
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [abierta, setAbierta] = useState<number | null>(null); // índice en "orden"

    const pedirUrl = useCallback(async (id: number) => {
        const { data } = await api.get<{ url: string }>(`/evidencias/despachos/archivo/${id}/url`);
        const enlace = { url: data.url, pedido: Date.now() };
        setEnlaces((e) => ({ ...e, [id]: enlace }));
        return enlace;
    }, []);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const { data } = await api.get<{ evidencias: Evidencia[] }>(`/evidencias/despachos/${idDespacho}`);
            const lista = Array.isArray(data?.evidencias) ? data.evidencias : [];
            setEvidencias(lista);
            // Miniaturas: solo fotos (el video se pide al abrirlo)
            await Promise.all(lista.filter((ev) => Number(ev.tipo_archivo) === 1).map((ev) => pedirUrl(ev.id_evidencia).catch(() => undefined)));
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setCargando(false);
        }
    }, [idDespacho, pedirUrl]);

    useEffect(() => {
        cargar();
    }, [cargar]);

    // ---- Grupos ----
    const grupos = useMemo(() => {
        const inocuidad = new Map<number, Evidencia[]>();
        const carga: Evidencia[] = [];
        for (const ev of evidencias) {
            if (Number(ev.categoria) === 1) {
                const caja = Number(ev.num_caja ?? 1);
                inocuidad.set(caja, [...(inocuidad.get(caja) ?? []), ev]);
            } else carga.push(ev);
        }
        return {
            inocuidad: [...inocuidad.entries()].sort((a, b) => a[0] - b[0]),
            carga
        };
    }, [evidencias]);

    // Orden de navegación en el visor: inocuidad por caja y luego carga
    const orden = useMemo(() => [...grupos.inocuidad.flatMap(([, l]) => l), ...grupos.carga], [grupos]);

    const abrir = async (ev: Evidencia) => {
        const i = orden.findIndex((x) => x.id_evidencia === ev.id_evidencia);
        setAbierta(i);
        const actual = enlaces[ev.id_evidencia];
        if (!actual || Date.now() - actual.pedido > VIGENCIA_MS) {
            await pedirUrl(ev.id_evidencia).catch((e) => setError(mensajeError(e)));
        }
    };

    const mover = (paso: number) => {
        if (abierta === null || orden.length === 0) return;
        const i = (abierta + paso + orden.length) % orden.length;
        abrir(orden[i]);
    };

    // Teclado en el visor
    useEffect(() => {
        if (abierta === null) return;
        const tecla = (e: KeyboardEvent) => {
            if (e.key === "Escape") setAbierta(null);
            if (e.key === "ArrowRight") mover(1);
            if (e.key === "ArrowLeft") mover(-1);
        };
        window.addEventListener("keydown", tecla);
        return () => window.removeEventListener("keydown", tecla);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [abierta, orden, enlaces]);

    const miniatura = (ev: Evidencia, etiqueta: string) => {
        const video = Number(ev.tipo_archivo) === 2;
        const url = enlaces[ev.id_evidencia]?.url;
        return (
            <button
                key={ev.id_evidencia}
                type="button"
                onClick={() => abrir(ev)}
                title={etiqueta}
                aria-label={`Ver ${etiqueta}`}
                style={{
                    width: 76,
                    height: 76,
                    padding: 0,
                    borderRadius: 8,
                    overflow: "hidden",
                    border: "1px solid var(--color-borde, #d0d7d4)",
                    background: "#f1f4f2",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer"
                }}
            >
                {video ? (
                    <Video size={26} style={{ opacity: 0.7 }} />
                ) : url ? (
                    <img src={url} alt={etiqueta} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                    <ImageIcon size={22} style={{ opacity: 0.5 }} />
                )}
            </button>
        );
    };

    const actual = abierta !== null ? orden[abierta] : null;
    const urlActual = actual ? enlaces[actual.id_evidencia]?.url : undefined;
    const quien = (ev: Evidencia) => [ev.nombre_empleado, ev.apellidos_empleado].filter(Boolean).join(" ") || ev.usuario || "";

    return (
        <section className="panel">
            <div className="panel__titulo">
                <h2>
                    <Camera size={20} /> Evidencias
                </h2>
                <button type="button" className="boton-icono" onClick={cargar} disabled={cargando} title="Actualizar" aria-label="Actualizar evidencias">
                    <RefreshCw size={16} className={cargando ? "girando" : ""} />
                </button>
            </div>

            {error && <div className="alerta alerta--error">{error}</div>}

            {cargando && evidencias.length === 0 ? (
                <div className="spinner" />
            ) : evidencias.length === 0 ? (
                <p className="importacion__nota">Sin evidencias registradas.</p>
            ) : (
                <div style={{ display: "grid", gap: 14 }}>
                    {grupos.inocuidad.length > 0 && (
                        <div>
                            <strong style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                                <ShieldCheck size={16} /> Inocuidad
                            </strong>
                            {grupos.inocuidad.map(([caja, lista]) => (
                                <div key={caja} style={{ marginBottom: 8 }}>
                                    <small style={{ display: "block", opacity: 0.75, marginBottom: 4 }}>
                                        Caja {caja} · {lista.length} foto(s)
                                    </small>
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                        {lista.map((ev, i) => miniatura(ev, `Inocuidad caja ${caja} · foto ${i + 1}`))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                    {grupos.carga.length > 0 && (
                        <div>
                            <strong style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                                <Camera size={16} /> Carga
                                <small style={{ fontWeight: 400, opacity: 0.75 }}>
                                    · {grupos.carga.filter((e) => Number(e.tipo_archivo) === 1).length} foto(s)
                                    {grupos.carga.some((e) => Number(e.tipo_archivo) === 2) ? " + video" : ""}
                                </small>
                            </strong>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                {grupos.carga.map((ev, i) => miniatura(ev, Number(ev.tipo_archivo) === 2 ? "Video de la carga" : `Carga · foto ${i + 1}`))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ---- Visor ---- */}
            {actual && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Evidencia"
                    onClick={() => setAbierta(null)}
                    style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 3000,
                        background: "rgba(0,0,0,.88)",
                        display: "flex",
                        flexDirection: "column",
                        color: "#fff"
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "rgba(0,0,0,.5)" }}
                    >
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <strong>
                                {Number(actual.categoria) === 1 ? `Inocuidad · caja ${actual.num_caja ?? 1}` : Number(actual.tipo_archivo) === 2 ? "Video de la carga" : "Carga"}
                            </strong>
                            <small style={{ display: "block", opacity: 0.8 }}>
                                {abierta! + 1} de {orden.length}
                                {actual.fecha_hora ? ` · ${fechaHora(actual.fecha_hora)}` : ""}
                                {quien(actual) ? ` · ${quien(actual)}` : ""}
                            </small>
                        </div>
                        {urlActual && (
                            <a href={urlActual} target="_blank" rel="noopener noreferrer" title="Abrir en otra pestaña" aria-label="Abrir en otra pestaña" style={btnVisor}>
                                <ExternalLink size={20} />
                            </a>
                        )}
                        <button type="button" onClick={() => setAbierta(null)} aria-label="Cerrar" title="Cerrar" style={btnVisor}>
                            <X size={22} />
                        </button>
                    </div>

                    <div style={{ position: "relative", flex: 1, minHeight: 0, display: "grid", placeItems: "center", padding: 12 }}>
                        {!urlActual ? (
                            <RefreshCw size={28} className="girando" />
                        ) : Number(actual.tipo_archivo) === 2 ? (
                            <video
                                src={urlActual}
                                controls
                                autoPlay
                                onClick={(e) => e.stopPropagation()}
                                style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 8 }}
                            />
                        ) : (
                            <img
                                src={urlActual}
                                alt={actual.nombre_archivo}
                                onClick={(e) => e.stopPropagation()}
                                style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 8 }}
                            />
                        )}
                        {orden.length > 1 && (
                            <>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        mover(-1);
                                    }}
                                    aria-label="Anterior"
                                    style={{ ...btnVisor, position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }}
                                >
                                    <ChevronLeft size={26} />
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        mover(1);
                                    }}
                                    aria-label="Siguiente"
                                    style={{ ...btnVisor, position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)" }}
                                >
                                    <ChevronRight size={26} />
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}

const btnVisor = {
    width: 44,
    height: 44,
    borderRadius: 999,
    border: "none",
    background: "rgba(255,255,255,.15)",
    color: "#fff",
    display: "grid",
    placeItems: "center",
    cursor: "pointer"
} as const;
