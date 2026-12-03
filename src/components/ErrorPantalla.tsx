import { Component } from "react";
import type { ReactNode } from "react";

interface Props { children: ReactNode }
interface State { error: boolean }

// Un fallo de carga de un módulo no deja toda la aplicación en blanco.
export default class ErrorPantalla extends Component<Props, State> {
    state: State = { error: false };

    static getDerivedStateFromError(): State {
        return { error: true };
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <section className="panel" role="alert" style={{ padding: 24 }}>
                <h2>No se pudo abrir el módulo</h2>
                <p>Comprueba la conexión. Si hay una nueva versión del sistema, recarga la página.</p>
                <p>Los cambios no guardados de esta pantalla podrían perderse.</p>
                <button type="button" className="boton boton--primario boton--auto" onClick={() => window.location.reload()}>
                    Recargar página
                </button>
            </section>
        );
    }
}
