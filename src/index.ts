import { clearSession, getSession, setSession } from "./storage";
import type { AuthSession, LoginOptions, LogoutOptions, SwitchProfileOptions } from "./types";

export type AuthChangeListener = (session: AuthSession | null) => void;

const listeners = new Set<AuthChangeListener>();

function emitAuthChange(session: AuthSession | null) {
  for (const listener of listeners) {
    listener(session);
  }
}

export async function login(options: LoginOptions): Promise<{ pending: true; options: LoginOptions }> {
  return { pending: true, options };
}

export async function switchProfile(options: SwitchProfileOptions): Promise<{ pending: true; options: SwitchProfileOptions }> {
  return { pending: true, options };
}

export async function logout(_options?: LogoutOptions): Promise<void> {
  clearSession();
  emitAuthChange(null);
}

export { getSession, setSession, clearSession };
export type { AuthSession, LoginOptions, LogoutOptions, SwitchProfileOptions };

export function setSessionAndNotify(session: AuthSession) {
  setSession(session);
  emitAuthChange(session);
}

export function onAuthChange(listener: AuthChangeListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
