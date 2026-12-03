import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, RefreshCw, Snowflake, Truck, Warehouse, X } from "lucide-react";
import ModalConfirmar from "../ui/ModalConfirmar";
import { mensajeError } from "../../api/axios";
import * as produccionService from "../../services/produccion.service";
import * as fleteService from "../../services/fletePlaneado.service";
import PlanearFleteColima from "./PlanearFleteColima";
import { useAuth } from "../../context/AuthContext";
import { FEATURES } from "../../config/features";
import { fechaCorta, normalizar } from "../../utils/formato";
import type { TipoAviso } from "../../hooks/useAvisos";
import type { CamaraPreenfrio, Produccion, ProduccionSinCamara } from "../../types/produccion";
import type { CatalogosFlete } from "../../types/fletePlaneado";

// ============================================================================
// ASIGNAR CÁMARA · coordinador+
// ============================================================================
// Las cámaras se ofrecen en dos grupos: PREENFRÍOS y CONSERVACIONES. Lo que
// no se asigna a una cámara sale directo de finca. La fruta asignada a una
// conservación se recibe en Recepciones igual que la de preenfrío.
//
// Dos vistas:
//
//   Sin cámara      producción sin cámara. Se seleccionan líneas y se mandan
//                   a un preenfrío o a una conservación.
//
//   Asignados       producción que ya tiene cámara y no se ha recibido
//                   completa. Se seleccionan y se CAMBIAN a otra cámara
//                   (Nelly → Fortaleza, o preenfrío → conservación) o a
//                   "sin cámara" (directo de finca).
//                     · Nada recibido      → cambia todo
//                     · Recepción parcial  → cambia lo que falta por llegar;
//                                            lo recibido se queda en su cámara
//                     · Recibida completa  → no aparece (se mueve en
//                                            Movimientos)
//
// La capacidad se muestra para decidir, no bloquea: lo que no quepa en el
// ciclo esperará en la cola de esa cámara al recibirse.
//
//   Flete Colima    junta líneas del mismo CEDIS y les planea el flete en
//                   borrador: la OC es el id_flete. La pestaña solo aparece
//                   si Costos Logísticos está habilitado, el usuario tiene
//                   "Planear flete (Colima)" Y la zona
//                   COLIMA (el admin siempre). Sin eso ni se piden sus
//                   catálogos.
//
// Asignar y cambiar cámara exigen "Asignar cámara": sin ella las líneas se
// ven, pero no aparecen el selector de destino ni el botón.
// ============================================================================

type Vista = "sin" | "asignados" | "fletes";

/** Línea de la tabla: común a las dos vistas */
type Linea = Omit<ProduccionSinCamara, "transito"> &
    Partial<Pick<Produccion, "id_camara" | "nombre_camara" | "estado" | "cajas_recibidas" | "tarimas_recibidas">>;

const SIN_PREENFRIO = "sin";
const ZONA_COLIMA = 2;
const num = (v: number | string | null | undefined) => Number(v ?? 0);

interface Props {
    semana: number | null;
    mostrar: (tipo: TipoAviso, texto: string) => void;
    onAsignado: () => void;
}

export default function AsignarPreenfrio({ semana, mostrar, onAsignado }: Props) {
    const { puedeHacer, esAdmin, acceso } = useAuth();
    const puedeAsignar = puedeHacer("produccion.asignar_camara");
    const puedeFlete =
        FEATURES.COSTOS_LOGISTICOS &&
        puedeHacer("produccion.planear_flete") &&
        (esAdmin || acceso.zonas.includes(ZONA_COLIMA));

    const [vista, setVista] = useState<Vista>("sin");
    const [sinCamara, setSinCamara] = useState<ProduccionSinCamara[]>([]);
    const [asignados, setAsignados] = useState<Produccion[]>([]);
    const [camaras, setCamaras] = useState<CamaraPreenfrio[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");

    const [fecha, setFecha] = useState("");
    const [buscar, setBuscar] = useState("");
    const [filtroCamara, setFiltroCamara] = useState("");
    const [seleccion, setSeleccion] = useState<Set<number>>(new Set());
    const [destino, setDestino] = useState("");
    const [confirmando, setConfirmando] = useState(false);
    // null = sin permiso (o aún no carga): no se muestra la pestaña
    const [catalogosFlete, setCatalogosFlete] = useState<CatalogosFlete | null>(null);

    useEffect(() => {
        if (!puedeFlete) {
            setCatalogosFlete(null);
            setVista((v) => (v === "fletes" ? "sin" : v));
            return;
        }
        let vivo = true;
        fleteService
            .getCatalogos()
            .then((c) => vivo && setCatalogosFlete(c))
            .catch(() => {
                if (!vivo) return;
                setCatalogosFlete(null);
                setVista((v) => (v === "fletes" ? "sin" : v));
            });
        return () => {
            vivo = false;
        };
    }, [puedeFlete]);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const [p, c, a] = await Promise.all([
                produccionService.getSinCamara({ semana, fecha_empaque: fecha || undefined }),
                produccionService.getCamaras(),
                produccionService.getProduccion(semana)
            ]);
            setSinCamara(p);
            setCamaras(c);
            // Asignados que todavía se pueden cambiar: con preenfrío, no
            // cancelados y no recibidos completos
            setAsignados(
                a.filter(
                    (x) =>
                        x.id_camara !== null &&
                        [1, 2].includes(Number(x.estado)) &&
                        (!fecha || String(x.fecha_empaque).slice(0, 10) === fecha)
                )
            );
            setSeleccion(new Set());
        } catch (e) {
            setError(mensajeError(e));
        } finally {
            setCargando(false);
        }
    }, [semana, fecha]);

    useEffect(() => {
        cargar();
    }, [cargar]);

    const cambiarVista = (v: Vista) => {
        setVista(v);
        setSeleccion(new Set());
        setDestino("");
        setFiltroCamara("");
    };

    const lineas: Linea[] = vista === "sin" ? sinCamara : asignados;

    const visibles = useMemo(() => {
        const t = normalizar(buscar.trim());
        return lineas.filter((p) => {
            if (vista === "asignados" && filtroCamara && String(p.id_camara) !== filtroCamara) return false;
            if (!t) return true;
            return normalizar(
                `${p.codigo_lote ?? ""} ${p.codigo_productor} ${p.nombre_finca} ${p.acronimo_cc} ${p.cliente} ${p.cedis} ${p.codigo_sku} ${p.nombre_camara ?? ""}`
            ).includes(t);
        });
    }, [lineas, buscar, vista, filtroCamara]);

    const elegidas = lineas.filter((p) => seleccion.has(p.id_produccion));
    const tarimas = elegidas.reduce((s, p) => s + num(p.estiba_pallets) - num(p.tarimas_recibidas), 0);
    const cajas = elegidas.reduce((s, p) => s + num(p.cajas_procesadas) - num(p.cajas_recibidas), 0);
    const parciales = elegidas.filter((p) => num(p.cajas_recibidas) > 0).length;

    const preenfrios = camaras.filter((c) => Number(c.tipo_camara ?? 1) === 1);
    const conservaciones = camaras.filter((c) => Number(c.tipo_camara) === 2);

    const camara = camaras.find((c) => String(c.id_camara) === destino);
    const aSinPreenfrio = destino === SIN_PREENFRIO;
    const excede = Boolean(camara && tarimas > camara.capacidad_max_tarimas);
    // Las que ya están en la cámara destino no cambian
    const yaEnDestino = camara ? elegidas.filter((p) => Number(p.id_camara) === camara.id_camara).length : 0;

    const todasVisibles = visibles.length > 0 && visibles.every((p) => seleccion.has(p.id_produccion));

    const alternarTodas = () =>
        setSeleccion((s) => {
            const n = new Set(s);
            visibles.forEach((p) => (todasVisibles ? n.delete(p.id_produccion) : n.add(p.id_produccion)));
            return n;
        });

    const alternar = (id: number) =>
        setSeleccion((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });

    const terminar = () => {
        setConfirmando(false);
        setDestino("");
        cargar();
        onAsignado();
    };

    // ---- Sin preenfrío → asignar ----
    const asignar = async () => {
        const r = await produccionService.asignarCamara([...seleccion], Number(destino));
        mostrar("exito", r.mensaje);
        (r.avisos ?? []).forEach((a) => mostrar("info", a));
        terminar();
    };

    // ---- Asignados → cambiar (uno por uno; se informa lo que falle) ----
    const cambiar = async () => {
        const nueva = aSinPreenfrio ? null : Number(destino);
        const pendientes = elegidas.filter((p) => nueva === null || Number(p.id_camara) !== nueva);
        let ok = 0;
        const errores: string[] = [];
        for (const p of pendientes) {
            try {
                const r = await produccionService.cambiarCamara(p.id_produccion, nueva);
                ok += 1;
                (r.avisos ?? []).forEach((a) => mostrar("info", a));
            } catch (e) {
                errores.push(`${p.codigo_lote ?? p.id_produccion}: ${mensajeError(e)}`);
            }
        }
        const nombre = aSinPreenfrio ? "sin cámara (directo de finca)" : camara?.nombre_camara ?? "";
        if (ok) mostrar("exito", `${ok} línea(s) cambiadas a ${nombre}`);
        errores.forEach((m) => mostrar("error", m));
        terminar();
    };

    const textoBoton = vista === "sin" ? `Asignar ${seleccion.size || ""} línea(s)` : `Cambiar ${seleccion.size || ""} línea(s)`;
    const listo = seleccion.size > 0 && Boolean(destino) && (vista === "asignados" || !aSinPreenfrio);

    return (
        <>
            <section className="asignacion__camaras">
                {camaras.map((c) => (
                    <div key={c.id_camara} className={`mini-kpi ${c.en_mantenimiento ? "mini-kpi--gris" : ""}`}>
                        {Number(c.tipo_camara) === 2 ? <Warehouse size={22} /> : <Snowflake size={22} />}
                        <div>
                            <strong>
                                {num(c.tarimas_ocupadas)}/{c.capacidad_max_tarimas}
                            </strong>
                            <span>
                                {c.nombre_camara}
                                {c.en_mantenimiento
                                    ? " · mantenimiento"
                                    : num(c.tarimas_en_espera)
                                        ? ` · ${num(c.tarimas_en_espera)} en cola`
                                        : ""}
                            </span>
                        </div>
                    </div>
                ))}
            </section>

            <section className="panel">
                <div className="segmentado" role="tablist" style={{ alignSelf: "flex-start", marginBottom: 12 }}>
                    <button type="button" role="tab" aria-selected={vista === "sin"} className={vista === "sin" ? "activo" : ""} onClick={() => cambiarVista("sin")}>
                        <Snowflake size={16} /> Sin cámara <span>{sinCamara.length}</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={vista === "asignados"}
                        className={vista === "asignados" ? "activo" : ""}
                        onClick={() => cambiarVista("asignados")}
                    >
                        <ArrowRightLeft size={16} /> Cambiar cámara <span>{asignados.length}</span>
                    </button>
                    {puedeFlete && catalogosFlete && (
                        <button
                            type="button"
                            role="tab"
                            aria-selected={vista === "fletes"}
                            className={vista === "fletes" ? "activo" : ""}
                            onClick={() => cambiarVista("fletes")}
                        >
                            <Truck size={16} /> Flete Colima
                        </button>
                    )}
                </div>

                {vista === "fletes" && puedeFlete && catalogosFlete ? (
                    <PlanearFleteColima semana={semana} catalogos={catalogosFlete} mostrar={mostrar} />
                ) : (
                    <>
                    <div className="crud__barra">
                        <label className="produccion__semana">
                            Empaque
                            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
                        </label>
                        <input
                            className="selector"
                            type="search"
                            value={buscar}
                            onChange={(e) => setBuscar(e.target.value)}
                            placeholder="Buscar lote, finca, destino o SKU…"
                        />
                        {vista === "asignados" && (
                            <select className="selector" value={filtroCamara} onChange={(e) => setFiltroCamara(e.target.value)} aria-label="Cámara actual">
                                <option value="">Todas las cámaras</option>
                                {camaras.map((c) => (
                                    <option key={c.id_camara} value={c.id_camara}>
                                        Hoy en {c.nombre_camara}
                                    </option>
                                ))}
                            </select>
                        )}
                        {puedeAsignar && (
                        <>
                        <select className="selector" value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Cámara destino">
                            <option value="">{vista === "sin" ? "Asignar a…" : "Cambiar a…"}</option>
                            {preenfrios.length > 0 && (
                                <optgroup label="Preenfríos">
                                    {preenfrios.map((c) => (
                                        <option key={c.id_camara} value={c.id_camara} disabled={c.en_mantenimiento}>
                                            {c.nombre_camara} ({c.capacidad_max_tarimas} tar/ciclo)
                                            {c.en_mantenimiento ? " · en mantenimiento" : ""}
                                        </option>
                                    ))}
                                </optgroup>
                            )}
                            {conservaciones.length > 0 && (
                                <optgroup label="Conservaciones">
                                    {conservaciones.map((c) => (
                                        <option key={c.id_camara} value={c.id_camara} disabled={c.en_mantenimiento}>
                                            {c.nombre_camara} ({num(c.tarimas_ocupadas)}/{c.capacidad_max_tarimas} tar)
                                            {c.en_mantenimiento ? " · en mantenimiento" : ""}
                                        </option>
                                    ))}
                                </optgroup>
                            )}
                            {vista === "asignados" && <option value={SIN_PREENFRIO}>Sin cámara (directo de finca)</option>}
                        </select>
                        <button type="button" className="boton boton--primario boton--auto" disabled={!listo} onClick={() => setConfirmando(true)}>
                            {textoBoton}
                        </button>
                        </>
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

                    {!puedeAsignar && (
                        <p className="importacion__nota">Solo consulta: para asignar o cambiar cámara pide el permiso "Asignar cámara" al administrador.</p>
                    )}

                    {(fecha || seleccion.size > 0) && (
                        <div className="filtros-activos">
                            {fecha && <span className="chip chip--azul">Empaque {fechaCorta(fecha)}</span>}
                            {seleccion.size > 0 && (
                                <span className="chip chip--azul">
                                    {seleccion.size} línea(s) · {cajas} cajas · {tarimas} tarimas{vista === "asignados" ? " por llegar" : ""}
                                </span>
                            )}
                            {excede && camara && (
                                <span className="chip chip--ambar">
                                    {Number(camara.tipo_camara) === 2
                                        ? `${camara.nombre_camara} tiene capacidad de ${camara.capacidad_max_tarimas} tarimas: el resto irá a cola`
                                        : `${camara.nombre_camara} recibe ${camara.capacidad_max_tarimas} por ciclo: el resto irá a cola`}
                                </span>
                            )}
                            {fecha && (
                                <button type="button" className="enlace enlace--verde" onClick={() => setFecha("")}>
                                    <X size={14} /> Quitar fecha
                                </button>
                            )}
                        </div>
                    )}

                    <p className="importacion__nota">
                        {vista === "sin"
                            ? "Asigna a un preenfrío o a una conservación. Lo que no se asigne a una cámara sale directo de finca."
                            : "El cambio aplica a lo que falta por llegar. Lo ya recibido se queda en su cámara; para moverlo usa Movimientos."}
                    </p>

                    {error && <div className="alerta alerta--error">{error}</div>}

                    {cargando && lineas.length === 0 ? (
                        <div className="crud__vacio">
                            <div className="spinner" />
                            <p>Cargando producción…</p>
                        </div>
                    ) : visibles.length === 0 && !error ? (
                        <div className="crud__vacio">
                            <Snowflake size={40} />
                            <p>
                                {buscar || filtroCamara
                                    ? "Nada coincide con la búsqueda."
                                    : vista === "sin"
                                        ? "No hay producción sin cámara asignada."
                                        : "No hay producción asignada pendiente de recibir."}
                            </p>
                        </div>
                    ) : (
                        <div className="tabla-contenedor">
                            <table className="tabla tabla--crud">
                                <thead>
                                    <tr>
                                        <th>
                                            <input type="checkbox" checked={todasVisibles} onChange={alternarTodas} aria-label="Seleccionar todas" />
                                        </th>
                                        <th>Lote</th>
                                        <th>Finca</th>
                                        <th>Empaque / Entrega</th>
                                        <th>Destino</th>
                                        <th>SKU</th>
                                        {vista === "asignados" && <th>Cámara actual</th>}
                                        <th>Cajas / Tarimas</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibles.map((p) => {
                                        const recibidas = num(p.cajas_recibidas);
                                        return (
                                            <tr
                                                key={p.id_produccion}
                                                onClick={() => alternar(p.id_produccion)}
                                                className={seleccion.has(p.id_produccion) ? "asignacion__fila--elegida" : ""}
                                                style={{ cursor: "pointer" }}
                                            >
                                                <td>
                                                    <input
                                                        type="checkbox"
                                                        checked={seleccion.has(p.id_produccion)}
                                                        onChange={() => alternar(p.id_produccion)}
                                                        onClick={(e) => e.stopPropagation()}
                                                        aria-label={`Seleccionar ${p.codigo_lote ?? p.id_produccion}`}
                                                    />
                                                </td>
                                                <td data-etiqueta="Lote">
                                                    <span className="lote-chip mono">{p.codigo_lote ?? "—"}</span>
                                                </td>
                                                <td data-etiqueta="Finca">
                                                    <div className="celda-doble">
                                                        <span>
                                                            {p.codigo_productor} {p.codigo_finca} {p.nombre_finca}
                                                        </span>
                                                        <small>{p.nombre_productor}</small>
                                                    </div>
                                                </td>
                                                <td data-etiqueta="Fechas">
                                                    <div className="celda-doble">
                                                        <span>{fechaCorta(p.fecha_empaque)}</span>
                                                        <small>{p.fecha_entrega ? `Entrega ${fechaCorta(p.fecha_entrega)}` : "Sin entrega"}</small>
                                                    </div>
                                                </td>
                                                <td data-etiqueta="Destino">
                                                    <div className="celda-doble">
                                                        <span>{p.acronimo_cc}</span>
                                                        <small>
                                                            {p.cliente} · {p.cedis}
                                                        </small>
                                                    </div>
                                                </td>
                                                <td data-etiqueta="SKU">
                                                    <div className="celda-doble">
                                                        <span className="mono">{p.codigo_sku}</span>
                                                        <small>{p.calidad_sku}</small>
                                                    </div>
                                                </td>
                                                {vista === "asignados" && (
                                                    <td data-etiqueta="Cámara">
                                                        <div className="celda-doble">
                                                            <span>{p.nombre_camara}</span>
                                                            {recibidas > 0 && <small>Parcial: {recibidas} cj recibidas</small>}
                                                        </div>
                                                    </td>
                                                )}
                                                <td data-etiqueta="Cantidades">
                                                    {p.cajas_procesadas} cj · {p.estiba_pallets} tar
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                    </>
                )}
            </section>

            {confirmando && puedeAsignar && (camara || aSinPreenfrio) && (
                <ModalConfirmar
                    titulo={
                        vista === "sin"
                            ? `Asignar a ${camara?.nombre_camara}`
                            : aSinPreenfrio
                                ? "Quitar la cámara"
                                : `Cambiar a ${camara?.nombre_camara}`
                    }
                    etiquetaConfirmar={vista === "sin" ? "Asignar" : "Cambiar"}
                    tono="primario"
                    descripcion={
                        <>
                            <p>
                                {seleccion.size} línea(s): <strong>{cajas} cajas</strong> y <strong>{tarimas} tarimas</strong>
                                {vista === "asignados" ? " por llegar" : ""}.
                            </p>
                            {aSinPreenfrio && <p className="modal__advertencia">Esa fruta saldrá directo de finca, sin pasar por cámara.</p>}
                            {camara && Number(camara.tipo_camara) === 2 && (
                                <p>Va a conservación: se recibe en Recepciones igual que la de preenfrío.</p>
                            )}
                            {yaEnDestino > 0 && <p>{yaEnDestino} línea(s) ya están en {camara?.nombre_camara}: se quedan igual.</p>}
                            {parciales > 0 && (
                                <p className="modal__advertencia">
                                    {parciales} línea(s) ya recibieron una parte: lo recibido se queda en su cámara y el cambio aplica a lo que
                                    falta por llegar.
                                </p>
                            )}
                            {excede && camara && (
                                <p className="modal__advertencia">
                                    {camara.nombre_camara} recibe {camara.capacidad_max_tarimas} tarimas
                                    {Number(camara.tipo_camara) === 2 ? "" : " por ciclo"}: lo demás esperará en su cola
                                    al recibirse.
                                </p>
                            )}
                        </>
                    }
                    onConfirmar={vista === "sin" ? asignar : cambiar}
                    onCerrar={() => setConfirmando(false)}
                />
            )}
        </>
    );
}
