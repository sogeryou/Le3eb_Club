import { describe, expect, it } from 'vitest';
import {
  PLAYER_APPLICATION_ERROR_CODES as E,
  PlayerApplicationSubmitInputSchema,
  type PlayerDraftDetail,
  type PlayerGameEdit,
  type PlayerGamePolicy,
  type PlayerGameSummary,
} from '../../shared/playerApplications';
import { playerAr, playerEn, playerTr } from '../../client/i18n/playerMessages';
import { AgencyApiError } from '../../client/services/agencyApi';
import {
  checkPlayerForm,
  classifyPlayerFailure,
  emptyPlayerGameForm,
  playerFormFrom,
  playerGameState,
  playerSubmitInput,
  type PlayerGameForm,
} from '../../client/original/player/playerApplicationModel';

const policy: PlayerGamePolicy = {
  gameId: 'pubg', gameName: 'PUBG Mobile', region: 'ar', policyVersion: 'p1', enabled: true,
  fields: [{ field: 'rank', visible: true, required: true, options: ['Gold', 'Ace'] }, { field: 'style', visible: true, required: false }],
  screenshotRequired: true, voiceGreetingRequired: false, allowedUnits: ['hour', 'match'],
  priceRanges: [{ unit: 'hour', minCoins: 10, maxCoins: 500, enabled: true }, { unit: 'match', minCoins: 5, maxCoins: 50, enabled: false }],
  maxServicesPerGame: 1, usedServiceCount: 0, remainingServiceSlots: 1,
};

function game(patch: Partial<PlayerGameSummary> = {}): PlayerGameSummary {
  return {
    playerGameId: 'pg1', playerId: 'p1', gameId: 'pubg', gameName: 'PUBG Mobile', status: 'APPROVED', approvedProfileVersion: 1,
    pendingApplicationId: null, pendingApplicationVersion: null, latestRejectionReason: null, coverUrl: null, coverIntro: 'hi',
    services: [], maxServicesPerGame: 1, ...patch,
  };
}

function filled(): PlayerGameForm {
  const form = emptyPlayerGameForm();
  form.details.rank = 'Gold';
  form.details.introduction = 'Calm player, good comms';
  form.screenshotKeys = ['player_game_screenshot/u1/a.png'];
  form.coverImageKey = 'player_cover/u1/c.png';
  form.coverIntro = 'Duo partner';
  form.service = { name: 'Ranked duo', description: 'Climb together', unit: 'hour', price: '50' };
  form.rulesAccepted = true;
  return form;
}

describe('player game state', () => {
  it('tells first-review, refusals and pending edits apart', () => {
    expect(playerGameState(game({ status: 'PENDING_REVIEW' }))).toEqual({ kind: 'pending' });
    expect(playerGameState(game({ status: 'REJECTED', latestRejectionReason: 'blurry' }))).toEqual({ kind: 'rejected', reason: 'blurry' });
    expect(playerGameState(game({ pendingApplicationId: 'a1' }))).toEqual({ kind: 'editPending' });
    expect(playerGameState(game({ latestRejectionReason: 'no' }))).toEqual({ kind: 'editRejected', reason: 'no' });
    expect(playerGameState(game())).toEqual({ kind: 'live' });
  });
});

describe('player form', () => {
  it('restores a refused draft with its screenshots and service', () => {
    const draft = {
      draftId: 'd1', version: 3, type: 'ADD_GAME', gameId: 'pubg', step: 4, status: 'DRAFT', savedAt: 1,
      form: { type: 'ADD_GAME', gameId: 'pubg', step: 4,
        gameDetails: { rank: 'Ace', introduction: 'Hello there friend', screenshotKeys: ['k1', 'k2'] },
        presentation: { coverImageKey: 'c1', coverIntro: 'cap' },
        services: [{ name: 'Duo', description: 'd', unit: 'hour', unitPrice: 40 }] },
    } as PlayerDraftDetail;
    const form = playerFormFrom({ draft });
    expect(form.screenshotKeys).toEqual(['k1', 'k2']);
    expect(form.coverImageKey).toBe('c1');
    expect(form.service).toEqual({ name: 'Duo', description: 'd', unit: 'hour', price: '40' });
    const input = playerSubmitInput({ ...form, rulesAccepted: true }, { type: 'ADD_GAME', gameId: 'pubg', policy, draft, rulesVersion: 'r1' });
    expect(input).toMatchObject({ draftId: 'd1', draftVersion: 3, policyVersion: 'p1' });
    expect(input.gameDetails.screenshotKeys).toEqual(['k1', 'k2']);
    expect(PlayerApplicationSubmitInputSchema.safeParse(input).success).toBe(true);
  });

  it('asks for a cover when an old approved profile has none', () => {
    const edit: PlayerGameEdit = {
      gameId: 'pubg', approvedProfileVersion: 2,
      gameDetails: { gameAccountId: null, rank: 'Gold', role: null, server: null, platform: null, style: null, introduction: 'Long enough intro', screenshotKeys: ['k'] },
      presentation: { coverImageKey: null, coverIntro: 'cap', voiceGreeting: null },
    };
    const form = { ...playerFormFrom({ edit }), rulesAccepted: true };
    expect(checkPlayerForm(form, policy, 'EDIT_GAME_PROFILE')).toMatchObject({ field: 'cover' });
    form.coverImageKey = 'new';
    expect(checkPlayerForm(form, policy, 'EDIT_GAME_PROFILE')).toBeNull();
  });

  it('sends the one service with a first application', () => {
    const input = playerSubmitInput(filled(), { type: 'FIRST_PLAYER', gameId: 'pubg', policy, draft: null, rulesVersion: 'r1' });
    expect(input.services).toEqual([{ name: 'Ranked duo', description: 'Climb together', unit: 'hour', unitPrice: 50 }]);
    expect(PlayerApplicationSubmitInputSchema.safeParse(input).success).toBe(true);
  });

  it('never sends prices with a profile update', () => {
    const input = playerSubmitInput(filled(), { type: 'EDIT_GAME_PROFILE', gameId: 'pubg', policy, draft: null, rulesVersion: 'r1' });
    expect(input.services).toBeUndefined();
    expect(PlayerApplicationSubmitInputSchema.safeParse(input).success).toBe(true);
  });

  it('checks required fields, screenshots and the price range', () => {
    expect(checkPlayerForm(filled(), policy, 'ADD_GAME')).toBeNull();
    expect(checkPlayerForm({ ...filled(), screenshotKeys: [] }, policy, 'ADD_GAME')).toMatchObject({ field: 'screenshots' });
    const noRank = filled(); noRank.details.rank = '';
    expect(checkPlayerForm(noRank, policy, 'ADD_GAME')).toMatchObject({ field: 'rank' });
    const cheap = filled(); cheap.service.price = '5';
    expect(checkPlayerForm(cheap, policy, 'ADD_GAME')).toMatchObject({ field: 'price', values: { min: 10, max: 500 } });
    expect(checkPlayerForm({ ...filled(), rulesAccepted: false }, policy, 'ADD_GAME')).toMatchObject({ field: 'rules' });
  });
});

describe('player failures', () => {
  it('reloads on stale policy or a moved draft, and marks field errors', () => {
    expect(classifyPlayerFailure(new AgencyApiError(409, E.POLICY_VERSION_STALE))).toEqual({ kind: 'reload', message: 'player.error.stale' });
    expect(classifyPlayerFailure(new AgencyApiError(409, E.VERSION_CONFLICT)).kind).toBe('reload');
    expect(classifyPlayerFailure(new AgencyApiError(422, E.ATTACHMENT_INVALID, 'screenshot' as never))).toMatchObject({ kind: 'field', field: 'screenshots' });
    expect(classifyPlayerFailure(new AgencyApiError(0, 'NETWORK'))).toEqual({ kind: 'message', message: 'player.error.network' });
  });
});

describe('player copy', () => {
  it('has every key in Arabic and Turkish', () => {
    for (const dict of [playerAr, playerTr]) {
      for (const key of Object.keys(playerEn)) expect(dict[key as keyof typeof playerEn], key).toBeTruthy();
    }
  });
});

describe('a refusal for wording in the application form', () => {
  it('is said under play style and under the first service name and description', () => {
    const refusedAt = (field: string) => classifyPlayerFailure(new AgencyApiError(422, 'CONTENT_WORDLIST_BLOCKED', field as never));
    expect(refusedAt('style')).toEqual({ kind: 'field', field: 'style', message: 'player.error.wordlist' });
    expect(refusedAt('name')).toEqual({ kind: 'field', field: 'serviceName', message: 'player.error.wordlist' });
    expect(refusedAt('description')).toEqual({ kind: 'field', field: 'serviceDescription', message: 'player.error.wordlist' });
  });
});
