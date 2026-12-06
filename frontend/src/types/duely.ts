export type PlatformId = 'canvas' | 'prairielearn' | 'gradescope';

export interface Platform {
  id: PlatformId;
  name: string;
  abbr: string;
  host: string;
}

export type CalendarView = 'month' | 'week' | 'list';

export type AuthMode = 'signup' | 'login';

export interface ModalState {
  title: string;
  text: string;
  confirmText?: string;
  onConfirm?: () => void;
}
