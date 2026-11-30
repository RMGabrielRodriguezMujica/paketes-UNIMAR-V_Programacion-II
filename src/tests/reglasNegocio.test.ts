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
} from '../domain/reportesYReglas';
import {
  generarCodigoRastreo,
  validarCodigoRastreo,
} from '../domain/rastreoCodigo';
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
    oficinaOrigen: 'Oficina Central',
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
      dimensiones: { largo: 60, ancho: 50, alto: 40 }, // 24 kg cobrados
      valorDeclarado: 200,
      servicio: 'expres',
      incluirSeguro: true,
    });
    // Base 10 + (24 * 2.5 = 60) = 70
    // Exprés 40% de 70 = 28 -> subtotal 98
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
});