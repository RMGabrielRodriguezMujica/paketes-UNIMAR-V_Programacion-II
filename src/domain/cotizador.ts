import { DesgloseTarifa, EntradaCotizacion } from '../types/envios';

const DIVISOR_VOLUMETRICO = 5000;
const RECARGO_EXPRES = 0.4;
const TASA_SEGURO = 0.02;

function redondearCentimos(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export function calcularPesoVolumetricoKg(
  largoCm: number,
  anchoCm: number,
  altoCm: number
): number {
  if (largoCm <= 0 || anchoCm <= 0 || altoCm <= 0) {
    throw new Error('Las dimensiones deben ser mayores que cero.');
  }
  const volumen = largoCm * anchoCm * altoCm;
  return redondearCentimos(volumen / DIVISOR_VOLUMETRICO);
}

export function calcularPesoCobradoKg(
  pesoRealKg: number,
  pesoVolumetricoKg: number
): number {
  if (pesoRealKg <= 0) {
    throw new Error('El peso real debe ser mayor que cero.');
  }
  return redondearCentimos(Math.max(pesoRealKg, pesoVolumetricoKg));
}

export function cotizarEnvio(entrada: EntradaCotizacion): DesgloseTarifa {
  if (entrada.valorDeclarado < 0) {
    throw new Error('El valor declarado no puede ser negativo.');
  }
  if (entrada.zona.tarifaBase < 0 || entrada.zona.precioPorKg < 0) {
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