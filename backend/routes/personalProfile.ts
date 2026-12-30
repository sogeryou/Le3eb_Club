import type { Application, Request, Response } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { UserEntity } from '../domain/types.js';
import { profileBio } from '../domain/personalProfile.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';
import { findCatalogGame, validOptions } from '../../shared/games.js';
import { cleanPlayStyle, playlinkNicknameLimit, playStyleLength, playStyleLimit, profileBioLimit, profileCountries, type PersonalProfile } from '../../shared/personalProfile.js';
import { isAdultBirthDate, isValidNickname, normalizeNickname } from '../../shared/registration.js';

const profileChanges = z.object({
  username: z.string().max(128).refine(isValidNickname).transform(normalizeNickname).optional(),
  bio: z.string().trim().max(profileBioLimit).optional(),
  country: z.string().refine(value => profileCountries.includes(value)).optional(),
  // Any value gets this far; the handler answers a wrong type, an over-long, malformed, too-early or under-18 date with its own error code.
  birthDate: z.unknown().optional(),
}).strict();

/** Dates of birth before this are refused when a profile is edited. */
const earliestBirthDate = '1900-01-01';
/** The date when it is a real YYYY-MM-DD date from 1900 on that makes its owner at least 18, otherwise null. */
const validBirthDate = (value: unknown) =>
  typeof value === 'string' && value >= earliestBirthDate && isAdultBirthDate(value) ? value : null;

const optionalLabel = z.string().min(1).max(48).optional();
const playlinkFields = z.object({
  nickname: z.string().trim().min(1).max(playlinkNicknameLimit),
  platform: optionalLabel,
  server: optionalLabel,
  rank: optionalLabel,
  role: optionalLabel,
  // Free text. Cleaned before the 20-character limit applies; blank means no play style.
  style: z.string().max(200).transform(cleanPlayStyle).optional(),
}).strict();

function personalProfile(ctx: AppContext, user: UserEntity): PersonalProfile {
  return {
    id: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl ?? null,
    bio: profileBio(ctx, user),
    country: user.country || null,
    birthDate: user.birthDate || null,
    gender: user.gender ?? null,
    playlinks: user.playlinks ?? [],
  };
}

export function registerPersonalProfileRoutes(app: Application, ctx: AppContext) {
  const path = '/api/profile/me';
  function owner(req: Request, res: Response) {
    const id = (req as Request & { authUserId: string }).authUserId;
    const user = ctx.getUserById(id);
    if (!user || !ctx.social.visible(id, id)) {
      ctx.sendError(res, 403, 'PROFILE_UNAVAILABLE', 'This account is unavailable');
      return;
    }
    res.set('Cache-Control', 'private, no-store');
    return user;
  }

  function save(user: UserEntity, changes: Partial<UserEntity>, res: Response) {
    const previous = { ...user };
    Object.assign(user, changes);
    try {
      ctx.persistState();
      return true;
    } catch {
      for (const key of Object.keys(changes) as (keyof UserEntity)[]) {
        if (!(key in previous)) delete user[key];
      }
      Object.assign(user, previous);
      ctx.sendError(res, 503, 'PROFILE_SAVE_FAILED', 'Could not save your profile');
      return false;
    }
  }

  app.get(path, ctx.authMiddleware, (req, res) => {
    const user = owner(req, res);
    if (user) res.json(personalProfile(ctx, user));
  });

  app.patch(path, ctx.authMiddleware, (req, res) => {
    const user = owner(req, res);
    if (!user) return;
    const payload = profileChanges.safeParse(req.body);
    if (!payload.success) return ctx.sendError(res, 422, 'PROFILE_INVALID', 'Check the nickname, region or bio and try again');
    const { username, bio, country } = payload.data;
    const birthDate = payload.data.birthDate === undefined ? undefined : validBirthDate(payload.data.birthDate);
    if (birthDate === null) {
      return ctx.sendError(res, 422, 'PROFILE_BIRTHDATE_INVALID', 'Enter a valid date of birth. You must be at least 18');
    }
    // Only text this request changes is checked: a value saved under older rules never blocks other edits.
    if (rejectIfWordlistBlocked(ctx, res, 'username', username, user.username)) return;
    if (rejectIfWordlistBlocked(ctx, res, 'bio', bio, user.profileBio ?? '')) return;
    const changes = {
      ...(username !== undefined ? { username } : {}),
      ...(bio !== undefined ? { profileBio: bio } : {}),
      ...(country !== undefined ? { country } : {}),
      ...(birthDate !== undefined ? { birthDate } : {}),
    };
    if (save(user, changes, res)) res.json(personalProfile(ctx, user));
  });

  app.put(path + '/playlinks/:gameId', ctx.authMiddleware, (req, res) => {
    const user = owner(req, res);
    if (!user) return;
    const game = findCatalogGame(req.params.gameId);
    const payload = playlinkFields.safeParse(req.body);
    if (!game || game.id !== req.params.gameId || !payload.success) {
      return ctx.sendError(res, 422, 'PLAYLINK_INVALID', 'Choose a supported game and enter a valid nickname');
    }
    const { nickname, style, ...choices } = payload.data;
    if (style && playStyleLength(style) > playStyleLimit) {
      return ctx.sendError(res, 422, 'PLAYLINK_STYLE_INVALID', `Play style can be up to ${playStyleLimit} characters`);
    }
    const submitted = { ...choices, ...(style ? { style } : {}) };
    const options = validOptions(game, submitted);
    if (Object.keys(options).length !== Object.keys(submitted).length) {
      return ctx.sendError(res, 422, 'PLAYLINK_INVALID', 'Invalid options for this game');
    }
    const saved = (user.playlinks ?? []).find(row => row.id === game.id);
    if (rejectIfWordlistBlocked(ctx, res, 'nickname', nickname, saved?.nickname)) return;
    if (rejectIfWordlistBlocked(ctx, res, 'style', style, saved?.style)) return;
    const playlink = { id: game.id, gameName: game.name, posterUrl: game.imageUrl, nickname, ...options };
    const playlinks = [playlink, ...(user.playlinks ?? []).filter(row => row.id !== game.id)];
    if (save(user, { playlinks }, res)) res.json(personalProfile(ctx, user));
  });

  app.delete(path + '/playlinks/:gameId', ctx.authMiddleware, (req, res) => {
    const user = owner(req, res);
    if (!user) return;
    const current = user.playlinks ?? [];
    const playlinks = current.filter(row => row.id !== req.params.gameId);
    if (playlinks.length === current.length || save(user, { playlinks }, res)) res.sendStatus(204);
  });
}
