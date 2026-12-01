import { defineConfig } from 'vite';

// Configuración de servidor en un puerto distinto al 5173 por defecto de Vite.
export default defineConfig({
  server: {
    port: 5675,
    strictPort: true,
  },
  preview: {
    port: 4175,
    strictPort: true,
  },
});
