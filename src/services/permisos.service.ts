import api from "../api/axios";
import type { AsignacionUsuario, CatalogoPermisos, DatosAsignacion, MisPermisos } from "../types/permisos";

// ============================================================================
// PERMISOS POR USUARIO · endpoints
// ============================================================================
//   GET /permisos/mios            lo que puede el usuario de la sesión
//   GET /permisos/catalogo        módulos, zonas, cámaras y usuarios (admin)
//   GET /permisos/usuarios/:id    asignaciones de un usuario (admin)
//   PUT /permisos/usuarios/:id    guardar asignaciones (admin)
// ============================================================================

const BASE = "/permisos";

export const getMios = async () => (await api.get<MisPermisos>(`${BASE}/mios`)).data;

export const getCatalogo = async () => (await api.get<CatalogoPermisos>(`${BASE}/catalogo`)).data;

export const getUsuario = async (id_usuario: number) => (await api.get<AsignacionUsuario>(`${BASE}/usuarios/${id_usuario}`)).data;

export const guardar = async (id_usuario: number, datos: DatosAsignacion) =>
    (await api.put<{ mensaje: string; avisos?: string[] }>(`${BASE}/usuarios/${id_usuario}`, datos)).data;
