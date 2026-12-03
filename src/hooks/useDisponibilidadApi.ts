import { useEffect, useState } from "react";
import { comprobarDisponibilidad } from "../api/axios";

type Disponibilidad = "verificando" | "disponible" | "no_disponible";
const INTERVALO_MS = 15_000;

// Solo observa disponibilidad; no modifica datos ni renueva la sesión.
export function useDisponibilidadApi() {
    const [estado, setEstado] = useState<Disponibilidad>("verificando");

    useEffect(() => {
        let activo = true;
        let consulta: AbortController | null = null;
        const verificar = async () => {
            if (!activo || consulta) return;
            if (!navigator.onLine) {
                setEstado("no_disponible");
                return;
            }
            const controlador = new AbortController();
            consulta = controlador;
            try {
                const disponible = await comprobarDisponibilidad(controlador.signal);
                if (activo && !controlador.signal.aborted) setEstado(disponible ? "disponible" : "no_disponible");
            } catch {
                if (activo && !controlador.signal.aborted) setEstado("no_disponible");
            } finally {
                if (consulta === controlador) consulta = null;
            }
        };
        const alDesconectar = () => {
            consulta?.abort();
            consulta = null;
            setEstado("no_disponible");
        };
        const alConectar = () => { void verificar(); };
        void verificar();
        const intervalo = window.setInterval(alConectar, INTERVALO_MS);
        window.addEventListener("online", alConectar);
        window.addEventListener("offline", alDesconectar);
        window.addEventListener("focus", alConectar);
        return () => {
            activo = false;
            consulta?.abort();
            window.clearInterval(intervalo);
            window.removeEventListener("online", alConectar);
            window.removeEventListener("offline", alDesconectar);
            window.removeEventListener("focus", alConectar);
        };
    }, []);

    return estado;
}
