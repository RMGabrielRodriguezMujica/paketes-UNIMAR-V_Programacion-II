import { cotizarEnvio } from '../domain/cotizador';
import {
  avanzarEstadoEnvio,
  cancelarEnvio,
  registrarIntentoFallido,
} from '../domain/estadosEnvio';
import {
  generarCodigoRastreo,
  normalizarCodigoRastreo,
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

const STORAGE_ENVIOS_KEY = 'envios_oriente_v1';
const STORAGE_ZONAS_KEY = 'envios_oriente_zonas_v1';

/**
 * Tres oficinas principales indicadas por el cliente.
 */
export const OFICINAS_ORIENTE: ReadonlyArray<string> = [
  'Porlamar',
  'Pampatar',
  'Juan Griego',
];

export const ZONAS_POR_DEFECTO: ReadonlyArray<ZonaTarifaria> = [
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
  const hace = (horas: number) =>
    new Date(ahoraMs - horas * 60 * 60 * 1000).toISOString();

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
      creadoEnIso: hace(24 * 6),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(24 * 6),
          nota: 'Recepción en taquilla Porlamar',
        },
        {
          estado: 'En almacén',
          fechaHoraIso: hace(24 * 5),
          nota: 'Clasificado para ruta insular',
        },
        {
          estado: 'En tránsito',
          fechaHoraIso: hace(24 * 3),
          nota: 'Despacho hacia centro de distribución',
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace(24 * 1),
          nota: 'En ruta de entrega urbana',
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace(3),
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
      totalTarifa: 24,
      estadoActual: 'Entregado',
      intentosFallidos: 0,
      creadoEnIso: hace(48),
      entregadoEnIso: hace(12),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(48),
          nota: 'Encomienda registrada con seguro',
        },
        {
          estado: 'En almacén',
          fechaHoraIso: hace(40),
        },
        {
          estado: 'En tránsito',
          fechaHoraIso: hace(30),
          nota: 'Embarque marítimo hacia tierra firme',
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace(18),
        },
        {
          estado: 'Entregado',
          fechaHoraIso: hace(12),
          nota: 'Entregado conforme en agencia destino',
        },
      ],
    },
    {
      id: 'env-seed-3',
      codigoRastreo: 'JUA-38410256-7',
      remitente: 'Elena Vásquez',
      destinatario: 'Pedro Díaz',
      oficinaOrigen: 'Juan Griego',
      zonaDestino: 'Pampatar / Costa',
      servicio: 'expres',
      incluirSeguro: true,
      valorDeclarado: 150,
      totalTarifa: 27.5,
      estadoActual: 'En tránsito',
      intentosFallidos: 0,
      creadoEnIso: hace(24 * 3),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(24 * 3),
          nota: 'Servicio exprés priorizado',
        },
        {
          estado: 'En almacén',
          fechaHoraIso: hace(24 * 2),
        },
        {
          estado: 'En tránsito',
          fechaHoraIso: hace(24),
          nota: 'Unidad en ruta hacia Pampatar',
        },
      ],
    },
    {
      id: 'env-seed-4',
      codigoRastreo: 'POR-61924830-3',
      remitente: 'José Navarro',
      destinatario: 'Lucía Fernández',
      oficinaOrigen: 'Porlamar',
      zonaDestino: 'Juan Griego / Norte',
      servicio: 'expres',
      incluirSeguro: false,
      valorDeclarado: 40,
      totalTarifa: 24.64,
      estadoActual: 'Registrado',
      intentosFallidos: 0,
      creadoEnIso: hace(2),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(2),
          nota: 'Recibido en taquilla principal',
        },
      ],
    },
    {
      id: 'env-seed-5',
      codigoRastreo: 'PAM-74051928-4',
      remitente: 'Sofía Méndez',
      destinatario: 'Raúl Acosta',
      oficinaOrigen: 'Pampatar',
      zonaDestino: 'Porlamar / Centro',
      servicio: 'estandar',
      incluirSeguro: false,
      valorDeclarado: 30,
      totalTarifa: 12.4,
      estadoActual: 'Devuelto',
      intentosFallidos: 3,
      creadoEnIso: hace(24 * 7),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(24 * 7),
        },
        {
          estado: 'En almacén',
          fechaHoraIso: hace(24 * 6),
        },
        {
          estado: 'En tránsito',
          fechaHoraIso: hace(24 * 5),
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace(24 * 4),
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace(24 * 3),
          nota: 'Intento 1: dirección cerrada',
          esIntentoFallido: true,
        },
        {
          estado: 'En reparto',
          fechaHoraIso: hace(24 * 2),
          nota: 'Intento 2: no atiende llamadas',
          esIntentoFallido: true,
        },
        {
          estado: 'Devuelto',
          fechaHoraIso: hace(24),
          nota: 'Intento 3 fallido: devuelto a origen',
          esIntentoFallido: true,
        },
      ],
    },
    {
      id: 'env-seed-6',
      codigoRastreo: 'PAM-10293847-6',
      remitente: 'Miguel Quintero',
      destinatario: 'Andrea León',
      oficinaOrigen: 'Pampatar',
      zonaDestino: 'Juan Griego / Norte',
      servicio: 'estandar',
      incluirSeguro: false,
      valorDeclarado: 75,
      totalTarifa: 20.4,
      estadoActual: 'En almacén',
      intentosFallidos: 0,
      creadoEnIso: hace(10),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(10),
          nota: 'Recibido en oficina Pampatar',
        },
        {
          estado: 'En almacén',
          fechaHoraIso: hace(6),
          nota: 'En espera de despacho al norte',
        },
      ],
    },
    {
      id: 'env-seed-7',
      codigoRastreo: 'JUA-82736451-2',
      remitente: 'Valeria Gómez',
      destinatario: 'Héctor Silva',
      oficinaOrigen: 'Juan Griego',
      zonaDestino: 'Porlamar / Centro',
      servicio: 'estandar',
      incluirSeguro: false,
      valorDeclarado: 25,
      totalTarifa: 10.2,
      estadoActual: 'Cancelado',
      intentosFallidos: 0,
      creadoEnIso: hace(30),
      historial: [
        {
          estado: 'Registrado',
          fechaHoraIso: hace(30),
          nota: 'Registrado en taquilla Juan Griego',
        },
        {
          estado: 'Cancelado',
          fechaHoraIso: hace(28),
          nota: 'Cancelado por solicitud del remitente antes de salir a ruta',
        },
      ],
    },
  ];
}

export class EnviosStore {
  private envios: Envio[] = [];
  private zonas: ZonaTarifaria[] = [];

  constructor() {
    this.cargarZonas();
    this.cargarEnvios();
  }

  private cargarZonas(): void {
    const raw = localStorage.getItem(STORAGE_ZONAS_KEY);
    if (!raw) {
      this.zonas = ZONAS_POR_DEFECTO.map((z) => ({ ...z }));
      this.guardarZonas();
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.zonas = parsed as ZonaTarifaria[];
      } else {
        this.zonas = ZONAS_POR_DEFECTO.map((z) => ({ ...z }));
        this.guardarZonas();
      }
    } catch {
      this.zonas = ZONAS_POR_DEFECTO.map((z) => ({ ...z }));
      this.guardarZonas();
    }
  }

  private guardarZonas(): void {
    localStorage.setItem(STORAGE_ZONAS_KEY, JSON.stringify(this.zonas));
  }

  private cargarEnvios(): void {
    const raw = localStorage.getItem(STORAGE_ENVIOS_KEY);
    if (!raw) {
      this.envios = crearEnviosSemilla(Date.now());
      this.guardarEnvios();
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.envios = parsed as Envio[];
      } else {
        this.envios = crearEnviosSemilla(Date.now());
        this.guardarEnvios();
      }
    } catch {
      this.envios = crearEnviosSemilla(Date.now());
      this.guardarEnvios();
    }
  }

  private guardarEnvios(): void {
    localStorage.setItem(STORAGE_ENVIOS_KEY, JSON.stringify(this.envios));
  }

  private buscarZona(zonaId: string): ZonaTarifaria {
    const encontrada = this.zonas.find((z) => z.id === zonaId);
    if (!encontrada) {
      throw new Error('La zona de destino seleccionada no existe.');
    }
    return encontrada;
  }

  listarZonas(): ReadonlyArray<ZonaTarifaria> {
    return this.zonas;
  }

  guardarZona(zona: ZonaTarifaria): ZonaTarifaria {
    const nombreLimpio = zona.nombre.trim();
    if (!nombreLimpio) {
      throw new Error('El nombre de la zona es obligatorio.');
    }
    if (!Number.isFinite(zona.tarifaBase) || zona.tarifaBase < 0) {
      throw new Error('La tarifa base debe ser mayor o igual a 0.');
    }
    if (!Number.isFinite(zona.precioPorKg) || zona.precioPorKg < 0) {
      throw new Error('El precio por kg debe ser mayor o igual a 0.');
    }

    const idLimpio =
      zona.id.trim() ||
      nombreLimpio
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `zona-${Date.now()}`;

    const normalizada: ZonaTarifaria = {
      id: idLimpio,
      nombre: nombreLimpio,
      tarifaBase: Math.round((zona.tarifaBase + Number.EPSILON) * 100) / 100,
      precioPorKg: Math.round((zona.precioPorKg + Number.EPSILON) * 100) / 100,
    };

    const existe = this.zonas.some((z) => z.id === normalizada.id);
    this.zonas = existe
      ? this.zonas.map((z) => (z.id === normalizada.id ? normalizada : z))
      : [...this.zonas, normalizada];

    this.guardarZonas();
    return normalizada;
  }

  eliminarZona(id: string): void {
    if (this.zonas.length <= 1) {
      throw new Error('Debe existir al menos una zona tarifaria activa.');
    }
    this.zonas = this.zonas.filter((z) => z.id !== id);
    this.guardarZonas();
  }

  restablecerZonasPorDefecto(): void {
    this.zonas = ZONAS_POR_DEFECTO.map((z) => ({ ...z }));
    this.guardarZonas();
  }

  validarCodigo(codigo: string): boolean {
    return validarCodigoRastreo(codigo);
  }

  restablecerDatosDemo(): void {
    this.envios = crearEnviosSemilla(Date.now());
    this.guardarEnvios();
  }

  cotizar(datos: DatosNuevoEnvio): { zona: ZonaTarifaria; desglose: DesgloseTarifa } {
    if (!Number.isFinite(datos.pesoRealKg) || datos.pesoRealKg <= 0) {
      throw new Error('Ingresa un peso real mayor que 0 kg.');
    }
    if (
      !Number.isFinite(datos.dimensiones.largo) ||
      !Number.isFinite(datos.dimensiones.ancho) ||
      !Number.isFinite(datos.dimensiones.alto) ||
      datos.dimensiones.largo <= 0 ||
      datos.dimensiones.ancho <= 0 ||
      datos.dimensiones.alto <= 0
    ) {
      throw new Error('Ingresa largo, ancho y alto mayores que 0 cm.');
    }
    if (!Number.isFinite(datos.valorDeclarado) || datos.valorDeclarado < 0) {
      throw new Error('El valor declarado no puede ser negativo.');
    }
    if (datos.incluirSeguro && datos.valorDeclarado <= 0) {
      throw new Error(
        'Para incluir el seguro opcional, el valor declarado debe ser mayor que $0.'
      );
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

  /**
   * Busca un envío únicamente cuando el código completo supera la validación del dígito verificador.
   */
  buscarPorCodigo(codigo: string): Envio | undefined {
    const limpio = normalizarCodigoRastreo(codigo);
    if (!validarCodigoRastreo(limpio)) {
      return undefined;
    }

    return this.envios.find(
      (e) => normalizarCodigoRastreo(e.codigoRastreo) === limpio
    );
  }

  private generarCodigoUnico(oficinaOrigen: string): string {
    const existentes = new Set(
      this.envios.map((e) => normalizarCodigoRastreo(e.codigoRastreo))
    );
    let candidato = generarCodigoRastreo(oficinaOrigen);
    while (existentes.has(candidato)) {
      candidato = generarCodigoRastreo(oficinaOrigen);
    }
    return candidato;
  }

  crearEnvio(datos: DatosNuevoEnvio): Envio {
    if (!datos.remitente.trim() || !datos.destinatario.trim()) {
      throw new Error('Debes indicar remitente y destinatario.');
    }
    const oficina = datos.oficinaOrigen.trim();
    if (!OFICINAS_ORIENTE.includes(oficina)) {
      throw new Error('Selecciona una oficina de origen válida.');
    }

    const { zona, desglose } = this.cotizar(datos);
    const ahoraIso = new Date().toISOString();
    const codigoRastreo = this.generarCodigoUnico(oficina);
    const id = `env-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const nuevo: Envio = {
      id,
      codigoRastreo,
      remitente: datos.remitente.trim(),
      destinatario: datos.destinatario.trim(),
      oficinaOrigen: oficina,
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
          nota: `Envío registrado en oficina ${oficina}`,
        },
      ],
    };

    this.envios = [nuevo, ...this.envios];
    this.guardarEnvios();
    return nuevo;
  }

  private actualizarEnvio(id: string, transformador: (actual: Envio) => Envio): Envio {
    const idx = this.envios.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw new Error('Envío no encontrado.');
    }
    const actualizado = transformador(this.envios[idx]);
    this.envios = this.envios.map((e, i) => (i === idx ? actualizado : e));
    this.guardarEnvios();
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
