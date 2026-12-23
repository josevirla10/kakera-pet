import { PetState } from './types';

export const STATE_PHRASES: Record<PetState, readonly string[]> = {
  idle: [
    'Acá estoy, lista para armar algo.',
    '¿Qué construimos hoy, che?',
    'Los fragmentos están tranquilos por ahora.'
  ],
  thinking: [
    'Mmm... buscando cómo encaja esto.',
    'A ver, déjame ordenar las piezas.',
    'Pensando la mejor vuelta...'
  ],
  coding: [
    '¡Escribiendo código prolijo!',
    'Encajando líneas de a una.',
    '¡Ojo con los detalles!'
  ],
  reading: [
    'Leyendo todo con lupa.',
    'Revisando archivos, bancame.',
    'Tomando nota de cada pieza.'
  ],
  terminal: [
    'Tirando comandos en la consola.',
    '¡Crucemos los dedos con este comando!',
    'A ver qué responde la terminal...'
  ],
  searching: [
    'Rastreando pistas por todos lados.',
    'Buscando esa pieza que falta.',
    '¡Explorando resultados!'
  ],
  needs_you: [
    '¡Che! Necesito tu permiso acá.',
    '¡Ey! Mirá esto antes de seguir.',
    'Frené por vos, ¿le damos OK?'
  ],
  error: [
    '¡Ay no! Se me rajó un cristal.',
    '¡Ups! Algo se rompió mal.',
    'Drama momentáneo... ¡ya lo miramos!'
  ],
  happy: [
    '¡Joyita! Quedó bárbaro.',
    '¡Listo el pollo!',
    'Todo encajó re bien.'
  ],
  celebrate: [
    '¡Espectacular! ¡Lo sacamos adelante!',
    '¡Qué turno épico, che!',
    '¡Cristal completo y mil chispas!'
  ],
  sleep: [
    'Zzz... avisame si me necesitás.',
    'Descansando los fragmentos...',
    'En modo siesta hasta la próxima.'
  ],
  greeting: [
    '¡Hola! ¿Arrancamos?',
    '¡Qué bueno verte por acá!',
    '¡Presente! Fragmentos en posición.'
  ]
};

export const FAREWELL_PHRASES: readonly string[] = [
  '¡Nos vemos! Guardé los fragmentos.',
  'Chau por ahora, ¡descansá!',
  'Sesión cerrada. ¡Hasta la próxima!'
];

export const CLICK_PHRASES: readonly string[] = [
  '¿Todo bien, che?',
  '¡Ey! No me despeines los cristales.',
  '¡Presente! ¿Necesitás una mano?',
  '¡Basta que me da cosquillas!',
  'Acá firme, observando cada pieza.',
  '¡Dale que sale hoy!'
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
