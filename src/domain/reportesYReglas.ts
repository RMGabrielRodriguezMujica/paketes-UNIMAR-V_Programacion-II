import {
  Envio,
  EstadoEnvio,
  RastreoPublicoResumen,
  ResumenReporteEnvios,
  TipoServicio,
} from '../types/envios';
import { esEstadoFinal } from './estadosEnvio';

const PLAZO_DIAS_POR_SERVICIO: Record<TipoServicio, number> = {
  expres: 2,
  estandar: 5,
};

const MS_POR_HORA = 1000 * 60 * 60;
const MS_POR_DIA = MS_POR_HORA * 24;

export function obtenerPlazoDiasServicio(servicio: TipoServicio): number {
  return PLAZO_DIAS_POR_SERVICIO[servicio];
}

export function estaEnvioRetrasado(
  envio: Envio,
  fechaReferenciaIso: string
): boolean {
  if (envio.estadoActual === 'Entregado' || esEstadoFinal(envio.estadoActual)) {
    return false;
  }
  const inicioMs = Date.parse(envio.creadoEnIso);
  const actualMs = Date.parse(fechaReferenciaIso);
  if (Number.isNaN(inicioMs) || Number.isNaN(actualMs)) {
    return false;
  }
  const diasTranscurridos = (actualMs - inicioMs) / MS_POR_DIA;
  return diasTranscurridos > obtenerPlazoDiasServicio(envio.servicio);
}

export function enmascararNombrePublico(nombreCompleto: string): string {
  const partes = nombreCompleto.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) {
    return 'Cliente';
  }
  const inicial = partes[0].slice(0, 1).toUpperCase();
  return `${inicial}***`;
}

export function construirRastreoPublico(
  envio: Envio,
  fechaReferenciaIso: string
): RastreoPublicoResumen {
  return {
    codigoRastreo: envio.codigoRastreo,
    oficinaOrigen: envio.oficinaOrigen,
    zonaDestino: envio.zonaDestino,
    servicio: envio.servicio,
    estadoActual: envio.estadoActual,
    estaRetrasado: estaEnvioRetrasado(envio, fechaReferenciaIso),
    remitentePublico: enmascararNombrePublico(envio.remitente),
    destinatarioPublico: enmascararNombrePublico(envio.destinatario),
    historial: envio.historial,
  };
}

export function generarReporteEnvios(
  envios: ReadonlyArray<Envio>,
  fechaInicioIso: string,
  fechaFinIso: string,
  fechaReferenciaIso: string
): ResumenReporteEnvios {
  const inicioMs = Date.parse(fechaInicioIso);
  const finMs = Date.parse(fechaFinIso);

  const filtrados = envios.filter((envio) => {
    const creadoMs = Date.parse(envio.creadoEnIso);
    if (Number.isNaN(creadoMs)) {
      return false;
    }
    const despuesDeInicio = Number.isNaN(inicioMs) || creadoMs >= inicioMs;
    const antesDeFin = Number.isNaN(finMs) || creadoMs <= finMs;
    return despuesDeInicio && antesDeFin;
  });

  const porEstado: Record<EstadoEnvio, number> = {
    Registrado: 0,
    'En almacén': 0,
    'En tránsito': 0,
    'En reparto': 0,
    Entregado: 0,
    Devuelto: 0,
    Cancelado: 0,
  };

  let ingresosPeriodo = 0;
  let sumaHorasEntrega = 0;
  let cantidadEntregadosConTiempo = 0;
  let enviosRetrasados = 0;

  for (const envio of filtrados) {
    porEstado[envio.estadoActual] += 1;

    if (envio.estadoActual !== 'Cancelado') {
      ingresosPeriodo =
        Math.round((ingresosPeriodo + envio.totalTarifa + Number.EPSILON) * 100) /
        100;
    }

    if (envio.estadoActual === 'Entregado' && envio.entregadoEnIso) {
      const creadoMs = Date.parse(envio.creadoEnIso);
      const entregadoMs = Date.parse(envio.entregadoEnIso);
      if (!Number.isNaN(creadoMs) && !Number.isNaN(entregadoMs) && entregadoMs >= creadoMs) {
        sumaHorasEntrega += (entregadoMs - creadoMs) / MS_POR_HORA;
        cantidadEntregadosConTiempo += 1;
      }
    }

    if (estaEnvioRetrasado(envio, fechaReferenciaIso)) {
      enviosRetrasados += 1;
    }
  }

  const tiempoPromedioEntregaHoras =
    cantidadEntregadosConTiempo > 0
      ? Math.round((sumaHorasEntrega / cantidadEntregadosConTiempo) * 100) / 100
      : null;

  return {
    totalEnvios: filtrados.length,
    porEstado,
    ingresosPeriodo,
    tiempoPromedioEntregaHoras,
    enviosRetrasados,
  };
}
