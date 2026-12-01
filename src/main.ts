// @ts-expect-error CSS imports are handled by the bundler.
import './styles/main.css';
import { EnviosStore } from './store/enviosStore';
import { NombreVista, renderizarVista } from './UI/vistas';

const app = document.querySelector<HTMLElement>('#app');
const tabs = document.querySelectorAll<HTMLButtonElement>('.tab');
const store = new EnviosStore();

let vistaActual: NombreVista = 'cotizar';

function actualizarVista(): void {
  if (!app) return;
  renderizarVista(app, vistaActual, store);
  tabs.forEach((btn) => {
    btn.classList.toggle('activa', btn.dataset.vista === vistaActual);
  });
}

tabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    const vista = btn.dataset.vista as NombreVista | undefined;
    if (vista) {
      vistaActual = vista;
      actualizarVista();
    }
  });
});

actualizarVista();
