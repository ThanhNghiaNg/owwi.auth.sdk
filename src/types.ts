export type AuthScope = "account" | "profile";
export type ResponseMode = "postMessage" | "redirect";

export interface ProfileSummary {
  id: string;
  name: string;
}

export interface AccountSummary {
  id: string;
  email?: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken?: string;
  tokenType: "Bearer";
  expiresAt: string;
  scope: AuthScope;
  selectedProfile?: ProfileSummary;
  account?: AccountSummary;
  state?: string;
}

export interface LoginOptions {
  authBaseUrl: string;
  clientId: string;
  redirectUri: string;
  scope: AuthScope;
  responseMode?: ResponseMode;
  locale?: string;
  theme?: string;
  timeoutMs?: number;
}

export interface SwitchProfileOptions extends Omit<LoginOptions, "scope"> {
  scope?: AuthScope;
}

export interface LogoutOptions {
  remote?: boolean;
}
