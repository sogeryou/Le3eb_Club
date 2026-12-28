import { CountrySchema, RegistrationCountrySchema, RegionSignalsSchema, RegionSchema } from "./regions.js";
import { z } from 'zod';
import { PASSWORD_LEGACY_MAX_LENGTH } from './passwordPolicy.js';
import { parseServiceUnit, serviceUnits } from './serviceUnits.js';

export const RegisterBodySchema = z.object({
  country: RegistrationCountrySchema.optional(),
  nationality: CountrySchema.optional(),
  username: z.string().min(2).max(32),
  email: z.string().email(),
  password: z.string().min(8).max(PASSWORD_LEGACY_MAX_LENGTH),
  deviceId: z.string().max(128).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const LoginBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH),
  deviceId: z.string().max(128).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const EmailCodePurposeSchema = z.enum(['login', 'register', 'reset_password', 'link_google', 'unlink_google', 'link_email']);

export const EmailCodeSendBodySchema = z.object({
  email: z.string().trim().email(),
  locale: z.string().max(20).optional(),
  purpose: EmailCodePurposeSchema.default('login'),
  deviceId: z.string().max(128).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const EmailCodeLoginBodySchema = z.object({
  email: z.string().trim().email(),
  code: z.string().regex(/^\d{6}$/),
  username: z.string().min(2).max(32).optional(),
  country: RegistrationCountrySchema.optional(),
  nationality: CountrySchema.optional(),
  deviceId: z.string().max(128).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const SetPasswordBodySchema = z.object({
  newPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH),
  confirmPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const ChangePasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH),
  newPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH),
  confirmPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const PasswordResetBodySchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH),
  confirmPassword: z.string().min(1).max(PASSWORD_LEGACY_MAX_LENGTH).optional(),
  deviceId: z.string().max(128).optional(),
  regionSignals: RegionSignalsSchema.optional(),
});

export const CompanionApplySchema = z.object({
  serviceLanguage: RegionSchema.optional(),
  gameName: z.string().min(1).max(80),
  intro: z.string().min(1).max(2000),
  hourlyRate: z.number().positive().max(500),
  /** What `hourlyRate` is charged per. Omitted keeps the saved unit; a first application defaults to hour. */
  serviceUnit: z.enum(serviceUnits).optional(),
});

export const CreateOrderSchema = z.object({
  companionId: z.string().min(1),
  serviceId: z.string().min(1).max(128).optional(),
  serviceName: z.string().max(120).optional(),
  quantity: z.coerce.number().int().positive().max(100).default(1),
  couponGrantId: z.string().optional(),
  requestId: z.string().min(8).max(80).regex(/^[A-Za-z0-9_-]+$/).optional(),
});

export const ReportStartIssueSchema = z.object({ reason: z.string().trim().min(1).max(500) });

export const WithdrawRequestSchema = z.object({
  diamondAmount: z.number().int().positive(),
  channel: z.enum(['wise', 'local-mena', 'manual']).default('manual'),
});

export const ExposureBatchSchema = z.object({
  events: z.array(z.object({
    companionId: z.string().min(1),
    type: z.enum(['impression', 'click', 'detail']),
    ts: z.number().int().positive().optional(),
    surface: z.literal('home').optional(),
    position: z.number().int().positive().optional(),
    action: z.enum(['profile', 'book']).optional(),
  }).refine(event => event.surface === 'home'
    ? event.position !== undefined && (event.type === 'click' ? !!event.action : event.type === 'impression' && !event.action)
    : event.position === undefined && event.action === undefined,
    { message: 'Home exposure events require a placement and click action' })).min(1).max(200),
});

export const AdminOperatorPatchSchema = z.object({
  hourlyRate: z.number().positive().max(500).optional(),
  services: z.array(z.object({
    id: z.string(),
    name: z.string(),
    unitPrice: z.number().positive(),
    // Saved as hour or match; older labels such as 小时 or 局 are still accepted.
    unit: z.string().refine(value => parseServiceUnit(value) !== null, 'Use hour or match').transform(value => parseServiceUnit(value)!),
  })).optional(),
});
