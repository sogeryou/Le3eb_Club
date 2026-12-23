import { create } from 'zustand';
import type { PlayerApplicationType } from '@shared/playerApplications';

/** The game the application form is opened for, chosen on the Game Services page. */
export type PlayerGameTarget = {
  type: Extract<PlayerApplicationType, 'FIRST_PLAYER' | 'ADD_GAME' | 'EDIT_GAME_PROFILE'>;
  gameId: string;
  gameName: string;
  /** The reason the last application for this game was turned down, shown above the restored form. */
  rejectionReason: string | null;
};

export const usePlayerGameFlow = create<{ target: PlayerGameTarget | null; open: (target: PlayerGameTarget) => void }>(set => ({
  target: null,
  open: target => set({ target }),
}));

/** The service the service form is opened for: a new one on `gameId`, or an existing one to edit. */
export type PlayerServiceTarget = {
  gameId: string; gameName: string; service: import('@shared/playerApplications').PlayerServiceItem | null;
  /** Deleting `service` would leave this game with none while another approved game still has one. */
  lastOfGame?: boolean;
};

export const usePlayerServiceFlow = create<{ target: PlayerServiceTarget | null; open: (target: PlayerServiceTarget) => void }>(set => ({
  target: null,
  open: target => set({ target }),
}));
