import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import * as permisosService from "../../services/permisos.service";
import { guardarZonaTrabajo, leerZonaTrabajo } from "../../utils/zonaTrabajo";

// ============================================================================
// SELECTOR DE ZONA DE TRABAJO (en el menú lateral)
// ============================================================================
// Solo aparece si el usuario tiene más de una zona (el admin, todas). Al
// cambiar, guarda la zona y recarga para que todas las pantallas se acoten
// a esa zona. "Todas mis zonas" quita el filtro.
// ============================================================================

interface ZonaDetalle {
    id_zona: number;
    nombre: string;
}

export default function SelectorZona() {
    const [zonas, setZonas] = useState<ZonaDetalle[]>([]);
    const [actual, setActual] = useState<number | null>(leerZonaTrabajo());

    useEffect(() => {
        let vivo = true;
        permisosService
            .getMios()
            .then((m) => {
                if (!vivo) return;
                const lista = ((m as unknown as { zonas_detalle?: ZonaDetalle[] }).zonas_detalle ?? []).map((z) => ({
                    id_zona: Number(z.id_zona),
                    nombre: z.nombre
                }));
                setZonas(lista);
                // Si la zona guardada ya no es suya, se quita el filtro
                const guardada = leerZonaTrabajo();
                if (guardada && !lista.some((z) => z.id_zona === guardada)) {
                    guardarZonaTrabajo(null);
                    setActual(null);
                    window.location.reload();
                }
            })
            .catch(() => undefined);
        return () => {
            vivo = false;
        };
    }, []);

    if (zonas.length < 2) return null;

    const cambiar = (valor: string) => {
        const id = valor ? Number(valor) : null;
        guardarZonaTrabajo(id);
        setActual(id);
        window.location.reload();
    };

    return (
        <label
            style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                margin: "0 0 10px",
                padding: "8px 10px",
                borderRadius: 10,
                background: "rgba(255,255,255,.10)",
                border: "1px solid rgba(255,255,255,.18)",
                color: "inherit"
            }}
            title="Zona en la que estás trabajando"
        >
            <MapPin size={18} style={{ flex: "0 0 auto" }} />
            <select
                value={actual ?? ""}
                onChange={(e) => cambiar(e.target.value)}
                aria-label="Zona de trabajo"
                style={{
                    flex: 1,
                    minWidth: 0,
                    background: "transparent",
                    color: "inherit",
                    border: "none",
                    font: "inherit",
                    fontWeight: 600,
                    cursor: "pointer",
                    outline: "none"
                }}
            >
                <option value="" style={{ color: "#1f2d27" }}>
                    Todas mis zonas
                </option>
                {zonas.map((z) => (
                    <option key={z.id_zona} value={z.id_zona} style={{ color: "#1f2d27" }}>
                        {z.nombre}
                    </option>
                ))}
            </select>
        </label>
    );
}
