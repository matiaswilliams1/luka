// Guion y reloj de la entrada. La imagen y el sonido leen de aquí para ir siempre juntos. Tiempos en segundos.
export const M = {
  puertas: [0, .6, 1.2],   // cuándo arranca cada puerta
  cerrojo: .5, corre: 1.1, // gira la rueda y la puerta se corre
  marca: 2.3,              // aparece la línea de luz bajo el nombre
  vuelo: [3.3, 4.05],      // el nombre avanza y la app entra
};

/**
 * Reloj de la entrada: si el aparato se traba, lo espera y sigue donde iba. Nunca se salta un pedazo.
 * `suena(t)` programa el sonido desde t. Hacerlo tarda en un celular lento: se pide 150 ms antes y la imagen espera quieta.
 */
export function crearReloj(suena) {
  let base = 0, t = 0, marca = 0, previo = 0, trabas = 0, atraso = 0;
  const retoma = (ts) => { base = t; marca = ts + 150; atraso = 0; suena(t - .15); };
  return {
    get t() { return t; }, get anda() { return marca > 0; },
    /** Pasa al cuadro del milisegundo `ts`. Devuelve lo que tardó el cuadro; una traba no cuenta. */
    tic(ts) {
      let dt = ts - previo; const hueco = ts - Math.max(previo, marca); previo = ts;
      if (!marca) { dt = 0; retoma(ts); }
      else if (hueco > 100 && trabas++ < 12) { dt = 17; marca += hueco - 17; atraso += hueco; if (atraso > 150) retoma(ts); }
      t = base + Math.max(0, ts - marca) / 1000;
      return dt;
    },
    /** Se devuelve al segundo `x` y espera ahí hasta el próximo cuadro. */
    frena(x) { marca += (t - x) * 1000; t = x; },
  };
}
