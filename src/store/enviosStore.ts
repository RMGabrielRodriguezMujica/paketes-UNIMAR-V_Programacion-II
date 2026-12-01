import { cotizarEnvio } from '../domain/cotizador';
import {
  avanzarEstadoEnvio,
  cancelarEnvio,
  registrarIntentoFallido,
} from '../domain/estadosEnvio';
import { generarCodigoRastreo } from '../domain/rastreoCodigo';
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

export class EnviosStore {
  private envios: Envio[] = [];

  constructor() {
    this.cargar();
  }

  private cargar(): void {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      this.envios = [];
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      this.envios = Array.isArray(parsed) ? (parsed as Envio[]) : [];
    } catch {
      this.envios = [];
    }
  }

  private guardar(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.envios));
  }

  private buscarZona(zonaId: string): ZonaTarifaria {
    return ZONAS_ORIENTE.find((z) => z.id === zonaId) ?? ZONAS_ORIENTE[0];
  }

  cotizar(datos: DatosNuevoEnvio): { zona: ZonaTarifaria; desglose: DesgloseTarifa } {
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
    return this.envios.find((e) => e.codigoRastreo.toUpperCase() === limpio);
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
