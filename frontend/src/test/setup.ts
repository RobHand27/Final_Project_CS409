import { transferableAbortController } from 'node:util';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Router Requests use Node's fetch implementation, which requires Node's AbortSignal.
const controller = transferableAbortController();
globalThis.AbortController = controller.constructor as typeof AbortController;
globalThis.AbortSignal = controller.signal.constructor as typeof AbortSignal;

const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: Window } };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: jsdom.window.localStorage });

afterEach(() => {
  cleanup();
  localStorage.clear();
});
