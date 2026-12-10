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
 */
export function browsingHint(req: express.Request): Region {
  const query = RegionSchema.safeParse(req.query.region);
  if (query.success) return query.data;
  const language = (req.get('accept-language') ?? '').split(',')[0]?.trim();
  return languageRegion(language) ?? 'en';
}

export function viewerRegion(user: RegionUser, req: express.Request): Region {
  return user?.region ?? browsingHint(req);
}

/** A companion belongs to exactly one region: its own (service language) or, failing that, its owner's. */
export function companionRegion(companion: RegionCompanion, owner: RegionUser): Region | undefined {
  return companion.region ?? owner?.region;
}

/**
 * True when two accounts are placed in different regions. An account still waiting
 * for operations review (no region yet) is not treated as foreign, so the review
 * queue never cuts anyone off mid-conversation.
 */
export function differentRegions(a: RegionUser, b: RegionUser): boolean {
  return Boolean(a?.region && b?.region && a.region !== b.region);
}

export const authUserOf = (req: express.Request) => (req as express.Request & { authUser?: UserEntity | null }).authUser ?? null;
