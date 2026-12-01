import {
  construirRastreoPublico,
  estaEnvioRetrasado,
  generarReporteEnvios,
} from '../domain/reportesYReglas';
import {
  DatosNuevoEnvio,
  EnviosStore,
  ZONAS_ORIENTE,
} from '../store/enviosStore';
import { EstadoEnvio, TipoServicio } from '../types/envios';

export type NombreVista = 'cotizar' | 'rastreo' | 'reportes';

function leerFormulario(form: HTMLFormElement): DatosNuevoEnvio {
  const fd = new FormData(form);
  return {
    remitente: String(fd.get('remitente') ?? ''),
    destinatario: String(fd.get('destinatario') ?? ''),
    oficinaOrigen: String(fd.get('oficinaOrigen') ?? 'Porlamar'),
    zonaId: String(fd.get('zonaId') ?? ZONAS_ORIENTE[0].id),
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

export function renderizarVista(
  contenedor: HTMLElement,
  vista: NombreVista,
  store: EnviosStore
): void {
  if (vista === 'cotizar') {
    renderCotizarYEnviar(contenedor, store);
  } else if (vista === 'rastreo') {
    renderRastreo(contenedor, store);
  } else {
    renderReportes(contenedor, store);
  }
}

function renderCotizarYEnviar(contenedor: HTMLElement, store: EnviosStore): void {
  const opcionesZona = ZONAS_ORIENTE.map(
    (z) => `<option value="${z.id}">${z.nombre} (Base $${z.tarifaBase} + $${z.precioPorKg}/kg)</option>`
  ).join('');

  const ahoraIso = new Date().toISOString();
  const filas = store
    .listar()
    .map((envio) => {
      const retrasado = estaEnvioRetrasado(envio, ahoraIso);
      const siguienteMap: Partial<Record<EstadoEnvio, EstadoEnvio>> = {
        Registrado: 'En almacén',
        'En almacén': 'En tránsito',
        'En tránsito': 'En reparto',
        'En reparto': 'Entregado',
      };
      const siguienteEstado = siguienteMap[envio.estadoActual];

      return `
        <tr>
          <td><strong>${envio.codigoRastreo}</strong></td>
          <td>${envio.remitente} → ${envio.destinatario}<br /><small>${envio.oficinaOrigen} a ${envio.zonaDestino}</small></td>
          <td>${envio.servicio}</td>
          <td>$${envio.totalTarifa.toFixed(2)}</td>
          <td>
            <span class="badge ${retrasado ? 'retrasado' : ''}">
              ${envio.estadoActual}${retrasado ? ' · Retrasado' : ''}
            </span>
          </td>
          <td>
            ${
              siguienteEstado
                ? `<button type="button" class="btn btn-sm" data-accion="avanzar" data-id="${envio.id}" data-estado="${siguienteEstado}">Pasar a ${siguienteEstado}</button>`
                : ''
            }
            ${
              envio.estadoActual === 'En reparto'
                ? `<button type="button" class="btn btn-secundario btn-sm" data-accion="fallido" data-id="${envio.id}">Fallo entrega (${envio.intentosFallidos}/3)</button>`
                : ''
            }
            ${
              envio.estadoActual === 'Registrado' || envio.estadoActual === 'En almacén'
                ? `<button type="button" class="btn btn-secundario btn-sm" data-accion="cancelar" data-id="${envio.id}">Cancelar</button>`
                : ''
            }
          </td>
        </tr>
      `;
    })
    .join('');

  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Cotizar y Registrar Envío</h2>
      <p class="subtexto">Calcula el peso cobrado, tarifa exprés/seguro y genera un código con dígito verificador.</p>
      <form id="form-envio">
        <div class="grid-form">
          <label>Remitente <input name="remitente" placeholder="Ej: Ana Rojas" required /></label>
          <label>Destinatario <input name="destinatario" placeholder="Ej: Luis Marcano" required /></label>
          <label>Oficina de origen <input name="oficinaOrigen" value="Porlamar" required /></label>
          <label>Zona de destino <select name="zonaId">${opcionesZona}</select></label>
          <label>Servicio
            <select name="servicio">
              <option value="estandar">Estándar (hasta 5 días)</option>
              <option value="expres">Exprés (hasta 2 días, +40%)</option>
            </select>
          </label>
          <label>Peso real (kg) <input name="pesoRealKg" type="number" step="0.1" min="0.1" value="2" required /></label>
          <label>Largo (cm) <input name="largo" type="number" min="1" value="30" required /></label>
          <label>Ancho (cm) <input name="ancho" type="number" min="1" value="20" required /></label>
          <label>Alto (cm) <input name="alto" type="number" min="1" value="15" required /></label>
          <label>Valor declarado ($) <input name="valorDeclarado" type="number" min="0" step="0.01" value="50" /></label>
          <label class="check-inline">
            <input name="incluirSeguro" type="checkbox" /> Seguro opcional (2%)
          </label>
        </div>
        <div class="acciones">
          <button type="button" id="btn-cotizar" class="btn btn-secundario">Solo cotizar</button>
          <button type="submit" class="btn">Registrar envío</button>
        </div>
      </form>
      <div id="mensaje-cotizador"></div>
    </section>

    <section class="tarjeta">
      <h2>Envíos registrados (${store.listar().length})</h2>
      <div id="mensaje-lista"></div>
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th>Ruta / Clientes</th>
            <th>Servicio</th>
            <th>Total</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filas || '<tr><td colspan="6">Aún no hay envíos registrados.</td></tr>'}
        </tbody>
      </table>
    </section>
  `;

  const form = contenedor.querySelector<HTMLFormElement>('#form-envio');
  const btnCotizar = contenedor.querySelector<HTMLButtonElement>('#btn-cotizar');
  const msgCotizador = contenedor.querySelector<HTMLDivElement>('#mensaje-cotizador');
  const msgLista = contenedor.querySelector<HTMLDivElement>('#mensaje-lista');

  btnCotizar?.addEventListener('click', () => {
    if (!form || !msgCotizador) return;
    try {
      const { desglose } = store.cotizar(leerFormulario(form));
      msgCotizador.innerHTML = `
        <div class="alerta">
          Peso volumétrico: <strong>${desglose.pesoVolumetricoKg} kg</strong> ·
          Peso cobrado: <strong>${desglose.pesoCobradoKg} kg</strong> ·
          Recargo exprés: <strong>$${desglose.recargoExpres.toFixed(2)}</strong> ·
          Seguro: <strong>$${desglose.costoSeguro.toFixed(2)}</strong> ·
          <strong>Total estimado: $${desglose.total.toFixed(2)}</strong>
        </div>
      `;
    } catch (err) {
      msgCotizador.innerHTML = `<div class="alerta error">${(err as Error).message}</div>`;
    }
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!msgCotizador) return;
    try {
      const creado = store.crearEnvio(leerFormulario(form));
      msgCotizador.innerHTML = `
        <div class="alerta">
          Envío creado con código <strong>${creado.codigoRastreo}</strong> por un total de <strong>$${creado.totalTarifa.toFixed(2)}</strong>.
        </div>
      `;
      renderCotizarYEnviar(contenedor, store);
    } catch (err) {
      msgCotizador.innerHTML = `<div class="alerta error">${(err as Error).message}</div>`;
    }
  });

  contenedor.querySelectorAll<HTMLButtonElement>('button[data-accion]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const accion = btn.dataset.accion;
      if (!id || !accion) return;
      try {
        if (accion === 'avanzar' && btn.dataset.estado) {
          store.avanzar(id, btn.dataset.estado as EstadoEnvio);
        } else if (accion === 'fallido') {
          store.intentoFallido(id, 'Intento de entrega fallido en destino');
        } else if (accion === 'cancelar') {
          store.cancelar(id, 'Cancelado desde gestión');
        }
        renderCotizarYEnviar(contenedor, store);
      } catch (err) {
        if (msgLista) {
          msgLista.innerHTML = `<div class="alerta error">${(err as Error).message}</div>`;
        }
      }
    });
  });
}

function renderRastreo(contenedor: HTMLElement, store: EnviosStore): void {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Rastreo Público de Paquetes</h2>
      <p class="subtexto">Consulta el estado actual y el historial enmascarando nombres completos por privacidad.</p>
      <form id="form-rastreo" class="grid-form">
        <label>Código de rastreo
          <input name="codigo" placeholder="Ej: POR-12345678-0" required />
        </label>
        <div class="acciones">
          <button type="submit" class="btn">Buscar envío</button>
        </div>
      </form>
      <div id="resultado-rastreo"></div>
    </section>
  `;

  const form = contenedor.querySelector<HTMLFormElement>('#form-rastreo');
  const resultado = contenedor.querySelector<HTMLDivElement>('#resultado-rastreo');

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!resultado) return;
    const codigo = String(new FormData(form).get('codigo') ?? '');
    const envio = store.buscarPorCodigo(codigo);

    if (!envio) {
      resultado.innerHTML = `<div class="alerta error">No se encontró ningún envío con ese código.</div>`;
      return;
    }

    const resumen = construirRastreoPublico(envio, new Date().toISOString());
    const eventos = resumen.historial
      .map(
        (h) =>
          `<li><strong>${h.estado}</strong> — ${new Date(h.fechaHoraIso).toLocaleString()}${h.nota ? ` (${h.nota})` : ''}</li>`
      )
      .join('');

    resultado.innerHTML = `
      <div class="alerta">
        <p><strong>Código:</strong> ${resumen.codigoRastreo}</p>
        <p><strong>Estado actual:</strong> ${resumen.estadoActual}${resumen.estaRetrasado ? ' (Retrasado)' : ''}</p>
        <p><strong>Ruta:</strong> ${resumen.oficinaOrigen} → ${resumen.zonaDestino} (${resumen.servicio})</p>
        <p><strong>Clientes:</strong> ${resumen.remitentePublico} → ${resumen.destinatarioPublico}</p>
        <ul style="margin-top: 0.5rem; padding-left: 1.2rem;">${eventos}</ul>
      </div>
    `;
  });
}

function renderReportes(contenedor: HTMLElement, store: EnviosStore): void {
  const ahoraIso = new Date().toISOString();
  const reporte = generarReporteEnvios(
    store.listar(),
    '2000-01-01T00:00:00.000Z',
    '2100-01-01T00:00:00.000Z',
    ahoraIso
  );

  const filasEstado = Object.entries(reporte.porEstado)
    .map(([estado, total]) => `<tr><td>${estado}</td><td>${total}</td></tr>`)
    .join('');

  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Reportes del Sistema</h2>
      <div class="kpis">
        <div class="kpi"><span>Total envíos</span><strong>${reporte.totalEnvios}</strong></div>
        <div class="kpi"><span>Ingresos acumulados</span><strong>$${reporte.ingresosPeriodo.toFixed(2)}</strong></div>
        <div class="kpi"><span>Envíos retrasados</span><strong>${reporte.enviosRetrasados}</strong></div>
        <div class="kpi">
          <span>Promedio entrega</span>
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
  `;
}
