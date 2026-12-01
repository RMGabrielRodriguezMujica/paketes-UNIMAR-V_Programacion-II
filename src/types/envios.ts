export type TipoServicio = 'estandar' | 'expres';

export type EstadoEnvio =
  | 'Registrado'
  | 'En almacén'
  | 'En tránsito'
  | 'En reparto'
  | 'Entregado'
  | 'Devuelto'
  | 'Cancelado';

export interface DimensionesCm {
  largo: number;
  ancho: number;
  alto: number;
}

export interface ZonaTarifaria {
  id: string;
  nombre: string;
  tarifaBase: number;
  precioPorKg: number;
}

export interface EntradaCotizacion {
  zona: ZonaTarifaria;
  pesoRealKg: number;
  dimensiones: DimensionesCm;
  valorDeclarado: number;
  servicio: TipoServicio;
  incluirSeguro: boolean;
}

export interface DesgloseTarifa {
  pesoRealKg: number;
  pesoVolumetricoKg: number;
  pesoCobradoKg: number;
  tarifaBase: number;
  costoPorPeso: number;
  subtotalBase: number;
  recargoExpres: number;
  costoSeguro: number;
  total: number;
}

export interface RegistroHistorial {
  estado: EstadoEnvio;
  fechaHoraIso: string;
  nota?: string;
  esIntentoFallido?: boolean;
}

export interface Envio {
  id: string;
  codigoRastreo: string;
  remitente: string;
  destinatario: string;
  oficinaOrigen: string;
  zonaDestino: string;
  servicio: TipoServicio;
  incluirSeguro: boolean;
  valorDeclarado: number;
  totalTarifa: number;
  estadoActual: EstadoEnvio;
  intentosFallidos: number;
  creadoEnIso: string;
  entregadoEnIso?: string;
  historial: ReadonlyArray<RegistroHistorial>;
}

export interface FiltrosOperador {
  busqueda?: string;
  estado?: EstadoEnvio | 'todos';
  oficina?: string;
  fechaDesde?: string;
  fechaHasta?: string;
}

export interface ResumenReporteEnvios {
  totalEnvios: number;
  porEstado: Record<EstadoEnvio, number>;
  ingresosPeriodo: number;
  tiempoPromedioEntregaHoras: number | null;
  enviosRetrasados: number;
}

export interface RastreoPublicoResumen {
  codigoRastreo: string;
  oficinaOrigen: string;
  zonaDestino: string;
  servicio: TipoServicio;
  estadoActual: EstadoEnvio;
  estaRetrasado: boolean;
  remitentePublico: string;
  destinatarioPublico: string;
  historial: ReadonlyArray<RegistroHistorial>;
}
