import { colombiaDay } from "./dates.ts";

/** Plazos de un toque para una tarea nueva. Una tarea sin fecha tiende a ocupar todo el tiempo
 * que encuentre; ofrecer plazos cortos y concretos hace que ponerle fecha cueste un clic. Cada
 * atajo vence a las 5 de la tarde, el cierre de la jornada en un despacho. */
export const DUE_SHORTCUTS = [
  { label: "Mañana", days: 1 },
  { label: "En 3 días", days: 3 },
  { label: "En una semana", days: 7 },
] as const;

/** Fecha y hora que se muestran en el formulario, según el calendario de Colombia. */
export function dueInDays(days: number, now: Date = new Date()): string {
  const due = new Date(`${colombiaDay(now)}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + days);
  return `${due.toISOString().slice(0, 10)}T17:00`;
}

/** Convierte la hora de Colombia del formulario a un instante para la API. */
export function colombiaDeadline(value: string): string | null {
  const deadline = new Date(`${value}-05:00`);
  return Number.isFinite(deadline.getTime()) ? deadline.toISOString() : null;
}
