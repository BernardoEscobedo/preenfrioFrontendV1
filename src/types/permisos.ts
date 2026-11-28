// ============================================================================
// TIPOS · PERMISOS POR USUARIO
// ============================================================================
// El acceso se asigna a mano por usuario (ya no sale del rol):
//   es_admin   acceso a todo
//   permisos   módulos y acciones (clave 'modulo.accion')
//   zonas      zonas en las que trabaja
//   camaras    cámaras en las que trabaja
// ============================================================================

export interface Permiso {
    id_permiso: number;
    clave: string;
    grupo: string;
    modulo: string;
    modulo_nombre: string;
    accion: string;
    nombre: string;
    orden: number;
}

export interface ZonaPermiso {
    id_zona: number;
    nombre: string;
}

export interface CamaraPermiso {
    id_camara: number;
    nombre_camara: string;
    tipo_camara: number;
    id_zona: number;
    zona: string;
}

export interface UsuarioResumen {
    id_usuario: number;
    usuario: string;
    es_admin: boolean;
    nombre: string;
    puesto: string;
}

export interface CatalogoPermisos {
    permisos: Permiso[];
    zonas: ZonaPermiso[];
    camaras: CamaraPermiso[];
    usuarios: UsuarioResumen[];
}

export interface AsignacionUsuario {
    id_usuario: number;
    usuario: string;
    estado: number;
    es_admin: boolean;
    nombre: string;
    puesto: string;
    permisos: number[];
    zonas: number[];
    camaras: number[];
}

export interface DatosAsignacion {
    es_admin: boolean;
    permisos: number[];
    zonas: number[];
    camaras: number[];
}

/** Lo que puede el usuario de la sesión (GET /permisos/mios) */
export interface MisPermisos {
    es_admin: boolean;
    permisos: string[];
    zonas: number[];
    /** Nombres de sus zonas (selector de zona de trabajo) */
    zonas_detalle?: ZonaPermiso[];
    camaras: number[];
}
