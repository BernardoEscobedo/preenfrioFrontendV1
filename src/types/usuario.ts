// ============================================================================
// TIPOS · USUARIOS
// ============================================================================
// Reflejan lo que devuelve el backend (usuarios.model.js · SELECT_USUARIO).
//
// v4 · ACCESOS POR USUARIO
//   El rol es solo el PUESTO. Quién es administrador lo dice es_admin, y
//   las zonas, cámaras, módulos y acciones se asignan en el modal de
//   Permisos. Se retira la "zona de trabajo" (GET/POST /usuarios/zonatrabajo).
//
// ⚠️ Los conteos se pasan por Number() antes de comparar: el backend v4 los
// manda como entero (::INT), pero versiones anteriores los mandaban como texto.
// ============================================================================

export interface UsuarioCuenta {
    id_usuario: number;
    usuario: string;
    id_role: number;
    rol: string; // el puesto (no da permisos)
    estado: number; // 1 habilitada · 0 deshabilitada
    estado_texto: string;
    es_admin: boolean; // acceso a todo
    id_empleado: number;
    nombre_empleado: string;
    apellidos_empleado: string;
    empleado_estado: number; // 0 = el empleado está dado de baja
    turno: string;
    zona: string; // zona del empleado: solo informativa, no decide qué ve
    zonas_asignadas: number | string; // zonas activas asignadas en Permisos
    camaras_asignadas: number | string; // cámaras activas asignadas en Permisos
    alcance_total: boolean; // compatibilidad: igual a es_admin
}

export interface RolCatalogo {
    id_role: number;
    tipo: string;
}

/** GET /empleados/sinusuario · empleados activos que aún no tienen cuenta */
export interface EmpleadoLibre {
    id_empleado: number;
    nombre: string;
    apellidos: string;
    turno: string;
    zona: string;
}

/** GET /camaras/camaras */
export interface CamaraCatalogo {
    id_camara: number;
    nombre_camara: string;
    tipo_camara: number; // 1 preenfrío · 2 conservación
    ubicacion: string;
    estado: number;
}

export interface UsuarioAltaForm {
    usuario: string;
    password: string;
    id_empleado: number;
    id_role: number;
}

export interface UsuarioEdicionForm {
    usuario: string;
    id_empleado: number;
    id_role: number;
}
