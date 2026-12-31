import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import CamaraFoto from "./CamaraFoto";
import { comprimirFoto } from "../../utils/subirFoto";

// ============================================================================
// SELECTOR DE FOTOS CON VISTA PREVIA
// ============================================================================
// Misma pieza que usa el asistente de despacho, sacada a ui/ para poder
// reusarla (recepciones). Cámara en vivo (CamaraFoto) o galería. Cada foto
// se comprime antes de guardarse en el estado.
// ============================================================================

interface Props {
    fotos: File[];
    max: number;
    etiqueta: string;
    deshabilitado?: boolean;
    onCambio: (fotos: File[]) => void;
}

export default function SelectorFotos({ fotos, max, etiqueta, deshabilitado, onCambio }: Props) {
    const entrada = useRef<HTMLInputElement | null>(null);
    const [procesando, setProcesando] = useState(false);
    const [camara, setCamara] = useState(false);

    // Copia viva: la cámara entrega varias fotos seguidas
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
                if (actuales.current.length + nuevas.length >= max) break;
                nuevas.push(await comprimirFoto(f));
            }
            const total = [...actuales.current, ...nuevas].slice(0, max);
            actuales.current = total;
            onCambio(total);
        } finally {
            setProcesando(false);
        }
    };

    const completas = fotos.length === max;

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
            <small className="campo__ayuda" style={completas ? undefined : { color: "#b45309" }}>
                {etiqueta}: {fotos.length} de {max}
                {completas ? " ✓" : ""}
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
            {camara && <CamaraFoto titulo={etiqueta} llevadas={fotos.length} max={max} onFoto={agregarUna} onCerrar={() => setCamara(false)} />}
        </div>
    );
}
