# Envíos Oriente — Gestión y Rastreo de Paquetes

Aplicación web desarrollada con **HTML semántico**, **CSS propio** y **TypeScript en modo `strict`** (empaquetada con **Vite** y probada con **Vitest**) para cotizar envíos con peso volumétrico, gestionar el ciclo de vida de paquetes desde un panel de operador con reportes y consultar el rastreo público mediante código con dígito verificador.

## Instalación y ejecución

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Iniciar el servidor de desarrollo (configurado en `http://localhost:5675` mediante `vite.config.ts`):
   ```bash
   npm run dev
   ```
3. Ejecutar las pruebas unitarias sobre las reglas del negocio:
   ```bash
   npm test
   ```
4. Verificar tipos en modo `strict` y compilar para producción:
   ```bash
   npm run build
   ```

## Arquitectura elegida (Arquitectura en Capas)

Se eligió una **arquitectura en capas** porque separa las reglas del negocio puras de la persistencia y de la interfaz DOM. Se descartó un enfoque monolítico en eventos del DOM (mezclaría cálculos y UI, impidiendo probar reglas aisladas) y una arquitectura con inyección de dependencias compleja (sobreingeniería para una SPA sin backend).

### Diagrama de capas y dependencias

```mermaid
flowchart TD
  UI["UI (src/ui/vistas.ts + index.html + src/styles/main.css)"] --> Store["Persistencia / Estado (src/store/enviosStore.ts)"]
  UI --> Domain["Dominio Puro (src/domain/*.ts)"]
  Store --> Domain
  UI --> Types["Tipos del Dominio (src/types/envios.ts)"]
  Store --> Types
  Domain --> Types
  Tests["Pruebas Unitarias (src/tests/reglasNegocio.test.ts)"] --> Domain
  Tests --> Types
```

### Estructura de carpetas

* `src/types/envios.ts`: Interfaces y uniones literales del dominio (`EstadoEnvio`, `TipoServicio`, `Envio`, `ZonaTarifaria`, `DesgloseTarifa`, `FiltrosOperador`, `ResumenReporteEnvios`, `RastreoPublicoResumen`).
* `src/domain/`: Reglas de negocio puras (sin acceso a `document` ni a `localStorage`):
  * `cotizador.ts`: Peso volumétrico (`L × A × H ÷ 5000`), peso cobrado, tarifa base + costo por kilo, recargo exprés (`40 %`) y seguro opcional (`2 %`).
  * `rastreoCodigo.ts`: Generación y validación de códigos de rastreo (`PRE-XXXXXXXX-D`) con dígito verificador.
  * `qrCodigo.ts`: Generador puro de códigos QR (ISO/IEC 18004 Versión 2-L, `25×25`) en matriz booleana y SVG vectorial sin dependencias externas.
  * `estadosEnvio.ts`: Transiciones secuenciales, cancelación condicionada, 3 intentos fallidos hacia `Devuelto` e inmutabilidad de estados finales.
  * `reportesYReglas.ts`: Detección de retrasos, enmascaramiento de nombres en rastreo público, filtrado de envíos del operador y reporte por período.
* `src/store/enviosStore.ts`: Único punto de acceso a `localStorage` (envíos, zonas tarifarias configurables y datos semilla).
* `src/ui/vistas.ts`: Renderizado de las tres vistas mínimas (*Nuevo envío y cotizador*, *Panel del operador y reporte* y *Rastreo público*).
* `src/styles/main.css`: Estilos nativos propios.
* `src/tests/reglasNegocio.test.ts`: Suite de 15 pruebas unitarias en Vitest.
* `src/main.ts`: Inicialización y navegación entre vistas.
* `vite.config.ts`: Configuración de puerto local personalizado (`5675` en desarrollo y `4175` en preview).

## Reto opcional implementado

* **Comprobante de envío imprimible con código QR:** Al registrar un envío o desde el botón *Comprobante QR* en el Panel del operador, se genera una guía imprimible con el QR del código de rastreo y estilos `@media print` que aíslan el comprobante al imprimir.

## Modelo de datos

* **`EstadoEnvio`**: Unión literal `'Registrado' | 'En almacén' | 'En tránsito' | 'En reparto' | 'Entregado' | 'Devuelto' | 'Cancelado'`.
* **`TipoServicio`**: Unión literal `'estandar' | 'expres'`.
* **`ZonaTarifaria`**: `{ id, nombre, tarifaBase, precioPorKg }` configurable desde la interfaz y persistida en `localStorage`.
* **`RegistroHistorial`**: `{ estado, fechaHoraIso, nota?, esIntentoFallido? }` almacenado como arreglo de solo lectura (`ReadonlyArray`), sin operaciones de edición ni borrado.
* **`Envio`**: Entidad principal con remitente, destinatario, oficina de origen, zona de destino, servicio, seguro, valor declarado, total cobrado, estado actual, contador de intentos fallidos, marcas de tiempo e historial inmutable.

## Decisiones tomadas donde el encargo era ambiguo

1. **Orden de aplicación del recargo exprés y el seguro:** El recargo del `40 %` por servicio exprés se aplica sobre el subtotal base (`tarifaBase + precioPorKg × pesoCobrado`), y el seguro opcional (`2 %` del valor declarado) se suma aparte para no cobrar recargo de transporte sobre el seguro. Si el cliente solicita incluir seguro, se exige que el valor declarado sea mayor que `$0`.
2. **Las tres oficinas de origen:** Se definieron tres sucursales fijas en el selector de origen (`Porlamar`, `Pampatar`, `Juan Griego`) y zonas de destino configurables de forma independiente para sus tarifas.
3. **Formato del código de rastreo y dígito verificador:** Se usa `PRE-XXXXXXXX-D` (3 letras de la oficina + 8 dígitos + 1 dígito verificador calculado con suma ponderada alterna 3-1 módulo 10). En el rastreo público se valida el dígito verificador antes de buscar en el almacén.
4. **Cálculo de retrasos:** Se compara la diferencia de tiempo transcurrido desde `creadoEnIso` contra `48` horas (`2` días) en servicio `expres` y `120` horas (`5` días) en servicio `estandar`. Los envíos en estados finales (`Entregado`, `Devuelto`, `Cancelado`) no se marcan como retrasados.
5. **Privacidad en rastreo público:** Solo se muestra la inicial del primer nombre seguida de `***` (ej. `A*** → L***`), ocultando apellidos completos y montos pagados.
6. **Ingresos del período en reportes:** Se excluyen los envíos en estado `Cancelado` del total de ingresos del período, pero sí se contabilizan en el desglose por estado.
