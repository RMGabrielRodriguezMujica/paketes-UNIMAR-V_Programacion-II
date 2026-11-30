# Envíos Oriente — Gestión y Rastreo de Paquetes

Aplicación web desarrollada con **Vite**, **TypeScript** y **CSS nativo** para cotizar envíos, gestionar el ciclo de vida de paquetes, consultar el rastreo público y generar reportes operativos.

## Arquitectura del proyecto

* `src/types/`: Definiciones de tipos e interfaces del dominio (`envios.ts`).
* `src/domain/`: Reglas de negocio puras y probadas con pruebas unitarias:
  * `cotizador.ts`: Cálculo de peso volumétrico, peso cobrado, recargo por servicio exprés y seguro opcional.
  * `rastreoCodigo.ts`: Generación y validación de códigos de rastreo con dígito verificador.
  * `estadosEnvio.ts`: Control de transiciones de estado, cancelaciones e intentos fallidos de entrega.
  * `reportesYReglas.ts`: Detección de retrasos según tipo de servicio, enmascaramiento para rastreo público y reportes del período.
* `src/store/`: Persistencia y gestión del estado de envíos (`enviosStore.ts`).
* `src/ui/`: Renderizado de vistas (`vistas.ts`).
* `src/styles/`: Estilos de la aplicación (`main.css`).
* `src/tests/`: Pruebas unitarias con **Vitest** (`reglasNegocio.test.ts`).
* `src/main.ts`: Punto de entrada de la aplicación.

## Instalación y ejecución

1. Instalar dependencias:
   ```bash
   npm install