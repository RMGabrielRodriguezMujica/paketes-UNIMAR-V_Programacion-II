import { Envio, EstadoEnvio, RegistroHistorial } from '../types/envios';

const SECUENCIA_PRINCIPAL: ReadonlyArray<EstadoEnvio> = [
  'Registrado',
  'En almacén',
  'En tránsito',
  'En reparto',
  'Entregado',
];

const ESTADOS_FINALES: ReadonlySet<EstadoEnvio> = new Set([
  'Entregado',
  'Devuelto',
  'Cancelado',
]);

export function esEstadoFinal(estado: EstadoEnvio): boolean {
  return ESTADOS_FINALES.has(estado);
}

export function puedeCancelarEnvio(estadoActual: EstadoEnvio): boolean {
  return estadoActual === 'Registrado' || estadoActual === 'En almacén';
}

export function cancelarEnvio(
  envio: Envio,
  fechaHoraIso: string,
  nota?: string
): Envio {
  if (esEstadoFinal(envio.estadoActual)) {
    throw new Error('No se puede modificar un envío en estado final.');
  }
  if (!puedeCancelarEnvio(envio.estadoActual)) {
    throw new Error(
      'Solo se puede cancelar un envío antes de que pase a En tránsito.'
    );
  }

  const nuevoRegistro: RegistroHistorial = {
    estado: 'Cancelado',
    fechaHoraIso,
    nota,
  };

  return {
    ...envio,
    estadoActual: 'Cancelado',
    historial: [...envio.historial, nuevoRegistro],
  };
}

export function registrarIntentoFallido(
  envio: Envio,
  fechaHoraIso: string,
  nota?: string
): Envio {
  if (envio.estadoActual !== 'En reparto') {
    throw new Error(
      'Solo se puede registrar un intento fallido cuando el envío está En reparto.'
    );
  }

  const nuevosIntentos = envio.intentosFallidos + 1;
  const pasaADevuelto = nuevosIntentos >= 3;
  const estadoResultante: EstadoEnvio = pasaADevuelto
    ? 'Devuelto'
    : 'En reparto';

  const nuevoRegistro: RegistroHistorial = {
    estado: estadoResultante,
    fechaHoraIso,
    nota,
    esIntentoFallido: true,
  };

  return {
    ...envio,
    estadoActual: estadoResultante,
    intentosFallidos: nuevosIntentos,
    historial: [...envio.historial, nuevoRegistro],
  };
}

export function avanzarEstadoEnvio(
  envio: Envio,
  siguienteEstado: EstadoEnvio,
  fechaHoraIso: string,
  nota?: string
): Envio {
  if (esEstadoFinal(envio.estadoActual)) {
    throw new Error('El envío ya está en un estado final y no admite cambios.');
  }

  if (siguienteEstado === 'Cancelado') {
    return cancelarEnvio(envio, fechaHoraIso, nota);
  }

  const indiceActual = SECUENCIA_PRINCIPAL.indexOf(envio.estadoActual);
  const indiceSiguiente = SECUENCIA_PRINCIPAL.indexOf(siguienteEstado);

  if (indiceActual === -1 || indiceSiguiente !== indiceActual + 1) {
    throw new Error(
      `Transición inválida de "${envio.estadoActual}" a "${siguienteEstado}".`
    );
  }

  const nuevoRegistro: RegistroHistorial = {
    estado: siguienteEstado,
    fechaHoraIso,
    nota,
  };

  return {
    ...envio,
    estadoActual: siguienteEstado,
    entregadoEnIso:
      siguienteEstado === 'Entregado' ? fechaHoraIso : envio.entregadoEnIso,
    historial: [...envio.historial, nuevoRegistro],
  };
}