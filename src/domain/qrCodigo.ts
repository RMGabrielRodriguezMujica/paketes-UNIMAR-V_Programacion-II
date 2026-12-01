/**
 * Generador puro de códigos QR (ISO/IEC 18004, Versión 2, Nivel L: 25x25 módulos)
 * sin dependencias externas. Soporta hasta 32 bytes en modo Byte (UTF-8).
 */

const TAMANO_V2 = 25;
const DATA_CODEWORDS_V2_L = 34;
const ECC_CODEWORDS_V2_L = 10;
const MAX_BYTES_V2_L = 32;

// Tablas log/exp para el campo de Galois GF(256) con polinomio primitivo 0x11D.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let valor = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = valor;
    GF_LOG[valor] = i;
    valor <<= 1;
    if (valor & 0x100) {
      valor ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMultiplicar(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function construirPolinomioGenerador(grado: number): number[] {
  let poli = [1];
  for (let i = 0; i < grado; i += 1) {
    const siguiente = new Array<number>(poli.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poli.length; j += 1) {
      siguiente[j] ^= poli[j];
      siguiente[j + 1] ^= gfMultiplicar(poli[j], factor);
    }
    poli = siguiente;
  }
  return poli;
}

function calcularReedSolomon(datos: number[], cantidadEcc: number): number[] {
  const gen = construirPolinomioGenerador(cantidadEcc);
  const resto = new Array<number>(datos.length + cantidadEcc).fill(0);
  for (let i = 0; i < datos.length; i += 1) {
    resto[i] = datos[i];
  }

  for (let i = 0; i < datos.length; i += 1) {
    const coef = resto[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        resto[i + j] ^= gfMultiplicar(gen[j], coef);
      }
    }
  }

  return resto.slice(datos.length);
}

function codificarDatosV2L(texto: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(texto));
  if (bytes.length === 0) {
    throw new Error('El contenido para el código QR no puede estar vacío.');
  }
  if (bytes.length > MAX_BYTES_V2_L) {
    throw new Error(
      `El contenido del QR supera el límite de ${MAX_BYTES_V2_L} bytes.`
    );
  }

  const bits: number[] = [];
  const pushBits = (valor: number, longitud: number) => {
    for (let i = longitud - 1; i >= 0; i -= 1) {
      bits.push((valor >> i) & 1);
    }
  };

  // Indicador de modo Byte (0100) + longitud en 8 bits para Versión 2.
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const byte of bytes) {
    pushBits(byte, 8);
  }

  const maxBits = DATA_CODEWORDS_V2_L * 8;
  const terminador = Math.min(4, maxBits - bits.length);
  pushBits(0, terminador);

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) {
      byte = (byte << 1) | bits[i + b];
    }
    codewords.push(byte);
  }

  let alterno = true;
  while (codewords.length < DATA_CODEWORDS_V2_L) {
    codewords.push(alterno ? 0xec : 0x11);
    alterno = !alterno;
  }

  return codewords;
}

function crearMatrizBase(): {
  matriz: boolean[][];
  reservado: boolean[][];
} {
  const matriz = Array.from({ length: TAMANO_V2 }, () =>
    new Array<boolean>(TAMANO_V2).fill(false)
  );
  const reservado = Array.from({ length: TAMANO_V2 }, () =>
    new Array<boolean>(TAMANO_V2).fill(false)
  );

  const ponerModulo = (fila: number, col: number, oscuro: boolean) => {
    matriz[fila][col] = oscuro;
    reservado[fila][col] = true;
  };

  const dibujarFinder = (top: number, left: number) => {
    for (let df = -1; df <= 7; df += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const f = top + df;
        const c = left + dc;
        if (f < 0 || f >= TAMANO_V2 || c < 0 || c >= TAMANO_V2) continue;
        const esSeparador = df === -1 || df === 7 || dc === -1 || dc === 7;
        const esBorde = df === 0 || df === 6 || dc === 0 || dc === 6;
        const esCentro = df >= 2 && df <= 4 && dc >= 2 && dc <= 4;
        ponerModulo(f, c, !esSeparador && (esBorde || esCentro));
      }
    }
  };

  // Tres patrones de búsqueda (esquinas superior izquierda, superior derecha e inferior izquierda).
  dibujarFinder(0, 0);
  dibujarFinder(0, TAMANO_V2 - 7);
  dibujarFinder(TAMANO_V2 - 7, 0);

  // Patrón de alineación de Versión 2 centrado en (18, 18).
  for (let df = -2; df <= 2; df += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const esBorde = Math.abs(df) === 2 || Math.abs(dc) === 2;
      const esCentro = df === 0 && dc === 0;
      ponerModulo(18 + df, 18 + dc, esBorde || esCentro);
    }
  }

  // Patrones de sincronización (timing) en fila 6 y columna 6.
  for (let i = 8; i <= TAMANO_V2 - 9; i += 1) {
    const oscuro = i % 2 === 0;
    ponerModulo(6, i, oscuro);
    ponerModulo(i, 6, oscuro);
  }

  // Módulo oscuro fijo (4 * versión + 9, 8) = (17, 8).
  ponerModulo(17, 8, true);

  // Reservar posiciones de información de formato.
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      reservado[8][i] = true;
      reservado[i][8] = true;
    }
  }
  for (let i = TAMANO_V2 - 8; i < TAMANO_V2; i += 1) {
    reservado[8][i] = true;
  }
  for (let i = TAMANO_V2 - 7; i < TAMANO_V2; i += 1) {
    reservado[i][8] = true;
  }

  return { matriz, reservado };
}

function colocarDatos(
  matriz: boolean[][],
  reservado: boolean[][],
  flujoBits: number[]
): void {
  let idxBit = 0;
  let subiendo = true;

  for (let col = TAMANO_V2 - 1; col > 0; col -= 2) {
    if (col === 6) {
      col -= 1;
    }

    for (let paso = 0; paso < TAMANO_V2; paso += 1) {
      const fila = subiendo ? TAMANO_V2 - 1 - paso : paso;
      for (let offset = 0; offset < 2; offset += 1) {
        const c = col - offset;
        if (!reservado[fila][c]) {
          matriz[fila][c] = idxBit < flujoBits.length ? flujoBits[idxBit] === 1 : false;
          idxBit += 1;
        }
      }
    }

    subiendo = !subiendo;
  }
}

function cumpleMascara(idMascara: number, fila: number, col: number): boolean {
  switch (idMascara) {
    case 0:
      return (fila + col) % 2 === 0;
    case 1:
      return fila % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (fila + col) % 3 === 0;
    case 4:
      return (Math.floor(fila / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((fila * col) % 2) + ((fila * col) % 3) === 0;
    case 6:
      return (((fila * col) % 2) + ((fila * col) % 3)) % 2 === 0;
    default:
      return (((fila + col) % 2) + ((fila * col) % 3)) % 2 === 0;
  }
}

function calcularBitsFormatoNivelL(idMascara: number): number {
  // Nivel L = 01; BCH (15,5) con polinomio 0x537 y máscara final 0x5412.
  const datos = (0b01 << 3) | (idMascara & 0b111);
  let rem = datos << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((datos << 10) | rem) ^ 0x5412;
}

function escribirFormato(matriz: boolean[][], idMascara: number): void {
  const formato = calcularBitsFormatoNivelL(idMascara);
  const bit = (pos: number) => ((formato >> pos) & 1) === 1;

  const coords1: ReadonlyArray<[number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  const coords2: ReadonlyArray<[number, number]> = [
    [24, 8],
    [23, 8],
    [22, 8],
    [21, 8],
    [20, 8],
    [19, 8],
    [18, 8],
    [8, 17],
    [8, 18],
    [8, 19],
    [8, 20],
    [8, 21],
    [8, 22],
    [8, 23],
    [8, 24],
  ];

  for (let i = 0; i < 15; i += 1) {
    const val = bit(14 - i);
    const [f1, c1] = coords1[i];
    const [f2, c2] = coords2[i];
    matriz[f1][c1] = val;
    matriz[f2][c2] = val;
  }
}

function calcularPenalizacion(matriz: boolean[][]): number {
  let puntos = 0;

  // Regla 1: 5 o más módulos consecutivos del mismo color en filas o columnas.
  for (let i = 0; i < TAMANO_V2; i += 1) {
    let runFila = 1;
    let runCol = 1;
    for (let j = 1; j < TAMANO_V2; j += 1) {
      if (matriz[i][j] === matriz[i][j - 1]) {
        runFila += 1;
        if (runFila === 5) puntos += 3;
        else if (runFila > 5) puntos += 1;
      } else {
        runFila = 1;
      }

      if (matriz[j][i] === matriz[j - 1][i]) {
        runCol += 1;
        if (runCol === 5) puntos += 3;
        else if (runCol > 5) puntos += 1;
      } else {
        runCol = 1;
      }
    }
  }

  // Regla 2: bloques 2x2 del mismo color.
  for (let f = 0; f < TAMANO_V2 - 1; f += 1) {
    for (let c = 0; c < TAMANO_V2 - 1; c += 1) {
      const v = matriz[f][c];
      if (
        v === matriz[f][c + 1] &&
        v === matriz[f + 1][c] &&
        v === matriz[f + 1][c + 1]
      ) {
        puntos += 3;
      }
    }
  }

  return puntos;
}

/**
 * Genera la matriz booleana (true = módulo oscuro) de un código QR Versión 2 Nivel L (25x25).
 */
export function generarMatrizQr(texto: string): boolean[][] {
  const dataCodewords = codificarDatosV2L(texto);
  const eccCodewords = calcularReedSolomon(dataCodewords, ECC_CODEWORDS_V2_L);
  const todosCodewords = [...dataCodewords, ...eccCodewords];

  const flujoBits: number[] = [];
  for (const cw of todosCodewords) {
    for (let b = 7; b >= 0; b -= 1) {
      flujoBits.push((cw >> b) & 1);
    }
  }
  // 7 bits de relleno requeridos para Versión 2.
  for (let i = 0; i < 7; i += 1) {
    flujoBits.push(0);
  }

  const { matriz: base, reservado } = crearMatrizBase();
  colocarDatos(base, reservado, flujoBits);

  let mejorMatriz = base;
  let mejorPenalizacion = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidata = base.map((fila, f) =>
      fila.map((valor, c) =>
        !reservado[f][c] && cumpleMascara(mask, f, c) ? !valor : valor
      )
    );
    escribirFormato(candidata, mask);
    const penalizacion = calcularPenalizacion(candidata);
    if (penalizacion < mejorPenalizacion) {
      mejorPenalizacion = penalizacion;
      mejorMatriz = candidata;
    }
  }

  return mejorMatriz;
}

/**
 * Genera un SVG vectorial nítido con margen silencioso (quiet zone) de 4 módulos.
 */
export function generarQrSvg(texto: string, tamanoPx = 156): string {
  const matriz = generarMatrizQr(texto);
  const quiet = 4;
  const totalModulos = matriz.length + quiet * 2;
  const rects: string[] = [];

  for (let f = 0; f < matriz.length; f += 1) {
    for (let c = 0; c < matriz[f].length; c += 1) {
      if (matriz[f][c]) {
        rects.push(`<rect x="${c + quiet}" y="${f + quiet}" width="1" height="1" />`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanoPx}" height="${tamanoPx}" viewBox="0 0 ${totalModulos} ${totalModulos}" shape-rendering="crispEdges" role="img" aria-label="Código QR de rastreo ${texto}"><rect width="100%" height="100%" fill="#ffffff" /><g fill="#0f172a">${rects.join('')}</g></svg>`;
}
