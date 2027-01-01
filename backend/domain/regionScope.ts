import type express from 'express';
import { RegionSchema, type Region } from '../../shared/regions.js';
import { languageRegion } from './regions.js';
import type { UserEntity } from './types.js';

type RegionUser = Pick<UserEntity, 'region' | 'role'> | null | undefined;
type RegionCompanion = { region?: Region; userId: string };

/**
 * Browsing region for a visitor who has no placed region (signed out, or a legacy
 * account still waiting for operations review). It only decides what they browse;
 * it is never stored and never used to place an account.
 *
 * `lang` is the interface language the visitor is reading in. When it is sent it decides alone:
 * one of the three languages, anything else browses the international region.
 */
export function browsingHint(req: express.Request): Region {
  if (req.query.lang !== undefined) {
    const lang = RegionSchema.safeParse(req.query.lang);
    return lang.success ? lang.data : 'en';
  }
  const query = RegionSchema.safeParse(req.query.region);
  if (query.success) return query.data;
  const language = (req.get('accept-language') ?? '').split(',')[0]?.trim();
  return languageRegion(language) ?? 'en';
}

export function viewerRegion(user: RegionUser, req: express.Request): Region | undefined {
  return user ? user.region : browsingHint(req);
}

/** A companion belongs to exactly one region: its own (service language) or, failing that, its owner's. */
export function companionRegion(companion: RegionCompanion, owner: RegionUser): Region | undefined {
  return companion.region ?? owner?.region;
}

/**
 * True when two accounts are placed in different regions. Unplaced accounts cannot initiate or write messages; existing conversations remain readable.
 */
export function differentRegions(a: RegionUser, b: RegionUser): boolean {
  return !a?.region || !b?.region || a.region !== b.region;
}

export const authUserOf = (req: express.Request) => (req as express.Request & { authUser?: UserEntity | null }).authUser ?? null;

/** Global operators may narrow lists before pagination, including unplaced accounts. */
export function adminRegionMatches(req: express.Request, region: Region | undefined): boolean {
  return req.query.region === undefined || (req.query.region === 'unplaced' ? !region : req.query.region === region);
}
