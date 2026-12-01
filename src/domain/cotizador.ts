import { DesgloseTarifa, EntradaCotizacion } from '../types/envios';

const DIVISOR_VOLUMETRICO = 5000;
const RECARGO_EXPRES = 0.4;
const TASA_SEGURO = 0.02;

function redondearCentimos(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function esNumeroValido(valor: number): boolean {
  return typeof valor === 'number' && Number.isFinite(valor);
}

/**
 * Calcula el peso volumétrico en kg usando el divisor estándar (5000).
 */
export function calcularPesoVolumetricoKg(
  largoCm: number,
  anchoCm: number,
  altoCm: number
): number {
  if (
    !esNumeroValido(largoCm) ||
    !esNumeroValido(anchoCm) ||
    !esNumeroValido(altoCm) ||
    largoCm <= 0 ||
    anchoCm <= 0 ||
    altoCm <= 0
  ) {
    throw new Error('Las dimensiones deben ser números mayores que cero.');
  }
  const volumen = largoCm * anchoCm * altoCm;
  return redondearCentimos(volumen / DIVISOR_VOLUMETRICO);
}

/**
 * Determina el peso a cobrar tomando el mayor entre el peso real y el volumétrico.
 */
export function calcularPesoCobradoKg(
  pesoRealKg: number,
  pesoVolumetricoKg: number
): number {
  if (!esNumeroValido(pesoRealKg) || pesoRealKg <= 0) {
    throw new Error('El peso real debe ser un número mayor que cero.');
  }
  if (!esNumeroValido(pesoVolumetricoKg) || pesoVolumetricoKg <= 0) {
    throw new Error('El peso volumétrico debe ser mayor que cero.');
  }
  return redondearCentimos(Math.max(pesoRealKg, pesoVolumetricoKg));
}

/**
 * Calcula el desglose completo de la tarifa del envío.
 */
export function cotizarEnvio(entrada: EntradaCotizacion): DesgloseTarifa {
  if (!esNumeroValido(entrada.valorDeclarado) || entrada.valorDeclarado < 0) {
    throw new Error('El valor declarado no puede ser negativo.');
  }
  if (
    !esNumeroValido(entrada.zona.tarifaBase) ||
    !esNumeroValido(entrada.zona.precioPorKg) ||
    entrada.zona.tarifaBase < 0 ||
    entrada.zona.precioPorKg < 0
  ) {
    throw new Error('Las tarifas de la zona no pueden ser negativas.');
  }

  const pesoVolumetricoKg = calcularPesoVolumetricoKg(
    entrada.dimensiones.largo,
    entrada.dimensiones.ancho,
    entrada.dimensiones.alto
  );
  const pesoCobradoKg = calcularPesoCobradoKg(
    entrada.pesoRealKg,
    pesoVolumetricoKg
  );

  const tarifaBase = redondearCentimos(entrada.zona.tarifaBase);
  const costoPorPeso = redondearCentimos(
    pesoCobradoKg * entrada.zona.precioPorKg
  );
  const subtotalBase = redondearCentimos(tarifaBase + costoPorPeso);

  const recargoExpres =
    entrada.servicio === 'expres'
      ? redondearCentimos(subtotalBase * RECARGO_EXPRES)
      : 0;

  const costoSeguro = entrada.incluirSeguro
    ? redondearCentimos(entrada.valorDeclarado * TASA_SEGURO)
    : 0;

  const total = redondearCentimos(subtotalBase + recargoExpres + costoSeguro);

  return {
    pesoRealKg: redondearCentimos(entrada.pesoRealKg),
    pesoVolumetricoKg,
    pesoCobradoKg,
    tarifaBase,
    costoPorPeso,
    subtotalBase,
    recargoExpres,
    costoSeguro,
    total,
  };
}
