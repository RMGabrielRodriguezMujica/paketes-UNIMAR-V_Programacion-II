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
  
  export function validarCodigoRastreo(codigo: string): boolean {
    const normalizado = codigo.trim().toUpperCase();
    const match = /^([A-Z]{3})-(\d{8})-(\d)$/.exec(normalizado);
    if (!match) {
      return false;
    }
    const cuerpo = match[2];
    const digitoIngresado = match[3];
    return calcularDigitoVerificador(cuerpo) === digitoIngresado;
  }