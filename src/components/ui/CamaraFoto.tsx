import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, RefreshCw, SwitchCamera, X } from "lucide-react";

// ============================================================================
// CÁMARA EN VIVO PARA EVIDENCIAS
// ============================================================================
// Pide acceso a la cámara del dispositivo (getUserMedia) y toma las fotos
// ahí mismo, una tras otra, sin salir de la pantalla. Cada foto se entrega
// como File (JPEG) con onFoto; el que la usa la comprime y la sube.
//
//   · Usa la cámara TRASERA por defecto; con "Cambiar cámara" alterna.
//   · Muestra cuántas lleva y se cierra sola al llegar al máximo.
//   · Si no hay permiso o el navegador no deja usar la cámara (por ejemplo,
//     la app se abrió por http://IP en vez de https o localhost), ofrece
//     elegir la foto de la galería / cámara nativa.
//
// ⚠️ Los navegadores SOLO dan acceso a la cámara en https:// o en localhost.
// ============================================================================

interface Props {
    /** Fotos que ya lleva (para el contador) */
    llevadas: number;
    max: number;
    titulo: string;
    onFoto: (foto: File) => void | Promise<void>;
    onCerrar: () => void;
}

const mensajeDe = (e: unknown) => {
    const nombre = (e as { name?: string })?.name;
    if (nombre === "NotAllowedError" || nombre === "SecurityError")
        return "No diste permiso para usar la cámara. Actívalo en el candado de la barra de direcciones y vuelve a intentar.";
    if (nombre === "NotFoundError" || nombre === "OverconstrainedError") return "No se encontró una cámara en este dispositivo.";
    if (nombre === "NotReadableError") return "La cámara está ocupada por otra aplicación. Ciérrala y vuelve a intentar.";
    return "No se pudo abrir la cámara.";
};

export default function CamaraFoto({ llevadas, max, titulo, onFoto, onCerrar }: Props) {
    const video = useRef<HTMLVideoElement | null>(null);
    const flujo = useRef<MediaStream | null>(null);
    const galeria = useRef<HTMLInputElement | null>(null);
    const [frontal, setFrontal] = useState(false);
    const [varias, setVarias] = useState(false);
    const [lista, setLista] = useState(false);
    const [error, setError] = useState("");
    const [tomando, setTomando] = useState(false);
    const [destello, setDestello] = useState(false);
    const [cuenta, setCuenta] = useState(llevadas);
    const cuentaRef = useRef(llevadas);

    const disponible = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && window.isSecureContext;

    const apagar = useCallback(() => {
        flujo.current?.getTracks().forEach((t) => t.stop());
        flujo.current = null;
    }, []);

    // ---- Abrir la cámara ----
    useEffect(() => {
        if (!disponible) {
            setError(
                window.isSecureContext
                    ? "Este navegador no permite usar la cámara."
                    : "La cámara en vivo solo funciona con https:// o en localhost. Usa “Elegir de la galería”."
            );
            return;
        }
        let vivo = true;
        setLista(false);
        setError("");
        apagar();
        navigator.mediaDevices
            .getUserMedia({
                audio: false,
                video: { facingMode: { ideal: frontal ? "user" : "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            })
            .then(async (s) => {
                if (!vivo) {
                    s.getTracks().forEach((t) => t.stop());
                    return;
                }
                flujo.current = s;
                if (video.current) {
                    video.current.srcObject = s;
                    await video.current.play().catch(() => undefined);
                }
                setLista(true);
                const equipos = await navigator.mediaDevices.enumerateDevices().catch(() => []);
                if (vivo) setVarias(equipos.filter((d) => d.kind === "videoinput").length > 1);
            })
            .catch((e) => vivo && setError(mensajeDe(e)));
        return () => {
            vivo = false;
            apagar();
        };
    }, [frontal, disponible, apagar]);

    // Esc cierra
    useEffect(() => {
        const tecla = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.stopPropagation();
                onCerrar();
            }
        };
        window.addEventListener("keydown", tecla, true);
        return () => window.removeEventListener("keydown", tecla, true);
    }, [onCerrar]);

    const entregar = async (foto: File) => {
        if (cuentaRef.current >= max) return;
        cuentaRef.current += 1;
        setCuenta(cuentaRef.current);
        await onFoto(foto);
        if (cuentaRef.current >= max) onCerrar();
    };

    // ---- Tomar ----
    const tomar = async () => {
        const v = video.current;
        if (!v || !v.videoWidth || tomando || cuentaRef.current >= max) return;
        setTomando(true);
        setDestello(true);
        setTimeout(() => setDestello(false), 150);
        try {
            const lienzo = document.createElement("canvas");
            lienzo.width = v.videoWidth;
            lienzo.height = v.videoHeight;
            lienzo.getContext("2d")?.drawImage(v, 0, 0, lienzo.width, lienzo.height);
            const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.9));
            if (!blob) throw new Error("No se pudo capturar la foto");
            const sello = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
            await entregar(new File([blob], `foto_${sello}.jpg`, { type: "image/jpeg" }));
        } catch (e) {
            setError(e instanceof Error ? e.message : "No se pudo capturar la foto");
        } finally {
            setTomando(false);
        }
    };

    const desdeGaleria = async (archivos: FileList | null) => {
        for (const f of Array.from(archivos ?? [])) {
            if (!f.type.startsWith("image/")) continue;
            if (cuentaRef.current >= max) break;
            await entregar(f);
        }
    };

    const restantes = Math.max(max - cuenta, 0);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={titulo}
            style={{ position: "fixed", inset: 0, zIndex: 3000, background: "#000", display: "flex", flexDirection: "column", color: "#fff" }}
        >
            {/* Barra superior */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "rgba(0,0,0,.6)" }}>
                <strong style={{ flex: 1, fontSize: 15 }}>
                    {titulo} · {cuenta} de {max}
                </strong>
                {varias && lista && (
                    <button type="button" onClick={() => setFrontal((f) => !f)} aria-label="Cambiar cámara" title="Cambiar cámara" style={btnIcono}>
                        <SwitchCamera size={22} />
                    </button>
                )}
                <button type="button" onClick={onCerrar} aria-label="Cerrar cámara" title="Cerrar" style={btnIcono}>
                    <X size={24} />
                </button>
            </div>

            {/* Vista */}
            <div style={{ position: "relative", flex: 1, minHeight: 0, display: "grid", placeItems: "center" }}>
                <video ref={video} playsInline muted autoPlay style={{ width: "100%", height: "100%", objectFit: "contain", transform: frontal ? "scaleX(-1)" : undefined }} />
                {destello && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: 0.7 }} />}
                {!lista && !error && (
                    <div style={{ position: "absolute", display: "grid", placeItems: "center", gap: 8 }}>
                        <RefreshCw size={28} className="girando" />
                        <span>Abriendo cámara…</span>
                    </div>
                )}
                {error && (
                    <div style={{ position: "absolute", maxWidth: 420, margin: 16, padding: 16, borderRadius: 12, background: "rgba(255,255,255,.95)", color: "#1f2d27", textAlign: "center" }}>
                        <p style={{ margin: "0 0 12px" }}>{error}</p>
                        <button type="button" className="boton boton--primario boton--auto" onClick={() => galeria.current?.click()}>
                            <ImagePlus size={16} /> Elegir de la galería
                        </button>
                    </div>
                )}
            </div>

            {/* Controles */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 20px 22px", background: "rgba(0,0,0,.6)" }}>
                <button type="button" onClick={() => galeria.current?.click()} style={{ ...btnTexto }} disabled={restantes === 0}>
                    <ImagePlus size={20} /> Galería
                </button>
                <button
                    type="button"
                    onClick={tomar}
                    disabled={!lista || tomando || restantes === 0}
                    aria-label="Tomar foto"
                    title="Tomar foto"
                    style={{
                        width: 74,
                        height: 74,
                        borderRadius: 999,
                        border: "5px solid #fff",
                        background: lista ? "#c8102e" : "#555",
                        color: "#fff",
                        display: "grid",
                        placeItems: "center",
                        cursor: lista ? "pointer" : "default"
                    }}
                >
                    <Camera size={30} />
                </button>
                <button type="button" onClick={onCerrar} style={{ ...btnTexto, fontWeight: 700 }}>
                    <Check size={20} /> Listo
                </button>
            </div>

            <input
                ref={galeria}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                    desdeGaleria(e.target.files);
                    e.target.value = "";
                }}
            />
        </div>
    );
}

const btnIcono = {
    width: 42,
    height: 42,
    borderRadius: 999,
    border: "none",
    background: "rgba(255,255,255,.15)",
    color: "#fff",
    display: "grid",
    placeItems: "center",
    cursor: "pointer"
} as const;

const btnTexto = {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 96,
    justifyContent: "center",
    padding: "10px 12px",
    borderRadius: 999,
    border: "none",
    background: "rgba(255,255,255,.15)",
    color: "#fff",
    font: "inherit",
    cursor: "pointer"
} as const;
