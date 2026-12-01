/**
 * Calcula el dígito verificador mediante suma ponderada alterna (3 y 1) módulo 10.
 */
function calcularDigitoVerificador(cuerpoNumerico: string): string {
  let suma = 0;
  for (let i = 0; i < cuerpoNumerico.length; i += 1) {
    const digito = Number(cuerpoNumerico[i]);
    const peso = i % 2 === 0 ? 3 : 1;
    suma += digito * peso;
  }
  const resto = suma % 10;
  return String((10 - resto) % 10);
}

/**
 * Normaliza un código ingresado por el usuario eliminando espacios laterales y pasando a mayúsculas.
 */
export function normalizarCodigoRastreo(codigo: string): string {
  return codigo.trim().toUpperCase();
}

/**
 * Genera un código con formato PRE-XXXXXXXX-D donde D es el dígito verificador.
 */
export function generarCodigoRastreo(prefijoOficina = 'ORI'): string {
  const prefijoLimpio = prefijoOficina
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .padEnd(3, 'X')
    .slice(0, 3);

  const aleatorio = Math.floor(10000000 + Math.random() * 90000000);
  const cuerpo = String(aleatorio);
  const digito = calcularDigitoVerificador(cuerpo);
  return `${prefijoLimpio}-${cuerpo}-${digito}`;
}

/**
 * Valida la estructura (AAA-8dígitos-1dígito) y el dígito verificador del código.
 */
export function validarCodigoRastreo(codigo: string): boolean {
  const normalizado = normalizarCodigoRastreo(codigo);
  const match = /^([A-Z]{3})-(\d{8})-(\d)$/.exec(normalizado);
  if (!match) {
    return false;
  }
  const cuerpo = match[2];
  const digitoIngresado = match[3];
  return calcularDigitoVerificador(cuerpo) === digitoIngresado;
}
