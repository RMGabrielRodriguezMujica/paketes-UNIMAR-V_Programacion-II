import { cotizarEnvio } from '../domain/cotizador';
import {
  avanzarEstadoEnvio,
  cancelarEnvio,
  registrarIntentoFallido,
} from '../domain/estadosEnvio';
import {
  generarCodigoRastreo,
  validarCodigoRastreo,
} from '../domain/rastreoCodigo';
import {
  DesgloseTarifa,
  DimensionesCm,
  Envio,
  EstadoEnvio,
  TipoServicio,
  ZonaTarifaria,
} from '../types/envios';

const STORAGE_KEY = 'envios_oriente_v1';

export const ZONAS_ORIENTE: ReadonlyArray<ZonaTarifaria> = [
  { id: 'porlamar', nombre: 'Porlamar / Centro', tarifaBase: 8, precioPorKg: 2.2 },
  { id: 'pampatar', nombre: 'Pampatar / Costa', tarifaBase: 10, precioPorKg: 2.5 },
  { id: 'juan-griego', nombre: 'Juan Griego / Norte', tarifaBase: 12, precioPorKg: 2.8 },
  { id: 'tierra-firme', nombre: 'Puerto La Cruz / Cumaná', tarifaBase: 15, precioPorKg: 3.5 },
];

export interface DatosNuevoEnvio {
  remitente: string;
  destinatario: string;
  oficinaOrigen: string;
  zonaId: string;
  servicio: TipoServicio;
  pesoRealKg: number;
  dimensiones: DimensionesCm;
  valorDeclarado: number;
  incluirSeguro: boolean;
}

function crearEnviosSemilla(ahoraMs: number): Envio[] {
  const hace6DiasIso = new Date(ahoraMs - 6 * 24 * 60 * 60 * 1000).toISOString();
  const hace2DiasIso = new Date(ahoraMs - 2 * 24 * 60 * 60 * 1000).toISOString();
  const entregadoHace1DiaIso = new Date(ahoraMs - 1 * 24 * 60 * 60 * 1000).toISOString();
  const hace3HorasIso = new Date(ahoraMs - 3 * 60 * 60 * 1000).toISOString();

  return [
    {
      id: 'env-seed-1',
      codigoRastreo: 'POR-24931749-9',
      remitente: 'Ana Rojas',
      destinatario: 'Luis Marcano',
      oficinaOrigen: 'Porlamar',
      zonaDestino: 'Porlamar / Centro',
      servicio: 'estandar',
      incluirSeguro: false,
      valorDeclarado: 50,
      totalTarifa: 13.4,
      estadoActual: 'En reparto',
      intentosFallidos: 1,
      creadoEnIso: hace6DiasIso,
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace6DiasIso,
          nota: 'Recepción en taquilla principal',
        },
        {
          estado: 'En almacén',
          fechaHoraIso: hace2DiasIso,
          nota: 'Clasificado para ruta insular',
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace3HorasIso,
          nota: 'Cliente ausente en primer intento',
          esIntentoFallido: true,
        },
      ],
    },
    {
      id: 'env-seed-2',
      codigoRastreo: 'POR-57190391-5',
      remitente: 'Carlos Brito',
      destinatario: 'María Salazar',
      oficinaOrigen: 'Porlamar',
      zonaDestino: 'Puerto La Cruz / Cumaná',
      servicio: 'estandar',
      incluirSeguro: true,
      valorDeclarado: 100,
      totalTarifa: 22,
      estadoActual: 'Entregado',
      intentosFallidos: 0,
      creadoEnIso: hace2DiasIso,
      entregadoEnIso: entregadoHace1DiaIso,
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace2DiasIso,
          nota: 'Encomienda registrada con seguro',
        },
        {
          estado: 'Entregado',
          fechaHoraIso: entregadoHace1DiaIso,
          nota: 'Entregado conforme en agencia destino',
        },
      ],
    },
  ];
}

export class EnviosStore {
  private envios: Envio[] = [];

  constructor() {
    this.cargar();
  }

  private cargar(): void {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      this.envios = crearEnviosSemilla(Date.now());
      this.guardar();
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.envios = parsed as Envio[];
      } else {
        this.envios = crearEnviosSemilla(Date.now());
        this.guardar();
      }
    } catch {
      this.envios = crearEnviosSemilla(Date.now());
      this.guardar();
    }
  }

  private guardar(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.envios));
  }

  private buscarZona(zonaId: string): ZonaTarifaria {
    return ZONAS_ORIENTE.find((z) => z.id === zonaId) ?? ZONAS_ORIENTE[0];
  }

  validarCodigo(codigo: string): boolean {
    return validarCodigoRastreo(codigo);
  }

  restablecerDatosDemo(): void {
    this.envios = crearEnviosSemilla(Date.now());
    this.guardar();
  }

  cotizar(datos: DatosNuevoEnvio): { zona: ZonaTarifaria; desglose: DesgloseTarifa } {
    if (Number.isNaN(datos.pesoRealKg) || datos.pesoRealKg <= 0) {
      throw new Error('Ingresa un peso real mayor que 0 kg.');
    }
    if (
      Number.isNaN(datos.dimensiones.largo) ||
      Number.isNaN(datos.dimensiones.ancho) ||
      Number.isNaN(datos.dimensiones.alto) ||
      datos.dimensiones.largo <= 0 ||
      datos.dimensiones.ancho <= 0 ||
      datos.dimensiones.alto <= 0
    ) {
      throw new Error('Ingresa largo, ancho y alto mayores que 0 cm.');
    }
    if (Number.isNaN(datos.valorDeclarado) || datos.valorDeclarado < 0) {
      throw new Error('El valor declarado no puede ser negativo.');
    }

    const zona = this.buscarZona(datos.zonaId);
    const desglose = cotizarEnvio({
      zona,
      pesoRealKg: datos.pesoRealKg,
      dimensiones: datos.dimensiones,
      valorDeclarado: datos.valorDeclarado,
      servicio: datos.servicio,
      incluirSeguro: datos.incluirSeguro,
    });
    return { zona, desglose };
  }

  listar(): ReadonlyArray<Envio> {
    return this.envios;
  }

  buscarPorCodigo(codigo: string): Envio | undefined {
    const limpio = codigo.trim().toUpperCase();
    if (!limpio) {
      return undefined;
    }

    const coincidenciaExacta = this.envios.find(
      (e) => e.codigoRastreo.toUpperCase() === limpio
    );
    if (coincidenciaExacta) {
      return coincidenciaExacta;
    }

    const sinGuiones = limpio.replace(/-/g, '');
    return this.envios.find((e) => {
      const codigoUpper = e.codigoRastreo.toUpperCase();
      return (
        codigoUpper.replace(/-/g, '') === sinGuiones ||
        codigoUpper.includes(limpio)
      );
    });
  }

  crearEnvio(datos: DatosNuevoEnvio): Envio {
    if (!datos.remitente.trim() || !datos.destinatario.trim()) {
      throw new Error('Debes indicar remitente y destinatario.');
    }
    const { zona, desglose } = this.cotizar(datos);
    const ahoraIso = new Date().toISOString();
    const codigoRastreo = generarCodigoRastreo(datos.oficinaOrigen || 'ORI');
    const id = `env-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const nuevo: Envio = {
      id,
      codigoRastreo,
      remitente: datos.remitente.trim(),
      destinatario: datos.destinatario.trim(),
      oficinaOrigen: datos.oficinaOrigen.trim() || 'Porlamar',
      zonaDestino: zona.nombre,
      servicio: datos.servicio,
      incluirSeguro: datos.incluirSeguro,
      valorDeclarado: datos.valorDeclarado,
      totalTarifa: desglose.total,
      estadoActual: 'Registrado',
      intentosFallidos: 0,
      creadoEnIso: ahoraIso,
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: ahoraIso,
          nota: 'Envío registrado en sistema',
        },
      ],
    };

    this.envios = [nuevo, ...this.envios];
    this.guardar();
    return nuevo;
  }

  private actualizarEnvio(id: string, transformador: (actual: Envio) => Envio): Envio {
    const idx = this.envios.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw new Error('Envío no encontrado.');
    }
    const actualizado = transformador(this.envios[idx]);
    this.envios = this.envios.map((e, i) => (i === idx ? actualizado : e));
    this.guardar();
    return actualizado;
  }

  avanzar(id: string, siguiente: EstadoEnvio, nota?: string): Envio {
    return this.actualizarEnvio(id, (actual) =>
      avanzarEstadoEnvio(actual, siguiente, new Date().toISOString(), nota)
    );
  }

  cancelar(id: string, nota?: string): Envio {
    return this.actualizarEnvio(id, (actual) =>
      cancelarEnvio(actual, new Date().toISOString(), nota)
    );
  }

  intentoFallido(id: string, nota?: string): Envio {
    return this.actualizarEnvio(id, (actual) =>
      registrarIntentoFallido(actual, new Date().toISOString(), nota)
    );
  }
}