// Guion y reloj de la entrada. La imagen y el sonido leen de aquí para ir siempre juntos. Tiempos en segundos.
export const M = {
  pulso: [0, .85],         // la luz corre por la avenida hacia el centro
  traza: [.82, 1.3],       // sube y dibuja la L como un hilo de neón
  infla: [1.26, 1.66],     // el hilo se infla y se vuelve perla
  lanza: 1.05,             // la moneda sale disparada de la ciudad
  cima: 1.8,               // arriba, da la vuelta y muestra el «1.000»
  golpe: 2.2,              // cae en la L: onda, chispas y la ciudad se enciende
  botes: [2.5, 2.68, 2.78],
  letras: 2.3, paso: .07,  // las cinco letras del nombre
  brillo: 2.88,            // un destello recorre la L y la moneda
  vuelo: [3.3, 4.05],      // la L se cierra en anillo, la moneda se voltea y aterriza en el reloj
  bolas: 4.15,             // las bolitas del reloj, una por una
  fin: 4.5,
};

/** Muchos celulares no dejan sonar nada hasta que la persona toca: ahí la animación espera ese toque para salir con sonido. Nunca para siempre: a los 6 s, o medio segundo después del toque, sale aunque sea callada. */
export const esperaToque = (suena, ahora, nace, toco) => !suena && ahora < (toco ? toco + 500 : nace + 6000);

/**
 * Reloj de la entrada: si el aparato se traba, lo espera y sigue donde iba. Nunca se salta un pedazo.
 * `suena(t)` programa el sonido desde t. Hacerlo tarda en un celular lento: se pide 150 ms antes y la imagen espera quieta.
 */
export function crearReloj(base, suena) {
  let t = base, marca = 0, previo = 0, vel = 1, trabas = 0, atraso = 0;
  const retoma = (ts) => { base = t; marca = ts + 150; atraso = 0; suena(t - .15); };
  return {
    get t() { return t; }, get vel() { return vel; }, get anda() { return marca > 0; },
    /** Pasa al cuadro del milisegundo `ts`. Devuelve lo que tardó el cuadro; una traba no cuenta. */
    tic(ts) {
      let dt = ts - previo; const hueco = ts - Math.max(previo, marca); previo = ts;
      if (!marca) { dt = 0; retoma(ts); }
      else if (hueco > 100 && trabas++ < 12) { dt = 17; marca += hueco - 17; atraso += hueco; if (atraso > 150 && vel === 1) retoma(ts); }
      t = base + Math.max(0, ts - marca) / 1000 * vel;
      return dt;
    },
    /** Se devuelve al segundo `x` y espera ahí hasta el próximo cuadro. */
    frena(x) { marca += (t - x) * 1000 / vel; t = x; },
    /** Pasa al segundo `x`, o sigue si ya iba más adelante, y termina más rápido. */
    salta(x, ts) { base = t = Math.max(t, x); marca = ts; vel = 1.5; },
  };
}
