import api from "../api/axios";

// ============================================================================
// ZONA DE TRABAJO
// ============================================================================
// Quien tiene más de una zona elige en el menú en cuál trabaja. Se guarda en
// el navegador y se manda en CADA petición como ?zona_activa=N; el backend
// (cargarAlcance) acota datos y cámaras a esa zona si es suya.
// Sin zona elegida = todas sus zonas.
//
// Se registra al importar este archivo (lo importa SelectorZona, que va en el
// menú), antes de la primera petición.
// ============================================================================

const CLAVE = "zona_activa";

export const leerZonaTrabajo = (): number | null => {
    const v = Number(localStorage.getItem(CLAVE));
    return Number.isInteger(v) && v > 0 ? v : null;
};

export const guardarZonaTrabajo = (id_zona: number | null) => {
    if (id_zona) localStorage.setItem(CLAVE, String(id_zona));
    else localStorage.removeItem(CLAVE);
};

let registrado = false;
if (!registrado) {
    registrado = true;
    api.interceptors.request.use((config) => {
        const zona = leerZonaTrabajo();
        if (zona) config.params = { ...(config.params ?? {}), zona_activa: zona };
        return config;
    });
}
