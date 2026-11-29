/** Plazos de un toque para una tarea nueva. Una tarea sin fecha tiende a ocupar todo el tiempo
 * que encuentre; ofrecer plazos cortos y concretos hace que ponerle fecha cueste un clic. Cada
 * atajo vence a las 5 de la tarde, el cierre de la jornada en un despacho. */
export const DUE_SHORTCUTS = [
  { label: "Mañana", days: 1 },
  { label: "En 3 días", days: 3 },
  { label: "En una semana", days: 7 },
] as const;

const END_OF_DAY_HOUR = 17;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** El valor de un campo datetime-local, en la hora del navegador, `days` días después de `now`. */
export function dueInDays(days: number, now: Date = new Date()): string {
  const due = new Date(now);
  due.setDate(due.getDate() + days);
  due.setHours(END_OF_DAY_HOUR, 0, 0, 0);
  return `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}T${pad(END_OF_DAY_HOUR)}:00`;
}
