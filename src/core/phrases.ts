import { PetState } from './types';

/**
 * Frases por defecto en español latino neutro (fallback si no se carga `media/locales/*.json`).
 */
export const STATE_PHRASES: Record<PetState, readonly string[]> = {
  idle: [
    'Aquí estoy, lista para empezar.',
    '¿Qué construimos hoy?',
    'Todo tranquilo por ahora.'
  ],
  thinking: [
    'Mmm... buscando cómo encaja esto.',
    'A ver, déjame ordenar las piezas.',
    'Pensando la mejor opción...'
  ],
  coding: [
    '¡Escribiendo código limpio!',
    'Encajando líneas una por una.',
    '¡Cuidando cada detalle!'
  ],
  reading: [
    'Leyendo todo con atención.',
    'Revisando archivos, un momento.',
    'Tomando nota de cada pieza.'
  ],
  terminal: [
    'Ejecutando comandos en la consola.',
    '¡Veamos qué responde la terminal!',
    'Corriendo procesos...'
  ],
  searching: [
    'Buscando pistas por todos lados.',
    'Encontrando la pieza que falta.',
    '¡Explorando resultados!'
  ],
  needs_you: [
    '¡Oye! Necesito tu permiso aquí.',
    '¡Mira esto antes de continuar!',
    'Me detuve por ti, ¿continuamos?'
  ],
  error: [
    '¡Oh no! Algo salió mal.',
    '¡Ups! Parece que algo falló.',
    'Pequeño drama... ¡ya lo revisamos!'
  ],
  happy: [
    '¡Genial! Quedó excelente.',
    '¡Listo!',
    'Todo encajó muy bien.'
  ],
  celebrate: [
    '¡Increíble! ¡Lo logramos!',
    '¡Qué gran turno!',
    '¡Todo completo y funcionando!'
  ],
  sleep: [
    'Zzz... avísame si me necesitas.',
    'Descansando un poco...',
    'En modo siesta hasta la próxima.'
  ],
  greeting: [
    '¡Hola! ¿Empezamos?',
    '¡Qué bueno verte por aquí!',
    '¡Lista para ayudarte!'
  ]
};

export const FAREWELL_PHRASES: readonly string[] = [
  '¡Nos vemos! Guardé todo por hoy.',
  'Hasta luego, ¡descansa!',
  'Sesión cerrada. ¡Hasta la próxima!'
];

export const CLICK_PHRASES: readonly string[] = [
  '¿Todo bien?',
  '¡Oye! No me despeines.',
  '¡Presente! ¿Necesitas una mano?',
  '¡Eso hace cosquillas!',
  'Aquí sigo, atenta a cada detalle.',
  '¡Vamos que hoy sale!'
];

export function pickPhrase(list: readonly string[], seed?: number): string {
  if (list.length === 0) {
    return '';
  }
  const index =
    typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % list.length
      : Math.floor(Math.random() * list.length);
  return list[index];
}
