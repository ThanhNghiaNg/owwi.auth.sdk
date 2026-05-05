import { clearSession, getSession, setSession } from "./storage";
import type { AuthSession, LoginOptions, LogoutOptions, SwitchProfileOptions } from "./types";

export type AuthChangeListener = (session: AuthSession | null) => void;

type AuthErrorCode =
  | "popup_blocked"
  | "popup_closed"
  | "timeout"
  | "invalid_origin"
  | "invalid_state"
  | "malformed_payload"
  | "access_denied";

export class OwwiAuthError extends Error {
  code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = "OwwiAuthError";
    this.code = code;
  }
}

export interface AuthResult extends AuthSession {
  state: string;
}

const listeners = new Set<AuthChangeListener>();
const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_POPUP_FEATURES = "popup=yes,width=460,height=780,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes";

function emitAuthChange(session: AuthSession | null) {
  for (const listener of listeners) {
    listener(session);
  }
}

function generateState() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `owwi_${crypto.randomUUID()}`;
  }
  return `owwi_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildAuthorizeUrl(options: LoginOptions | SwitchProfileOptions, state: string, prompt?: string) {
  const url = new URL("/oauth/authorize", options.authBaseUrl);
  url.searchParams.set("clientId", options.clientId);
  url.searchParams.set("redirectUri", options.redirectUri);
  url.searchParams.set("scope", options.scope || "profile");
  url.searchParams.set("state", state);
  url.searchParams.set("responseMode", options.responseMode || "postMessage");
  if (typeof window !== "undefined") {
    url.searchParams.set("origin", window.location.origin);
  }
  if (options.locale) url.searchParams.set("locale", options.locale);
  if (options.theme) url.searchParams.set("theme", options.theme);
  if (prompt) url.searchParams.set("prompt", prompt);
  return url.toString();
}

function validateAuthPayload(payload: unknown, expectedState: string): AuthResult {
  if (!payload || typeof payload !== "object") {
    throw new OwwiAuthError("malformed_payload", "Auth completion payload is missing or invalid.");
  }

  const record = payload as Record<string, unknown>;
  if (record.ok === false) {
    const error = (record.error || {}) as Record<string, unknown>;
    throw new OwwiAuthError("access_denied", String(error.message || "Auth flow was denied."));
  }

  if (record.state !== expectedState) {
    throw new OwwiAuthError("invalid_state", "Auth state does not match the pending request.");
  }

  if (typeof record.accessToken !== "string" || typeof record.tokenType !== "string" || typeof record.expiresAt !== "string" || typeof record.scope !== "string") {
    throw new OwwiAuthError("malformed_payload", "Auth completion payload is missing required token fields.");
  }

  return {
    accessToken: record.accessToken,
    refreshToken: typeof record.refreshToken === "string" ? record.refreshToken : undefined,
    tokenType: record.tokenType as "Bearer",
    expiresAt: record.expiresAt,
    scope: record.scope as AuthSession["scope"],
    selectedProfile: record.selectedProfile as AuthSession["selectedProfile"],
    account: record.account as AuthSession["account"],
    state: String(record.state),
  };
}

async function runPopupFlow(options: LoginOptions | SwitchProfileOptions, prompt?: string): Promise<AuthResult> {
  if (typeof window === "undefined") {
    throw new OwwiAuthError("malformed_payload", "Browser environment is required for popup auth.");
  }

  const state = generateState();
  const authorizeUrl = buildAuthorizeUrl(options, state, prompt);
  const expectedOrigin = new URL(options.authBaseUrl).origin;
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const popup = window.open(authorizeUrl, "owwi-auth", DEFAULT_POPUP_FEATURES);

  if (!popup) {
    throw new OwwiAuthError("popup_blocked", "Popup was blocked by the browser.");
  }

  return await new Promise<AuthResult>((resolve, reject) => {
    let settled = false;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", handleMessage);
      window.clearTimeout(timeoutId);
      window.clearInterval(closePollId);
      callback();
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== expectedOrigin) {
        finish(() => reject(new OwwiAuthError("invalid_origin", `Unexpected auth message origin: ${event.origin}`)));
        return;
      }

      try {
        const session = validateAuthPayload(event.data, state);
        setSession(session);
        emitAuthChange(session);
        finish(() => resolve(session));
      } catch (error) {
        finish(() => reject(error));
      }
    };

    const timeoutId = window.setTimeout(() => {
      try {
        popup.close();
      } catch {
        // no-op
      }
      finish(() => reject(new OwwiAuthError("timeout", "Auth popup did not complete in time.")));
    }, timeoutMs);

    const closePollId = window.setInterval(() => {
      if (popup.closed) {
        finish(() => reject(new OwwiAuthError("popup_closed", "Auth popup was closed before completion.")));
      }
    }, 500);

    window.addEventListener("message", handleMessage);
  });
}

export async function login(options: LoginOptions): Promise<AuthResult> {
  return runPopupFlow(options, "login");
}

export async function switchProfile(options: SwitchProfileOptions): Promise<AuthResult> {
  return runPopupFlow({ ...options, scope: options.scope || "profile" }, "switch_profile");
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
