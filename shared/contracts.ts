import type { Game } from "./types.js";

export interface AuthUser {
  id: string;
  username: string;
  avatarUrl?: string | null;
  email: string;
  role: 'USER' | 'PLAYER' | 'ADMIN';
  adminRoleTemplate?: string;
  permissions?: string[];
  hasPassword?: boolean;
}

export interface AuthSession {
  token: string;
  refreshToken?: string;
  legacyToken?: string;
  user: AuthUser;
}

export type DeletionLogin = { kind: 'deletion'; cancellationToken: string | null; executeAfter: number };
export type DeletionRequestLogin = { kind: 'deletion-request'; deletionToken: string; accountStatus: 'FROZEN' | 'RISK_HOLD' };
export type LoginResult = AuthSession | DeletionLogin | DeletionRequestLogin;

export type WelcomeResult =
  | DeletionLogin
  | DeletionRequestLogin
  | { kind: 'session'; session: AuthSession }
  | { kind: 'profile' | 'confirm-google' | 'confirm-apple'; ticket: string; email: string };
export type RegistrationProfile = { username: string; gender: 'M' | 'F'; country: string; birthDate: string };

export interface PublicCompanion {
  gamePreferences?: Partial<Record<import('./gameOptions.js').GameField, string>>;
  id: string;
  userId?: string;
  gameId: string;
  reviewCount: number;
  gameName: string;
  displayName: string;
  avatarUrl: string | null;
  intro: string;
  hourlyRate: number;
  availability: 'ONLINE' | 'OFFLINE' | 'BUSY';
  rating: number | null;
  completedOrderCount: number;
  services?: { id: string; name: string; unitPrice: number; unit: string }[];
  reviews?: { id: string; rating: number; content: string; accountDeleted?: boolean; createdAt: number; displayName: string | null; avatarUrl: string | null }[];
}

export type DirectoryGame = Game & { onlineCompanions: number };
