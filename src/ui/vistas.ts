import { generarQrSvg } from '../domain/qrCodigo';
import {
  construirRastreoPublico,
  estaEnvioRetrasado,
  filtrarEnviosOperador,
  generarReporteEnvios,
} from '../domain/reportesYReglas';
import {
  DatosNuevoEnvio,
  EnviosStore,
  OFICINAS_ORIENTE,
} from '../store/enviosStore';
import {
  DesgloseTarifa,
  Envio,
  EstadoEnvio,
  FiltrosOperador,
  TipoServicio,
} from '../types/envios';

export type NombreVista = 'cotizar' | 'operador' | 'rastreo';

const TODOS_LOS_ESTADOS: ReadonlyArray<EstadoEnvio> = [
  'Registrado',
  'En almacén',
  'En tránsito',
  'En reparto',
  'Entregado',
  'Devuelto',
  'Cancelado',
];

const SIGUIENTE_ESTADO_MAP: Partial<Record<EstadoEnvio, EstadoEnvio>> = {
  Registrado: 'En almacén',
  'En almacén': 'En tránsito',
  'En tránsito': 'En reparto',
  'En reparto': 'Entregado',
};

/**
 * Mantiene el estado de filtros en memoria al recargar la vista del operador.
 */
let filtrosOperadorActuales: FiltrosOperador = {
  busqueda: '',
  estado: 'todos',
  oficina: 'todas',
  fechaDesde: '',
  fechaHasta: '',
};

let periodoReporteActual: { inicio: string; fin: string } = {
  inicio: '',
  fin: '',
};

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function leerFormularioEnvio(
  form: HTMLFormElement,
  zonaPorDefectoId: string
): DatosNuevoEnvio {
  const fd = new FormData(form);
  return {
    remitente: String(fd.get('remitente') ?? ''),
    destinatario: String(fd.get('destinatario') ?? ''),
    oficinaOrigen: String(fd.get('oficinaOrigen') ?? OFICINAS_ORIENTE[0]),
    zonaId: String(fd.get('zonaId') ?? zonaPorDefectoId),
    servicio: (fd.get('servicio') as TipoServicio) || 'estandar',
    pesoRealKg: Number(fd.get('pesoRealKg')),
    dimensiones: {
      largo: Number(fd.get('largo')),
      ancho: Number(fd.get('ancho')),
      alto: Number(fd.get('alto')),
    },
    valorDeclarado: Number(fd.get('valorDeclarado') ?? 0),
    incluirSeguro: fd.get('incluirSeguro') === 'on',
  };
}

function renderDesgloseHtml(desglose: DesgloseTarifa, titulo: string): string {
  return `
    <div class="alerta desglose-box">
      <p><strong>${escaparHtml(titulo)}</strong></p>
      <ul class="desglose-lista">
        <li><span>Peso real:</span> <strong>${desglose.pesoRealKg.toFixed(2)} kg</strong></li>
        <li><span>Peso volumétrico (L×A×H ÷ 5000):</span> <strong>${desglose.pesoVolumetricoKg.toFixed(2)} kg</strong></li>
        <li><span>Peso cobrado (mayor):</span> <strong>${desglose.pesoCobradoKg.toFixed(2)} kg</strong></li>
        <li><span>Tarifa base de la zona:</span> <strong>$${desglose.tarifaBase.toFixed(2)}</strong></li>
        <li><span>Costo por peso cobrado:</span> <strong>$${desglose.costoPorPeso.toFixed(2)}</strong></li>
        <li><span>Subtotal base:</span> <strong>$${desglose.subtotalBase.toFixed(2)}</strong></li>
        <li><span>Recargo servicio exprés (40 %):</span> <strong>$${desglose.recargoExpres.toFixed(2)}</strong></li>
        <li><span>Seguro opcional (2 %):</span> <strong>$${desglose.costoSeguro.toFixed(2)}</strong></li>
        <li class="desglose-total"><span>Total a pagar:</span> <strong>$${desglose.total.toFixed(2)}</strong></li>
      </ul>
    </div>
  `;
}

function renderComprobanteContenido(
  envio: Envio,
  desglose?: DesgloseTarifa,
  permitirCerrar = false
): string {
  const qrSvg = generarQrSvg(envio.codigoRastreo, 148);
  const detalleTarifaHtml = desglose
    ? `
      <li><span>Peso cobrado:</span> <strong>${desglose.pesoCobradoKg.toFixed(2)} kg</strong></li>
      <li><span>Tarifa base + peso:</span> <strong>$${desglose.subtotalBase.toFixed(2)}</strong></li>
      <li><span>Recargo exprés:</span> <strong>$${desglose.recargoExpres.toFixed(2)}</strong></li>
      <li><span>Seguro (2 %):</span> <strong>$${desglose.costoSeguro.toFixed(2)}</strong></li>
    `
    : `
      <li><span>Valor declarado:</span> <strong>$${envio.valorDeclarado.toFixed(2)}</strong></li>
      <li><span>Seguro opcional:</span> <strong>${envio.incluirSeguro ? 'Incluido (2 %)' : 'No'}</strong></li>
    `;

  return `
    <div class="cabecera-seccion">
      <div>
        <h2>Comprobante de Envío</h2>
        <p class="subtexto">Envíos Oriente · Presenta o escanea este código QR para rastrear el paquete.</p>
      </div>
      <div class="acciones acciones-alineadas no-imprimir">
        <button type="button" class="btn btn-sm" data-comprobante-accion="imprimir">Imprimir comprobante</button>
        ${
          permitirCerrar
            ? '<button type="button" class="btn btn-secundario btn-sm" data-comprobante-accion="cerrar">Cerrar</button>'
            : ''
        }
      </div>
    </div>

    <div class="comprobante-cuerpo">
      <div class="comprobante-qr">
        ${qrSvg}
        <p class="comprobante-codigo">${escaparHtml(envio.codigoRastreo)}</p>
      </div>
      <div class="comprobante-datos">
        <ul class="desglose-lista">
          <li><span>Fecha de registro:</span> <strong>${escaparHtml(new Date(envio.creadoEnIso).toLocaleString())}</strong></li>
          <li><span>Oficina de origen:</span> <strong>${escaparHtml(envio.oficinaOrigen)}</strong></li>
          <li><span>Zona de destino:</span> <strong>${escaparHtml(envio.zonaDestino)}</strong></li>
          <li><span>Servicio:</span> <strong>${envio.servicio === 'expres' ? 'Exprés (hasta 2 días)' : 'Estándar (hasta 5 días)'}</strong></li>
          <li><span>Remitente:</span> <strong>${escaparHtml(envio.remitente)}</strong></li>
          <li><span>Destinatario:</span> <strong>${escaparHtml(envio.destinatario)}</strong></li>
          <li><span>Estado actual:</span> <strong>${escaparHtml(envio.estadoActual)}</strong></li>
          ${detalleTarifaHtml}
          <li class="desglose-total"><span>Total cobrado:</span> <strong>$${envio.totalTarifa.toFixed(2)}</strong></li>
        </ul>
      </div>
    </div>
  `;
}

function enlazarBotonesComprobante(seccion: HTMLElement): void {
  seccion
    .querySelector('[data-comprobante-accion="imprimir"]')
    ?.addEventListener('click', () => {
      window.print();
    });

  seccion
    .querySelector('[data-comprobante-accion="cerrar"]')
    ?.addEventListener('click', () => {
      seccion.hidden = true;
      seccion.innerHTML = '';
    });
}

export function renderizarVista(
  contenedor: HTMLElement,
  vista: NombreVista,
  store: EnviosStore
): void {
  if (vista === 'cotizar') {
    renderCotizarYEnviar(contenedor, store);
  } else if (vista === 'operador') {
    renderPanelOperador(contenedor, store);
  } else {
    renderRastreo(contenedor, store);
  }
}

function renderCotizarYEnviar(contenedor: HTMLElement, store: EnviosStore): void {
  const zonas = store.listarZonas();
  const opcionesZona = zonas
    .map(
      (z) =>
        `<option value="${escaparHtml(z.id)}">${escaparHtml(z.nombre)} (Base $${z.tarifaBase.toFixed(2)} + $${z.precioPorKg.toFixed(2)}/kg)</option>`
    )
    .join('');

  const opcionesOficina = OFICINAS_ORIENTE.map(
    (oficina) => `<option value="${escaparHtml(oficina)}">${escaparHtml(oficina)}</option>`
  ).join('');

  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Cotizar y Registrar Envío</h2>
      <p class="subtexto">Calcula el peso cobrado, muestra el desglose completo antes de confirmar y genera un código único con dígito verificador y QR imprimible.</p>
      <form id="form-envio">
        <div class="grid-form">
          <label>Remitente
            <input name="remitente" placeholder="Ej: Ana Rojas" required />
          </label>
          <label>Destinatario
            <input name="destinatario" placeholder="Ej: Luis Marcano" required />
          </label>
          <label>Oficina de origen
            <select name="oficinaOrigen" required>${opcionesOficina}</select>
          </label>
          <label>Zona de destino
            <select name="zonaId" required>${opcionesZona}</select>
          </label>
          <label>Tipo de servicio
            <select name="servicio">
              <option value="estandar">Estándar (plazo 5 días)</option>
              <option value="expres">Exprés (plazo 2 días, +40 %)</option>
            </select>
          </label>
          <label>Peso real (kg)
            <input name="pesoRealKg" type="number" step="0.01" min="0.01" value="2" required />
          </label>
          <label>Largo (cm)
            <input name="largo" type="number" step="0.1" min="0.1" value="30" required />
          </label>
          <label>Ancho (cm)
            <input name="ancho" type="number" step="0.1" min="0.1" value="20" required />
          </label>
          <label>Alto (cm)
            <input name="alto" type="number" step="0.1" min="0.1" value="15" required />
          </label>
          <label>Valor declarado ($)
            <input name="valorDeclarado" type="number" min="0" step="0.01" value="50" required />
          </label>
          <label class="check-inline">
            <input name="incluirSeguro" type="checkbox" /> Seguro opcional (2 % del valor declarado)
          </label>
        </div>
        <div class="acciones">
          <button type="button" id="btn-cotizar" class="btn btn-secundario">Calcular tarifa (desglose)</button>
          <button type="submit" class="btn">Confirmar y registrar envío</button>
        </div>
      </form>
      <div id="mensaje-cotizador" aria-live="polite"></div>
    </section>

    <section id="comprobante-cotizador" class="tarjeta tarjeta-comprobante" hidden></section>
  `;

  const form = contenedor.querySelector<HTMLFormElement>('#form-envio');
  const btnCotizar = contenedor.querySelector<HTMLButtonElement>('#btn-cotizar');
  const msgCotizador = contenedor.querySelector<HTMLDivElement>('#mensaje-cotizador');
  const secComprobante = contenedor.querySelector<HTMLElement>('#comprobante-cotizador');
  const zonaDefaultId = zonas[0]?.id ?? '';

  btnCotizar?.addEventListener('click', () => {
    if (!form || !msgCotizador) return;
    try {
      const datos = leerFormularioEnvio(form, zonaDefaultId);
      const { zona, desglose } = store.cotizar(datos);
      msgCotizador.innerHTML = renderDesgloseHtml(
        desglose,
        `Cotización para ${zona.nombre} (${datos.servicio === 'expres' ? 'Exprés' : 'Estándar'})`
      );
    } catch (err) {
      msgCotizador.innerHTML = `<div class="alerta error">${escaparHtml((err as Error).message)}</div>`;
    }
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!msgCotizador || !secComprobante) return;
    try {
      const datos = leerFormularioEnvio(form, zonaDefaultId);
      const { desglose } = store.cotizar(datos);
      const creado = store.crearEnvio(datos);
      msgCotizador.innerHTML = `
        <div class="alerta">
          <p><strong>Envío registrado correctamente.</strong></p>
          <p>Código de rastreo asignado: <strong class="codigo-destacado">${escaparHtml(creado.codigoRastreo)}</strong></p>
        </div>
        ${renderDesgloseHtml(desglose, 'Desglose cobrado al confirmar')}
      `;
      secComprobante.innerHTML = renderComprobanteContenido(creado, desglose, false);
      secComprobante.hidden = false;
      enlazarBotonesComprobante(secComprobante);
      form.reset();
    } catch (err) {
      msgCotizador.innerHTML = `<div class="alerta error">${escaparHtml((err as Error).message)}</div>`;
    }
  });
}

function renderFilaEnvioOperador(envio: Envio, ahoraIso: string): string {
  const retrasado = estaEnvioRetrasado(envio, ahoraIso);
  const siguienteEstado = SIGUIENTE_ESTADO_MAP[envio.estadoActual];
  const puedeCancelar =
    envio.estadoActual === 'Registrado' || envio.estadoActual === 'En almacén';

  const historialHtml = envio.historial
    .map(
      (h) =>
        `<li><strong>${escaparHtml(h.estado)}</strong> — ${escaparHtml(new Date(h.fechaHoraIso).toLocaleString())}${h.nota ? `: ${escaparHtml(h.nota)}` : ''}</li>`
    )
    .join('');

  return `
    <tr data-envio-id="${escaparHtml(envio.id)}">
      <td>
        <strong>${escaparHtml(envio.codigoRastreo)}</strong><br />
        <small>${escaparHtml(new Date(envio.creadoEnIso).toLocaleDateString())}</small>
      </td>
      <td>
        ${escaparHtml(envio.remitente)} → ${escaparHtml(envio.destinatario)}<br />
        <small>Origen: ${escaparHtml(envio.oficinaOrigen)} · Zona: ${escaparHtml(envio.zonaDestino)}</small>
        <details class="historial-inline">
          <summary>Historial (${envio.historial.length})</summary>
          <ul>${historialHtml}</ul>
        </details>
      </td>
      <td>${envio.servicio === 'expres' ? 'Exprés' : 'Estándar'}</td>
      <td>$${envio.totalTarifa.toFixed(2)}</td>
      <td>
        <span class="badge ${retrasado ? 'retrasado' : ''}">
          ${escaparHtml(envio.estadoActual)}${retrasado ? ' · Retrasado' : ''}
        </span>
      </td>
      <td>
        <div class="acciones-operador">
          ${
            siguienteEstado || puedeCancelar || envio.estadoActual === 'En reparto'
              ? `<input
                  type="text"
                  class="input-nota"
                  data-nota-id="${escaparHtml(envio.id)}"
                  placeholder="Nota opcional para el historial..."
                  aria-label="Nota opcional para ${escaparHtml(envio.codigoRastreo)}"
                />`
              : '<small class="estado-final-txt">Estado final (sin cambios)</small>'
          }
          <div class="botones-fila">
            ${
              siguienteEstado
                ? `<button type="button" class="btn btn-sm" data-accion="avanzar" data-id="${escaparHtml(envio.id)}" data-estado="${escaparHtml(siguienteEstado)}">Pasar a ${escaparHtml(siguienteEstado)}</button>`
                : ''
            }
            ${
              envio.estadoActual === 'En reparto'
                ? `<button type="button" class="btn btn-secundario btn-sm" data-accion="fallido" data-id="${escaparHtml(envio.id)}">Intento fallido (${envio.intentosFallidos}/3)</button>`
                : ''
            }
            ${
              puedeCancelar
                ? `<button type="button" class="btn btn-peligro btn-sm" data-accion="cancelar" data-id="${escaparHtml(envio.id)}">Cancelar</button>`
                : ''
            }
            <button type="button" class="btn btn-neutro btn-sm" data-accion="comprobante" data-id="${escaparHtml(envio.id)}">Comprobante QR</button>
          </div>
        </div>
      </td>
    </tr>
  `;
}

function renderPanelOperador(contenedor: HTMLElement, store: EnviosStore): void {
  const ahoraIso = new Date().toISOString();
  const todosEnvios = store.listar();
  const enviosFiltrados = filtrarEnviosOperador(todosEnvios, filtrosOperadorActuales);

  const fechaInicioIso = periodoReporteActual.inicio
    ? new Date(`${periodoReporteActual.inicio}T00:00:00`).toISOString()
    : '2000-01-01T00:00:00.000Z';
  const fechaFinIso = periodoReporteActual.fin
    ? new Date(`${periodoReporteActual.fin}T23:59:59.999`).toISOString()
    : '2100-01-01T00:00:00.000Z';

  const reporte = generarReporteEnvios(
    todosEnvios,
    fechaInicioIso,
    fechaFinIso,
    ahoraIso
  );

  const opcionesEstado = TODOS_LOS_ESTADOS.map(
    (est) =>
      `<option value="${escaparHtml(est)}" ${filtrosOperadorActuales.estado === est ? 'selected' : ''}>${escaparHtml(est)}</option>`
  ).join('');

  const opcionesOficina = OFICINAS_ORIENTE.map(
    (oficina) =>
      `<option value="${escaparHtml(oficina)}" ${filtrosOperadorActuales.oficina === oficina ? 'selected' : ''}>${escaparHtml(oficina)}</option>`
  ).join('');

  const filasEnvios = enviosFiltrados
    .map((envio) => renderFilaEnvioOperador(envio, ahoraIso))
    .join('');

  const filasEstado = Object.entries(reporte.porEstado)
    .map(([estado, total]) => `<tr><td>${escaparHtml(estado)}</td><td>${total}</td></tr>`)
    .join('');

  const filasZonas = store
    .listarZonas()
    .map(
      (z) => `
      <tr data-zona-id="${escaparHtml(z.id)}">
        <td><input type="text" class="zona-nombre" value="${escaparHtml(z.nombre)}" aria-label="Nombre zona ${escaparHtml(z.nombre)}" /></td>
        <td><input type="number" step="0.01" min="0" class="zona-base" value="${z.tarifaBase}" aria-label="Tarifa base ${escaparHtml(z.nombre)}" /></td>
        <td><input type="number" step="0.01" min="0" class="zona-kg" value="${z.precioPorKg}" aria-label="Precio por kg ${escaparHtml(z.nombre)}" /></td>
        <td class="acciones-zona">
          <button type="button" class="btn btn-sm" data-zona-accion="guardar" data-zona-id="${escaparHtml(z.id)}">Guardar</button>
          <button type="button" class="btn btn-peligro btn-sm" data-zona-accion="eliminar" data-zona-id="${escaparHtml(z.id)}">Eliminar</button>
        </td>
      </tr>
    `
    )
    .join('');

  contenedor.innerHTML = `
    <section id="comprobante-operador" class="tarjeta tarjeta-comprobante" hidden></section>

    <section class="tarjeta">
      <div class="cabecera-seccion">
        <div>
          <h2>Panel del Operador</h2>
          <p class="subtexto">Busca envíos, filtra por estado, oficina o fecha, actualiza el historial con nota opcional o imprime el comprobante QR.</p>
        </div>
        <button type="button" id="btn-reset-demo" class="btn btn-secundario btn-sm">Restablecer datos demo</button>
      </div>

      <form id="form-filtros-operador" class="grid-form">
        <label>Buscar (código, cliente o zona)
          <input name="busqueda" value="${escaparHtml(filtrosOperadorActuales.busqueda ?? '')}" placeholder="Ej: POR-, Ana, Porlamar..." />
        </label>
        <label>Estado
          <select name="estado">
            <option value="todos">Todos los estados</option>
            ${opcionesEstado}
          </select>
        </label>
        <label>Oficina de origen
          <select name="oficina">
            <option value="todas">Todas las oficinas</option>
            ${opcionesOficina}
          </select>
        </label>
        <label>Fecha desde
          <input name="fechaDesde" type="date" value="${escaparHtml(filtrosOperadorActuales.fechaDesde ?? '')}" />
        </label>
        <label>Fecha hasta
          <input name="fechaHasta" type="date" value="${escaparHtml(filtrosOperadorActuales.fechaHasta ?? '')}" />
        </label>
        <div class="acciones acciones-alineadas">
          <button type="submit" class="btn btn-sm">Aplicar filtros</button>
          <button type="button" id="btn-limpiar-filtros" class="btn btn-secundario btn-sm">Limpiar</button>
        </div>
      </form>

      <div id="mensaje-operador" aria-live="polite"></div>
      <p class="contador-resultados">Mostrando <strong>${enviosFiltrados.length}</strong> de <strong>${todosEnvios.length}</strong> envíos.</p>

      <table>
        <thead>
          <tr>
            <th>Código / Fecha</th>
            <th>Ruta, Clientes e Historial</th>
            <th>Servicio</th>
            <th>Total</th>
            <th>Estado</th>
            <th>Acciones y nota opcional</th>
          </tr>
        </thead>
        <tbody>
          ${filasEnvios || '<tr><td colspan="6">No hay envíos que coincidan con los filtros aplicados.</td></tr>'}
        </tbody>
      </table>
    </section>

    <section class="tarjeta">
      <h2>Reporte Operativo del Período</h2>
      <form id="form-reporte-periodo" class="grid-form">
        <label>Período desde
          <input name="reporteInicio" type="date" value="${escaparHtml(periodoReporteActual.inicio)}" />
        </label>
        <label>Período hasta
          <input name="reporteFin" type="date" value="${escaparHtml(periodoReporteActual.fin)}" />
        </label>
        <div class="acciones acciones-alineadas">
          <button type="submit" class="btn btn-sm">Calcular período</button>
          <button type="button" id="btn-reporte-todo" class="btn btn-secundario btn-sm">Todo el historial</button>
        </div>
      </form>

      <div class="kpis">
        <div class="kpi"><span>Envíos del período</span><strong>${reporte.totalEnvios}</strong></div>
        <div class="kpi"><span>Ingresos del período</span><strong>$${reporte.ingresosPeriodo.toFixed(2)}</strong></div>
        <div class="kpi"><span>Envíos retrasados</span><strong>${reporte.enviosRetrasados}</strong></div>
        <div class="kpi">
          <span>Tiempo promedio entrega</span>
          <strong>${reporte.tiempoPromedioEntregaHoras !== null ? `${reporte.tiempoPromedioEntregaHoras} h` : 'N/D'}</strong>
        </div>
      </div>

      <table>
        <thead>
          <tr><th>Estado</th><th>Cantidad</th></tr>
        </thead>
        <tbody>${filasEstado}</tbody>
      </table>
    </section>

    <section class="tarjeta">
      <div class="cabecera-seccion">
        <div>
          <h2>Configuración de Zonas y Tarifas</h2>
          <p class="subtexto">Modifica la tarifa base o el precio por kilo de las zonas existentes o añade nuevas zonas de destino.</p>
        </div>
        <button type="button" id="btn-reset-zonas" class="btn btn-secundario btn-sm">Restablecer zonas base</button>
      </div>

      <div id="mensaje-zonas" aria-live="polite"></div>

      <table>
        <thead>
          <tr>
            <th>Nombre de zona</th>
            <th>Tarifa base ($)</th>
            <th>Precio por kg ($)</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>${filasZonas}</tbody>
      </table>

      <form id="form-nueva-zona" class="grid-form">
        <label>Nueva zona
          <input name="nombre" placeholder="Ej: Isla de Coche" required />
        </label>
        <label>Tarifa base ($)
          <input name="tarifaBase" type="number" step="0.01" min="0" value="14" required />
        </label>
        <label>Precio por kg ($)
          <input name="precioPorKg" type="number" step="0.01" min="0" value="3.00" required />
        </label>
        <div class="acciones acciones-alineadas">
          <button type="submit" class="btn btn-sm">Agregar zona</button>
        </div>
      </form>
    </section>
  `;

  enlazarEventosOperador(contenedor, store);
}

function enlazarEventosOperador(contenedor: HTMLElement, store: EnviosStore): void {
  const msgOperador = contenedor.querySelector<HTMLDivElement>('#mensaje-operador');
  const msgZonas = contenedor.querySelector<HTMLDivElement>('#mensaje-zonas');
  const secComprobante = contenedor.querySelector<HTMLElement>('#comprobante-operador');

  const formFiltros = contenedor.querySelector<HTMLFormElement>('#form-filtros-operador');
  formFiltros?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(formFiltros);
    filtrosOperadorActuales = {
      busqueda: String(fd.get('busqueda') ?? ''),
      estado: (fd.get('estado') as EstadoEnvio | 'todos') || 'todos',
      oficina: String(fd.get('oficina') ?? 'todas'),
      fechaDesde: String(fd.get('fechaDesde') ?? ''),
      fechaHasta: String(fd.get('fechaHasta') ?? ''),
    };
    renderPanelOperador(contenedor, store);
  });

  contenedor.querySelector('#btn-limpiar-filtros')?.addEventListener('click', () => {
    filtrosOperadorActuales = {
      busqueda: '',
      estado: 'todos',
      oficina: 'todas',
      fechaDesde: '',
      fechaHasta: '',
    };
    renderPanelOperador(contenedor, store);
  });

  contenedor.querySelector('#btn-reset-demo')?.addEventListener('click', () => {
    store.restablecerDatosDemo();
    renderPanelOperador(contenedor, store);
  });

  const formReporte = contenedor.querySelector<HTMLFormElement>('#form-reporte-periodo');
  formReporte?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(formReporte);
    periodoReporteActual = {
      inicio: String(fd.get('reporteInicio') ?? ''),
      fin: String(fd.get('reporteFin') ?? ''),
    };
    renderPanelOperador(contenedor, store);
  });

  contenedor.querySelector('#btn-reporte-todo')?.addEventListener('click', () => {
    periodoReporteActual = { inicio: '', fin: '' };
    renderPanelOperador(contenedor, store);
  });

  contenedor.querySelectorAll<HTMLButtonElement>('button[data-accion]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const accion = btn.dataset.accion;
      if (!id || !accion) return;

      if (accion === 'comprobante') {
        const envio = store.listar().find((item) => item.id === id);
        if (envio && secComprobante) {
          secComprobante.innerHTML = renderComprobanteContenido(envio, undefined, true);
          secComprobante.hidden = false;
          enlazarBotonesComprobante(secComprobante);
          secComprobante.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }

      const inputNota = contenedor.querySelector<HTMLInputElement>(
        `input[data-nota-id="${CSS.escape(id)}"]`
      );
      const notaTexto = inputNota?.value.trim() || undefined;

      try {
        if (accion === 'avanzar' && btn.dataset.estado) {
          store.avanzar(id, btn.dataset.estado as EstadoEnvio, notaTexto);
        } else if (accion === 'fallido') {
          store.intentoFallido(id, notaTexto ?? 'Intento de entrega fallido en destino');
        } else if (accion === 'cancelar') {
          store.cancelar(id, notaTexto ?? 'Cancelado por el operador');
        }
        renderPanelOperador(contenedor, store);
      } catch (err) {
        if (msgOperador) {
          msgOperador.innerHTML = `<div class="alerta error">${escaparHtml((err as Error).message)}</div>`;
        }
      }
    });
  });

  contenedor.querySelectorAll<HTMLButtonElement>('button[data-zona-accion]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const zonaId = btn.dataset.zonaId;
      const accion = btn.dataset.zonaAccion;
      if (!zonaId || !accion) return;

      try {
        if (accion === 'guardar') {
          const fila = contenedor.querySelector<HTMLTableRowElement>(
            `tr[data-zona-id="${CSS.escape(zonaId)}"]`
          );
          const nombre =
            fila?.querySelector<HTMLInputElement>('.zona-nombre')?.value ?? '';
          const tarifaBase = Number(
            fila?.querySelector<HTMLInputElement>('.zona-base')?.value
          );
          const precioPorKg = Number(
            fila?.querySelector<HTMLInputElement>('.zona-kg')?.value
          );
          store.guardarZona({ id: zonaId, nombre, tarifaBase, precioPorKg });
        } else if (accion === 'eliminar') {
          store.eliminarZona(zonaId);
        }
        renderPanelOperador(contenedor, store);
      } catch (err) {
        if (msgZonas) {
          msgZonas.innerHTML = `<div class="alerta error">${escaparHtml((err as Error).message)}</div>`;
        }
      }
    });
  });

  const formNuevaZona = contenedor.querySelector<HTMLFormElement>('#form-nueva-zona');
  formNuevaZona?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(formNuevaZona);
    try {
      store.guardarZona({
        id: '',
        nombre: String(fd.get('nombre') ?? ''),
        tarifaBase: Number(fd.get('tarifaBase')),
        precioPorKg: Number(fd.get('precioPorKg')),
      });
      renderPanelOperador(contenedor, store);
    } catch (err) {
      if (msgZonas) {
        msgZonas.innerHTML = `<div class="alerta error">${escaparHtml((err as Error).message)}</div>`;
      }
    }
  });

  contenedor.querySelector('#btn-reset-zonas')?.addEventListener('click', () => {
    store.restablecerZonasPorDefecto();
    renderPanelOperador(contenedor, store);
  });
}

function renderRastreo(contenedor: HTMLElement, store: EnviosStore): void {
  const codigosEjemplo = store
    .listar()
    .slice(0, 3)
    .map((e) => `<code>${escaparHtml(e.codigoRastreo)}</code>`)
    .join(' · ');

  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Rastreo Público de Paquetes</h2>
      <p class="subtexto">Ingresa el código completo (formato <code>PRE-XXXXXXXX-D</code>). El sistema verifica el dígito de control antes de consultar y oculta datos personales.</p>
      ${codigosEjemplo ? `<p class="subtexto">Ejemplos disponibles: ${codigosEjemplo}</p>` : ''}
      <form id="form-rastreo" class="grid-form">
        <label>Código de rastreo
          <input name="codigo" placeholder="Ej: POR-24931749-9" required />
        </label>
        <div class="acciones acciones-alineadas">
          <button type="submit" class="btn">Consultar paquete</button>
        </div>
      </form>
      <div id="resultado-rastreo" aria-live="polite"></div>
    </section>
  `;

  const form = contenedor.querySelector<HTMLFormElement>('#form-rastreo');
  const resultado = contenedor.querySelector<HTMLDivElement>('#resultado-rastreo');

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!resultado) return;
    const codigo = String(new FormData(form).get('codigo') ?? '');

    if (!store.validarCodigo(codigo)) {
      resultado.innerHTML = `
        <div class="alerta error">
          El código ingresado es inválido o su dígito verificador no coincide (formato esperado: AAA-12345678-D). Verifica que no tenga errores de escritura.
        </div>
      `;
      return;
    }

    const envio = store.buscarPorCodigo(codigo);
    if (!envio) {
      resultado.innerHTML = `
        <div class="alerta error">
          El código tiene un dígito verificador válido, pero no se encontró ningún envío registrado con ese número.
        </div>
      `;
      return;
    }

    const resumen = construirRastreoPublico(envio, new Date().toISOString());
    const eventos = resumen.historial
      .map(
        (h) =>
          `<li><strong>${escaparHtml(h.estado)}</strong> — ${escaparHtml(new Date(h.fechaHoraIso).toLocaleString())}${h.nota ? ` · <em>${escaparHtml(h.nota)}</em>` : ''}</li>`
      )
      .join('');

    resultado.innerHTML = `
      <div class="alerta">
        <p><strong>Código:</strong> ${escaparHtml(resumen.codigoRastreo)}</p>
        <p><strong>Estado actual:</strong> ${escaparHtml(resumen.estadoActual)}${resumen.estaRetrasado ? ' <span class="badge retrasado">Retrasado</span>' : ''}</p>
        <p><strong>Ruta:</strong> ${escaparHtml(resumen.oficinaOrigen)} → ${escaparHtml(resumen.zonaDestino)} (${resumen.servicio === 'expres' ? 'Exprés' : 'Estándar'})</p>
        <p><strong>Clientes (protegido):</strong> ${escaparHtml(resumen.remitentePublico)} → ${escaparHtml(resumen.destinatarioPublico)}</p>
        <p class="timeline-titulo"><strong>Línea de tiempo completa:</strong></p>
        <ul class="timeline-lista">${eventos}</ul>
      </div>
    `;
  });
}
