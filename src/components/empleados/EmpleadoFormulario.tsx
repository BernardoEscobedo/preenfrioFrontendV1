import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Modal from "../ui/Modal";
import { mensajeError } from "../../api/axios";
import * as empleadosService from "../../services/empleados.service";
import * as zonasService from "../../services/zonas.service";
import { nombreZona } from "../../types/zona";
import type { Zona } from "../../types/zona";
import type { Empleado, EmpleadoForm } from "../../types/empleado";

// ============================================================================
// FORMULARIO DE EMPLEADO (alta y edición)
// ============================================================================
// empleado = null → alta · empleado con datos → edición.
//
// Los límites son los de las columnas de la BD. Se validan aquí para avisar
// antes de enviar; el backend vuelve a validar de todos modos.
//
// Turno es texto libre con sugerencias (datalist) para que no terminen
// "MATUTINO", "Matutino" y "matutino" como tres turnos distintos.
//
// ZONA es un combo del catálogo de zonas. Decide qué producción, recepciones,
// despachos y cámaras ve el usuario del empleado.
// ============================================================================

type CampoTexto = "nombre" | "apellidos" | "turno";
type Campo = keyof EmpleadoForm;

const CAMPOS: { campo: CampoTexto; etiqueta: string; max: number; placeholder: string }[] = [
    { campo: "nombre", etiqueta: "Nombre(s)", max: 60, placeholder: "Ej. Juan Carlos" },
    { campo: "apellidos", etiqueta: "Apellidos", max: 80, placeholder: "Ej. Pérez López" },
    { campo: "turno", etiqueta: "Turno", max: 60, placeholder: "Ej. MATUTINO" }
];

interface Props {
    empleado: Empleado | null;
    turnos: string[];
    onGuardado: (mensaje: string) => void;
    onCerrar: () => void;
}

export default function EmpleadoFormulario({ empleado, turnos, onGuardado, onCerrar }: Props) {
    const esEdicion = empleado !== null;

    const [form, setForm] = useState({
        nombre: empleado?.nombre ?? "",
        apellidos: empleado?.apellidos ?? "",
        turno: empleado?.turno ?? "",
        id_zona: empleado?.id_zona ? String(empleado.id_zona) : ""
    });
    const [zonas, setZonas] = useState<Zona[]>([]);
    const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({});
    const [errorGeneral, setErrorGeneral] = useState("");
    const [enviando, setEnviando] = useState(false);

    useEffect(() => {
        zonasService.getZonas().then(setZonas).catch(() => setZonas([]));
    }, []);

    const cambiar = (campo: Campo, valor: string) => {
        setForm((f) => ({ ...f, [campo]: valor }));
        if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }));
    };

    const validar = (): boolean => {
        const nuevos: Partial<Record<Campo, string>> = {};
        for (const { campo, etiqueta, max } of CAMPOS) {
            const valor = form[campo].trim();
            if (!valor) nuevos[campo] = `${etiqueta} es obligatorio`;
            else if (valor.length > max) nuevos[campo] = `Máximo ${max} caracteres`;
        }
        if (!form.id_zona) nuevos.id_zona = "Elige la zona";
        setErrores(nuevos);
        return Object.keys(nuevos).length === 0;
    };

    const guardar = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setErrorGeneral("");
        if (!validar()) return;

        const datos: EmpleadoForm = {
            nombre: form.nombre,
            apellidos: form.apellidos,
            turno: form.turno,
            id_zona: Number(form.id_zona)
        };

        setEnviando(true);
        try {
            if (esEdicion) {
                await empleadosService.actualizarEmpleado(empleado.id_empleado, datos);
                onGuardado("Empleado actualizado correctamente");
            } else {
                await empleadosService.crearEmpleado(datos);
                onGuardado("Empleado registrado correctamente");
            }
        } catch (err) {
            setErrorGeneral(mensajeError(err));
            setEnviando(false);
        }
    };

    const zonaNueva = zonas.find((z) => String(z.id_zona) === form.id_zona);
    const cambioDeZona =
        esEdicion && empleado.tiene_usuario && form.id_zona !== "" && String(empleado.id_zona ?? "") !== form.id_zona;

    return (
        <Modal
            titulo={esEdicion ? "Editar empleado" : "Nuevo empleado"}
            subtitulo={
                esEdicion
                    ? `${empleado.nombre} ${empleado.apellidos}`
                    : "Captura los datos del nuevo integrante del personal"
            }
            onCerrar={onCerrar}
            bloqueado={enviando}
            pie={
                <>
                    <button type="button" className="boton boton--claro" onClick={onCerrar} disabled={enviando}>
                        Cancelar
                    </button>
                    <button type="submit" form="form-empleado" className="boton boton--primario" disabled={enviando}>
                        {enviando ? <span className="spinner spinner--chico" /> : esEdicion ? "Guardar cambios" : "Registrar"}
                    </button>
                </>
            }
        >
            {errorGeneral && <div className="alerta alerta--error">{errorGeneral}</div>}

            <form id="form-empleado" className="formulario" onSubmit={guardar} noValidate>
                {CAMPOS.map(({ campo, etiqueta, max, placeholder }, i) => (
                    <label key={campo} className={`campo ${errores[campo] ? "campo--error" : ""}`}>
                        <span>
                            {etiqueta} <em className="campo__requerido">*</em>
                        </span>
                        <input
                            type="text"
                            value={form[campo]}
                            onChange={(e) => cambiar(campo, e.target.value)}
                            maxLength={max}
                            placeholder={placeholder}
                            list={campo === "turno" ? "sugerencias-turno" : undefined}
                            autoFocus={i === 0}
                            disabled={enviando}
                            autoComplete="off"
                        />
                        {campo === "turno" && (
                            <datalist id="sugerencias-turno">
                                {turnos.map((v) => (
                                    <option key={v} value={v} />
                                ))}
                            </datalist>
                        )}
                        {errores[campo] && <small className="campo__mensaje">{errores[campo]}</small>}
                    </label>
                ))}

                <label className={`campo ${errores.id_zona ? "campo--error" : ""}`}>
                    <span>
                        Zona <em className="campo__requerido">*</em>
                    </span>
                    <select value={form.id_zona} onChange={(e) => cambiar("id_zona", e.target.value)} disabled={enviando}>
                        <option value="">Selecciona…</option>
                        {zonas.map((z) => (
                            <option key={z.id_zona} value={z.id_zona}>
                                {nombreZona(z.nombre)}
                            </option>
                        ))}
                    </select>
                    {errores.id_zona && <small className="campo__mensaje">{errores.id_zona}</small>}
                </label>
            </form>

            {esEdicion && empleado.tiene_usuario && (
                <p className="formulario__nota">
                    Tiene la cuenta <strong>{empleado.usuario}</strong>. El nombre que cambies aquí es el que
                    se mostrará en el sistema al iniciar sesión.
                </p>
            )}
            {cambioDeZona && (
                <p className="modal__advertencia">
                    Al cambiar la zona, la cuenta <strong>{empleado.usuario}</strong> dejará de ver lo de{" "}
                    {nombreZona(empleado.nombre_zona)} y verá lo de {nombreZona(zonaNueva?.nombre)}.
                </p>
            )}
        </Modal>
    );
}
