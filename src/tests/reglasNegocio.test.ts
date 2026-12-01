import { describe, expect, it } from 'vitest';
import {
  calcularPesoCobradoKg,
  calcularPesoVolumetricoKg,
  cotizarEnvio,
} from '../domain/cotizador';
import {
  avanzarEstadoEnvio,
  cancelarEnvio,
  registrarIntentoFallido,
} from '../domain/estadosEnvio';
import {
  construirRastreoPublico,
  estaEnvioRetrasado,
  filtrarEnviosOperador,
  generarReporteEnvios,
} from '../domain/reportesYReglas';
import {
  generarCodigoRastreo,
  validarCodigoRastreo,
} from '../domain/rastreoCodigo';
import { generarMatrizQr, generarQrSvg } from '../domain/qrCodigo';
import { Envio, ZonaTarifaria } from '../types/envios';

const ZONA_ORIENTE: ZonaTarifaria = {
  id: 'z-oriente',
  nombre: 'Oriente',
  tarifaBase: 10,
  precioPorKg: 2.5,
};

function crearEnvioBase(overrides: Partial<Envio> = {}): Envio {
  return {
    id: 'env-1',
    codigoRastreo: 'ORI-12345678-0',
    remitente: 'Carlos Pérez',
    destinatario: 'María González',
    oficinaOrigen: 'Porlamar',
    zonaDestino: 'Oriente',
    servicio: 'estandar',
    incluirSeguro: false,
    valorDeclarado: 100,
    totalTarifa: 22.5,
    estadoActual: 'Registrado',
    intentosFallidos: 0,
    creadoEnIso: '2026-11-01T10:00:00.000Z',
    historial: [
      {
        estado: 'Registrado',
        fechaHoraIso: '2026-11-01T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('Reglas del negocio - Envíos Oriente', () => {
  it('1. Calcula peso volumétrico (largo*ancho*alto/5000) y cobra el mayor entre real y volumétrico', () => {
    // 60 * 50 * 40 / 5000 = 24 kg volumétrico vs 1 kg real -> cobra 24 kg
    const vol = calcularPesoVolumetricoKg(60, 50, 40);
    expect(vol).toBe(24);
    expect(calcularPesoCobradoKg(1, vol)).toBe(24);
    expect(calcularPesoCobradoKg(30, vol)).toBe(30);
  });

  it('2. Calcula tarifa base + peso cobrado, recargo exprés (40%) y seguro opcional (2%)', () => {
    const desglose = cotizarEnvio({
      zona: ZONA_ORIENTE,
      pesoRealKg: 1,
      dimensiones: { largo: 60, ancho: 50, alto: 40 },
      valorDeclarado: 200,
      servicio: 'expres',
      incluirSeguro: true,
    });
    // Base 10 + (24 * 2.5 = 60) = 70
    // Exprés 40% de 70 = 28 -> subtotal con recargo 98
    // Seguro 2% de 200 = 4 -> total 102
    expect(desglose.pesoCobradoKg).toBe(24);
    expect(desglose.subtotalBase).toBe(70);
    expect(desglose.recargoExpres).toBe(28);
    expect(desglose.costoSeguro).toBe(4);
    expect(desglose.total).toBe(102);
  });

  it('3. Rechaza dimensiones o pesos no positivos', () => {
    expect(() => calcularPesoVolumetricoKg(0, 20, 20)).toThrow();
    expect(() => calcularPesoCobradoKg(0, 5)).toThrow();
    expect(() => calcularPesoVolumetricoKg(Number.POSITIVE_INFINITY, 10, 10)).toThrow();
  });

  it('4. Genera códigos de rastreo válidos y detecta dígito verificador alterado', () => {
    const codigo = generarCodigoRastreo('ORI');
    expect(validarCodigoRastreo(codigo)).toBe(true);

    const ultimoChar = codigo.slice(-1);
    const digitoAlterado = ultimoChar === '9' ? '0' : String(Number(ultimoChar) + 1);
    const codigoInvalido = `${codigo.slice(0, -1)}${digitoAlterado}`;
    expect(validarCodigoRastreo(codigoInvalido)).toBe(false);
  });

  it('5. Impide saltar estados (no pasa directo de Registrado a Entregado)', () => {
    const envio = crearEnvioBase({ estadoActual: 'Registrado' });
    expect(() =>
      avanzarEstadoEnvio(envio, 'Entregado', '2026-11-02T10:00:00.000Z')
    ).toThrow();
  });

  it('6. Avanza secuencialmente hasta En reparto', () => {
    let envio = crearEnvioBase();
    envio = avanzarEstadoEnvio(envio, 'En almacén', '2026-11-01T12:00:00.000Z', 'Ingreso');
    envio = avanzarEstadoEnvio(envio, 'En tránsito', '2026-11-01T15:00:00.000Z');
    envio = avanzarEstadoEnvio(envio, 'En reparto', '2026-11-02T09:00:00.000Z');
    expect(envio.estadoActual).toBe('En reparto');
    expect(envio.historial).toHaveLength(4);
  });

  it('7. Pasa a Devuelto al tercer intento fallido desde En reparto', () => {
    let envio = crearEnvioBase({ estadoActual: 'En reparto' });
    envio = registrarIntentoFallido(envio, '2026-11-02T10:00:00.000Z', 'Intento 1');
    expect(envio.estadoActual).toBe('En reparto');
    expect(envio.intentosFallidos).toBe(1);

    envio = registrarIntentoFallido(envio, '2026-11-03T10:00:00.000Z', 'Intento 2');
    expect(envio.estadoActual).toBe('En reparto');
    expect(envio.intentosFallidos).toBe(2);

    envio = registrarIntentoFallido(envio, '2026-11-04T10:00:00.000Z', 'Intento 3');
    expect(envio.estadoActual).toBe('Devuelto');
    expect(envio.intentosFallidos).toBe(3);
  });

  it('8. Permite cancelar antes de En tránsito pero bloquea si ya está En tránsito', () => {
    const enAlmacen = crearEnvioBase({ estadoActual: 'En almacén' });
    const cancelado = cancelarEnvio(enAlmacen, '2026-11-01T14:00:00.000Z', 'Solicitado');
    expect(cancelado.estadoActual).toBe('Cancelado');

    const enTransito = crearEnvioBase({ estadoActual: 'En tránsito' });
    expect(() =>
      cancelarEnvio(enTransito, '2026-11-01T16:00:00.000Z')
    ).toThrow();
  });

  it('9. Bloquea cualquier cambio posterior en un estado final (Entregado, Devuelto, Cancelado)', () => {
    const entregado = crearEnvioBase({ estadoActual: 'Entregado' });
    expect(() =>
      avanzarEstadoEnvio(entregado, 'En reparto', '2026-11-03T10:00:00.000Z')
    ).toThrow();
    expect(() =>
      cancelarEnvio(entregado, '2026-11-03T10:00:00.000Z')
    ).toThrow();
  });

  it('10. Detecta retraso según plazo de servicio (2 días exprés, 5 estándar) y oculta datos completos en rastreo público', () => {
    const expres = crearEnvioBase({
      servicio: 'expres',
      estadoActual: 'En tránsito',
      creadoEnIso: '2026-11-01T08:00:00.000Z',
    });
    // 1 día después -> no retrasado; 3 días después -> retrasado
    expect(estaEnvioRetrasado(expres, '2026-11-02T08:00:00.000Z')).toBe(false);
    expect(estaEnvioRetrasado(expres, '2026-11-04T08:00:00.000Z')).toBe(true);

    const publico = construirRastreoPublico(expres, '2026-11-04T08:00:00.000Z');
    expect(publico.remitentePublico).not.toBe('Carlos Pérez');
    expect(publico.destinatarioPublico).not.toBe('María González');
    expect(publico.estaRetrasado).toBe(true);
  });

  it('11. Genera reporte del período excluyendo cancelados en ingresos y calculando promedio de entrega', () => {
    const envios: Envio[] = [
      crearEnvioBase({
        id: 'r1',
        estadoActual: 'Entregado',
        totalTarifa: 30,
        creadoEnIso: '2026-11-01T10:00:00.000Z',
        entregadoEnIso: '2026-11-02T10:00:00.000Z',
      }),
      crearEnvioBase({
        id: 'r2',
        estadoActual: 'Cancelado',
        totalTarifa: 50,
        creadoEnIso: '2026-11-02T10:00:00.000Z',
      }),
      crearEnvioBase({
        id: 'r3',
        servicio: 'expres',
        estadoActual: 'En tránsito',
        totalTarifa: 20,
        creadoEnIso: '2026-11-01T08:00:00.000Z',
      }),
    ];

    const reporte = generarReporteEnvios(
      envios,
      '2026-11-01T00:00:00.000Z',
      '2026-11-05T23:59:59.000Z',
      '2026-11-04T10:00:00.000Z'
    );

    expect(reporte.totalEnvios).toBe(3);
    expect(reporte.ingresosPeriodo).toBe(50);
    expect(reporte.tiempoPromedioEntregaHoras).toBe(24);
    expect(reporte.enviosRetrasados).toBe(1);
    expect(reporte.porEstado.Entregado).toBe(1);
    expect(reporte.porEstado.Cancelado).toBe(1);
  });

  it('12. Filtra envíos del operador por búsqueda, estado, oficina y rango de fechas', () => {
    const envios: Envio[] = [
      crearEnvioBase({
        id: 'f1',
        codigoRastreo: 'POR-24931749-9',
        oficinaOrigen: 'Porlamar',
        estadoActual: 'Registrado',
        creadoEnIso: '2026-11-01T12:00:00.000Z',
      }),
      crearEnvioBase({
        id: 'f2',
        codigoRastreo: 'PAM-74051928-4',
        remitente: 'Sofía Méndez',
        oficinaOrigen: 'Pampatar',
        estadoActual: 'En reparto',
        creadoEnIso: '2026-11-05T12:00:00.000Z',
      }),
    ];

    expect(
      filtrarEnviosOperador(envios, {
        busqueda: 'sofía',
        estado: 'En reparto',
        oficina: 'Pampatar',
        fechaDesde: '2026-11-04',
        fechaHasta: '2026-11-06',
      })
    ).toHaveLength(1);

    expect(
      filtrarEnviosOperador(envios, {
        oficina: 'Juan Griego',
      })
    ).toHaveLength(0);
  });

  it('13. Valida códigos semilla y rechaza códigos mal formados', () => {
    expect(validarCodigoRastreo(' por-24931749-9 ')).toBe(true);
    expect(validarCodigoRastreo('POR-57190391-5')).toBe(true);
    expect(validarCodigoRastreo('JUA-38410256-7')).toBe(true);
    expect(validarCodigoRastreo('POR-61924830-3')).toBe(true);
    expect(validarCodigoRastreo('PAM-74051928-4')).toBe(true);
    expect(validarCodigoRastreo('PAM-10293847-6')).toBe(true);
    expect(validarCodigoRastreo('JUA-82736451-2')).toBe(true);
    expect(validarCodigoRastreo('POR-2493174')).toBe(false);
    expect(validarCodigoRastreo('POR')).toBe(false);
  });

  it('14. Genera matriz QR Versión 2 (25x25) válida con patrones de búsqueda y módulo fijo', () => {
    const matriz = generarMatrizQr('POR-24931749-9');
    expect(matriz).toHaveLength(25);
    expect(matriz[0]).toHaveLength(25);

    // Esquinas del finder pattern superior izquierdo (0..6, 0..6) y centro (3,3)
    expect(matriz[0][0]).toBe(true);
    expect(matriz[0][6]).toBe(true);
    expect(matriz[6][0]).toBe(true);
    expect(matriz[1][1]).toBe(false);
    expect(matriz[3][3]).toBe(true);

    // Finder superior derecho (0,18) e inferior izquierdo (18,0)
    expect(matriz[0][18]).toBe(true);
    expect(matriz[18][0]).toBe(true);

    // Módulo oscuro fijo (17, 8)
    expect(matriz[17][8]).toBe(true);
  });

  it('15. Genera SVG nítido para el comprobante y valida límites del QR', () => {
    const svg = generarQrSvg('POR-24931749-9', 148);
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox="0 0 33 33"');
    expect(svg).toContain('<rect');

    expect(() => generarMatrizQr('')).toThrow();
    expect(() => generarMatrizQr('A'.repeat(33))).toThrow();
  });
});
