import api from "../api/axios";
import type { Empleado, EmpleadoForm, RespuestaCambioEstado } from "../types/empleado";

// ============================================================================
// EMPLEADOS · endpoints
// ============================================================================
//   GET    /empleados/empleados                  listado (coordinador+)
//   POST   /empleados/registrarempleado          alta    (coordinador+)
//   PUT    /empleados/actualizarempleado/:id     edición (coordinador+)
//   PATCH  /bajas/empleados/:id                  baja        (solo admin)
//   PATCH  /bajas/empleados/:id/reactivar        reactivar   (solo admin)
//
// Ya no existe DELETE: la baja es lógica, exige motivo y queda en el
// historial. Dar de baja a un empleado deshabilita también su cuenta.
//
// ZONA: se manda como id_zona (catálogo zonas). El texto "zona" ya no
// existe en el formulario: antes se limpiaba con trim() y, al venir
// undefined, tronaba ANTES de enviar la petición ("No hay conexión").
// ============================================================================

/** Quita espacios de los extremos y los dobles del medio (tolera vacíos). */
const limpiar = (texto: unknown) => String(texto ?? "").trim().replace(/\s+/g, " ");

type FormConZona = EmpleadoForm & { id_zona?: number | string | null };

const normalizar = (datos: EmpleadoForm) => {
    const d = datos as FormConZona;
    return {
        nombre: limpiar(d.nombre),
        apellidos: limpiar(d.apellidos),
        turno: limpiar(d.turno),
        id_zona: d.id_zona === undefined || d.id_zona === null || d.id_zona === "" ? null : Number(d.id_zona)
    };
};

export const getEmpleados = async (): Promise<Empleado[]> => {
    const { data } = await api.get<Empleado[]>("/empleados/empleados");
    return Array.isArray(data) ? data : [];
};

export const crearEmpleado = async (datos: EmpleadoForm) => {
    const { data } = await api.post("/empleados/registrarempleado", normalizar(datos));
    return data;
};

export const actualizarEmpleado = async (id: number, datos: EmpleadoForm) => {
    const { data } = await api.put(`/empleados/actualizarempleado/${id}`, normalizar(datos));
    return data;
};

export const darDeBaja = async (id: number, motivo: string): Promise<RespuestaCambioEstado> => {
    const { data } = await api.patch<RespuestaCambioEstado>(`/bajas/empleados/${id}`, { motivo });
    return data;
};

// El motivo es opcional al reactivar
export const reactivar = async (id: number, motivo: string): Promise<RespuestaCambioEstado> => {
    const { data } = await api.patch<RespuestaCambioEstado>(`/bajas/empleados/${id}/reactivar`, motivo ? { motivo } : {});
    return data;
};
