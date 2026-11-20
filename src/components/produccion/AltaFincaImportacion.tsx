import { useEffect, useState } from "react";
import { CheckCircle2, Copy, MapPin, Plus, RotateCcw } from "lucide-react";
import { mensajeError } from "../../api/axios";
import * as produccionService from "../../services/produccion.service";
import type { FincaFaltante, MotivoSugerencia, SugerenciaFinca } from "../../types/produccion";

// ============================================================================
// ALTA DE FINCA DESDE LA IMPORTACIÓN (dentro de "Corregir fila")
// ============================================================================
// Sale cuando el Excel trae una finca que no está activa para su productor.
//   · Dada de baja      → se REACTIVA (no se duplica).
//   · No existe         → se da de alta con lo que dice el Excel: código,
//                         nombre y zona (por la columna Región).
// Antes de darla de alta se muestran fincas PARECIDAS (mismo código en otro
// productor o nombre similar) para no inventar una que ya existe:
//   · "Copiar datos"    → trae nombre, zona y organización a la nueva.
//   · "Usar esta finca" → la fila se queda con esa finca (otro productor).
// La organización de inventario es opcional: se completa en el catálogo.
// Al terminar se revalida el archivo y se corrigen TODAS las filas de esa
// finca.
// ============================================================================

const ZONAS = [
    { id: 1, nombre: "Chiapas" },
    { id: 2, nombre: "Colima" },
    { id: 3, nombre: "Tabasco" }
];

const MOTIVO: Record<MotivoSugerencia, { texto: string; clase: string }> = {
    misma: { texto: "Ya existe", clase: "chip--verde" },
    baja: { texto: "Dada de baja", clase: "chip--gris" },
    mismo_codigo_y_nombre: { texto: "Mismo código y nombre", clase: "chip--azul" },
    mismo_codigo: { texto: "Mismo código", clase: "chip--azul" },
    nombre_parecido: { texto: "Nombre parecido", clase: "chip--ambar" }
};

interface Props {
    faltante: FincaFaltante;
    /** La finca quedó activa (alta o reactivación): revalidar el archivo. */
    onLista: (mensaje: string, aviso?: string | null) => void;
    /** Usar una finca existente de otro productor para esta fila. */
    onUsarFinca: (id_finca: number) => void;
    /** Ids de fincas que el combo de corrección puede elegir (activas). */
    fincasElegibles: Set<number>;
}

export default function AltaFincaImportacion({ faltante, onLista, onUsarFinca, fincasElegibles }: Props) {
    const reactivar = faltante.id_finca_baja !== null;
    const [nombre, setNombre] = useState(faltante.nombre ?? "");
    const [zona, setZona] = useState(faltante.zona ? String(faltante.zona) : "");
    const [org, setOrg] = useState("");
    const [sugerencias, setSugerencias] = useState<SugerenciaFinca[]>([]);
    const [buscando, setBuscando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let vivo = true;
        setBuscando(true);
        produccionService
            .getFincasSugeridas({
                id_productor: faltante.id_productor,
                codigo_finca: faltante.codigo_finca,
                nombre: faltante.nombre ?? ""
            })
            .then((s) => vivo && setSugerencias(s.filter((x) => !(x.motivo === "baja" && x.id_finca === faltante.id_finca_baja))))
            .catch(() => vivo && setSugerencias([]))
            .finally(() => vivo && setBuscando(false));
        return () => {
            vivo = false;
        };
    }, [faltante]);

    const copiar = (s: SugerenciaFinca) => {
        setNombre(s.nombre);
        setZona(String(s.zona));
        if (s.org_inv_nombre) setOrg(s.org_inv_nombre);
    };

    const nombreOk = nombre.trim().length >= 2 && nombre.trim().length <= 70;
    const listo = (reactivar || (nombreOk && Boolean(zona))) && !guardando;

    const guardar = async () => {
        if (!listo) return;
        setGuardando(true);
        setError("");
        try {
            const r = await produccionService.altaFinca({
                id_productor: faltante.id_productor,
                codigo_finca: faltante.codigo_finca,
                nombre: reactivar ? faltante.nombre || nombre : nombre,
                zona: Number(zona || faltante.zona || 0),
                org_inv_nombre: org.trim() || null
            });
            onLista(r.mensaje, r.aviso);
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setGuardando(false);
        }
    };

    return (
        <section
            style={{
                border: "1px solid var(--color-borde, #d0d7d4)",
                borderRadius: 10,
                padding: 14,
                marginBottom: 14,
                background: "rgba(46,125,90,.05)"
            }}
        >
            <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>
                <MapPin size={16} className="icono-en-linea" /> {reactivar ? "Reactivar finca" : "Dar de alta la finca"}{" "}
                {faltante.codigo_productor} {faltante.codigo_finca}
            </h3>
            <p className="importacion__nota" style={{ margin: "0 0 10px" }}>
                {reactivar
                    ? `La finca existe para ${faltante.codigo_productor} pero está dada de baja. Al reactivarla se corrigen todas sus filas.`
                    : `No existe para ${faltante.codigo_productor} ${faltante.nombre_productor}. Revisa si es alguna de las parecidas; si no, dala de alta y se corrigen todas sus filas.`}
            </p>

            {/* Sugerencias */}
            {buscando ? (
                <p className="importacion__nota">Buscando fincas parecidas…</p>
            ) : sugerencias.length > 0 ? (
                <div style={{ marginBottom: 12 }}>
                    <strong style={{ fontSize: 14 }}>Fincas parecidas</strong>
                    <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0, display: "grid", gap: 6 }}>
                        {sugerencias.map((s) => {
                            const elegible = s.estado === 1 && s.productor_activo && fincasElegibles.has(s.id_finca);
                            return (
                                <li
                                    key={s.id_finca}
                                    style={{
                                        display: "flex",
                                        flexWrap: "wrap",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: 8,
                                        padding: "8px 10px",
                                        borderRadius: 8,
                                        background: "var(--color-superficie, #fff)",
                                        border: "1px solid var(--color-borde, #e3e8e6)"
                                    }}
                                >
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                                            <strong className="mono">
                                                {s.codigo_productor} {s.codigo_finca}
                                            </strong>
                                            <span>{s.nombre}</span>
                                            <span className={`chip ${MOTIVO[s.motivo].clase}`}>{MOTIVO[s.motivo].texto}</span>
                                            {s.estado !== 1 && <span className="chip chip--gris">Baja</span>}
                                        </div>
                                        <small style={{ opacity: 0.7 }}>
                                            {s.nombre_productor} · {s.zona_texto} · Org: {s.org_inv_nombre ?? "sin organización"}
                                        </small>
                                    </div>
                                    <div style={{ display: "flex", gap: 10 }}>
                                        {!reactivar && (
                                            <button type="button" className="enlace enlace--verde" onClick={() => copiar(s)}>
                                                <Copy size={14} /> Copiar datos
                                            </button>
                                        )}
                                        {elegible && s.id_productor !== faltante.id_productor && (
                                            <button type="button" className="enlace enlace--verde" onClick={() => onUsarFinca(s.id_finca)}>
                                                <CheckCircle2 size={14} /> Usar esta finca
                                            </button>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : (
                <p className="importacion__nota">No hay fincas parecidas en el catálogo.</p>
            )}

            {/* Formulario */}
            <div className="formulario">
                <label className="campo">
                    <span>Productor</span>
                    <input type="text" value={`${faltante.codigo_productor} ${faltante.nombre_productor}`} disabled />
                </label>
                <label className="campo">
                    <span>Código de finca</span>
                    <input type="text" value={faltante.codigo_finca} disabled />
                </label>
                <label className="campo campo--completo">
                    <span>
                        Nombre <em className="campo__requerido">*</em>
                    </span>
                    <input
                        type="text"
                        maxLength={70}
                        value={nombre}
                        onChange={(e) => setNombre(e.target.value)}
                        disabled={reactivar}
                        placeholder="Ej. EL CHICAL"
                    />
                </label>
                <label className="campo">
                    <span>
                        Zona <em className="campo__requerido">*</em>
                    </span>
                    <select className="selector" value={zona} onChange={(e) => setZona(e.target.value)} disabled={reactivar}>
                        <option value="">Selecciona…</option>
                        {ZONAS.map((z) => (
                            <option key={z.id} value={z.id}>
                                {z.nombre}
                            </option>
                        ))}
                    </select>
                    <small className="campo__ayuda">Es la letra inicial del lote: revísala.</small>
                </label>
                <label className="campo">
                    <span>Organización de inventario</span>
                    <input
                        type="text"
                        maxLength={70}
                        value={org}
                        onChange={(e) => setOrg(e.target.value)}
                        placeholder="Opcional: se completa después"
                    />
                </label>
            </div>

            {error && <div className="alerta alerta--error">{error}</div>}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                <button type="button" className="boton boton--primario boton--auto" disabled={!listo} onClick={guardar}>
                    {guardando ? (
                        "Guardando…"
                    ) : reactivar ? (
                        <>
                            <RotateCcw size={16} /> Reactivar y revalidar
                        </>
                    ) : (
                        <>
                            <Plus size={16} /> Dar de alta y revalidar
                        </>
                    )}
                </button>
            </div>
        </section>
    );
}
