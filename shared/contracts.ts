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
  /** What `hourlyRate` is charged per. */
  serviceUnit?: import('./serviceUnits.js').ServiceUnit;
  availability: 'ONLINE' | 'OFFLINE' | 'BUSY';
  rating: number | null;
  completedOrderCount: number;
  services?: { id: string; name: string; unitPrice: number; unit: string }[];
  /** Approved voice greeting for rows that show the companion as a whole; null when none is recorded. */
  voice?: { url: string; durationSec: number } | null;
  /** Approved game profiles. `voice` is that game's greeting. */
  games?: { gameId: string; voice?: { url: string; durationSec: number } | null; services: { id: string; legacyServiceId?: string }[] }[];
  reviews?: { id: string; rating: number; content: string; accountDeleted?: boolean; createdAt: number; displayName: string | null; avatarUrl: string | null }[];
}

/** Carried by every row of GET /api/orders and by GET /api/orders/:id, next to the stored order fields. */
export interface OrderServiceFields {
  /** What `quantity` counts and `unitPrice` is charged per. */
  serviceUnit: import('./serviceUnits.js').ServiceUnit;
  /** Both parties confirmed the start. Null until then. */
  serviceStartedAt: number | null;
  /** The order left "in service" (proof handed in, completed, stopped or cancelled). Null until then. */
  autoConfirmAt?: number;
  completionReminderSentAt?: number;
  serviceEndedAt: number | null;
  /** Which side of the order the signed-in user is on. */
  viewerRole: 'buyer' | 'companion';
}

export type DirectoryGame = Game & { onlineCompanions: number };
