// Rebuild the v11-v18 field mirror and strict import schemas from the persisted TS type.
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
// PG_MODELS_OUT=<dir> writes the three outputs under <dir> instead of in place (used by the drift test).
const out = file => { const dir = process.env.PG_MODELS_OUT; if (!dir) return file; fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true }); return path.join(dir, file); };
const program = ts.createProgram(['backend/domain/types.ts'], { strictNullChecks: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const checker = program.getTypeChecker();
const source = program.getSourceFile('backend/domain/types.ts');
const declaration = source.statements.find(n => ts.isTypeAliasDeclaration(n) && n.name.text === 'PersistedState');
const state = checker.getTypeAtLocation(declaration);
const names = { diamondPolicies: 'DiamondPolicy', greetings: 'Greeting', pushDevices: 'PushDevice', assetLedgerEntries:'AssetLedgerEntry', assetLots:'AssetLot', assetAllocationEdges:'AssetAllocationEdge', debtObligations:'DebtObligation', regionRequests: 'RegionChangeRequest', communityPosts: "CommunityPost", relationships: "Relationship", socialNotifications: "SocialNotification", systemNotifications: "SystemNotification", homeBanners: "HomeBanner", users:'User', wallets:'Wallet', diamondWallets:'DiamondWallet', sessions:'Session', companions:'Companion', companionGames:'CompanionGame', companionServices:'CompanionService', gamePolicies:'GameServicePolicy', agencies:'Agency', agencyMemberships:'AgencyMembership', agencyApplications:'AgencyApplication', agencyInvitations:'AgencyInvitation', agencyCooldowns:'AgencyCooldown', agencyWrites:'AgencyWrite', playerApplications:'PlayerApplication', playerDrafts:'PlayerDraft', playerIdempotencyRecords:'PlayerIdempotencyRecord', companionLevels:'CompanionLevel', companionLevelSettlements:'CompanionLevelSettlement', companionLoginDays:'CompanionLoginDay', companionSettlementRuns:'CompanionSettlementRun', companionLevelConfigs:'CompanionLevelConfig', conversations:'Conversation', orders:'Order', reviews:'Review', rechargeOrders:'RechargeOrder', walletTransactions:'WalletTransaction', dailyRechargeLimits:'DailyRechargeLimit', withdrawalRequests:'WithdrawalRequest', riskEvents:'RiskEvent', auditLogs:'AuditLog', moderationReports:'ModerationReport', moderationAppeals:'ModerationAppeal', couponTemplates:'CouponTemplate', couponGrants:'CouponGrant', deviceBans:'DeviceBan', exposureLogs:'CompanionExposureLog', tickets:'SupportTicket' };
const typeOf = p => checker.getTypeOfSymbolAtLocation(p, p.valueDeclaration || declaration);
const defined = t => t.isUnion() ? t.types.filter(t => !(t.flags & ts.TypeFlags.Undefined)) : [t];
const clean = t => { const a = defined(t); return a.length === 1 ? a[0] : t; };
function zod(t) {
  const members = defined(t);
  if (members.length > 1) return `z.union([${members.map(zod).join(', ')}])`;
  t = members[0];
  if (t.flags & ts.TypeFlags.Null) return "z.null()";
  if (t.flags & ts.TypeFlags.StringLiteral) return `z.literal(${JSON.stringify(t.value)})`;
  if (t.flags & ts.TypeFlags.NumberLiteral) return `z.literal(${t.value})`;
  if (t.flags & ts.TypeFlags.BooleanLiteral) return `z.literal(${t.intrinsicName})`;
  if (t.flags & ts.TypeFlags.String) return 'z.string()';
  if (t.flags & ts.TypeFlags.Number) return 'z.number().finite()';
  if (t.flags & ts.TypeFlags.Boolean) return 'z.boolean()';
  if (t.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any)) return 'z.unknown()';
  if (checker.isTupleType(t)) return `z.tuple([${checker.getTypeArguments(t).map(zod).join(', ')}])`;
  if (checker.isArrayType(t)) return `z.array(${zod(checker.getTypeArguments(t)[0])})`;
  const index = checker.getIndexTypeOfType(t, ts.IndexKind.String);
  if (index) return `z.record(${zod(index)})`;
  return `z.object({ ${checker.getPropertiesOfType(t).map(p => `${JSON.stringify(p.name)}: ${zod(typeOf(p))}${p.flags & ts.SymbolFlags.Optional ? '.optional()' : ''}`).join(', ')} }).strict()`;
}
// Response-only fields on a persisted type: derived on read, never stored, so they get no column,
// no snapshot field and no inventory entry. Wallet diamonds are read from DiamondWallet.
const derivedFields = { wallets: new Set(['diamondAvailable', 'diamondFrozen']) };
const storedProps = (collection, row) => checker.getPropertiesOfType(row).filter(p => !derivedFields[collection]?.has(p.name));
const zodRow = (collection, row) => derivedFields[collection]
  ? `z.object({ ${storedProps(collection, row).map(p => `${JSON.stringify(p.name)}: ${zod(typeOf(p))}${p.flags & ts.SymbolFlags.Optional ? '.optional()' : ''}`).join(', ')} }).strict()`
  : zod(row);
const models = [], enums = [], schemas = [], inventory = [];
for (const prop of checker.getPropertiesOfType(state)) {
  const collection = prop.name;
  if (collection === 'schemaVersion') continue;
  // Runtime snapshot metadata is validated, never imported as a business table.
  if (collection === 'sessionFormat' || collection === 'localRefreshBindings') {
    schemas.push(`  ${collection}: ${zod(typeOf(prop))}.optional(),`);
    continue;
  }
  const container = clean(typeOf(prop)), array = checker.isArrayType(container);
  const row = array ? checker.getTypeArguments(container)[0] : checker.getIndexTypeOfType(container, ts.IndexKind.String);
  const model = names[collection];
  if (!model || !row) throw new Error(`Unmapped collection: ${collection}`);
  const fields = [], keys = storedProps(collection, row).map(p => p.name);
  const key = collection === 'deviceBans' ? 'deviceId' : !array ? (collection === 'sessions' ? 'token' : 'userId') : 'id';
  if (!keys.includes(key)) fields.push(`  ${key} String @id`);
  for (const p of storedProps(collection, row)) {
    const original = typeOf(p);
    const nonNull = defined(original).filter(t => !(t.flags & ts.TypeFlags.Null));
    const t = nonNull.length === 1 ? nonNull[0] : clean(original), members = nonNull;
    const optional = Boolean(p.flags & ts.SymbolFlags.Optional) || defined(original).some(t => t.flags & ts.TypeFlags.Null);
    let scalar;
    if (members.every(t => t.flags & ts.TypeFlags.StringLiteral) && members.every(t => /^[A-Za-z_][A-Za-z_0-9]*$/.test(t.value))) {
      scalar = `${model}${p.name[0].toUpperCase()+p.name.slice(1)}`;
      enums.push(`enum ${scalar} {\n${members.map(t => '  '+t.value).join('\n')}\n}`);
    } else if ((t.flags & ts.TypeFlags.String) || members.every(t => t.flags & ts.TypeFlags.StringLiteral)) scalar = 'String';
    else if (t.flags & ts.TypeFlags.Number) scalar = /amount|balance|price|rate|fee|payout|coins|diamonds|value|minSpend|debt|purchasedAvailable|frozenPurchased|frozenGifted/i.test(p.name) ? 'Decimal' : 'Float';
    else if ((t.flags & ts.TypeFlags.Boolean) || members.every(t => t.flags & ts.TypeFlags.BooleanLiteral)) scalar = 'Boolean';
    else scalar = 'Json';
    let suffix = p.name === key ? ' @id' : '';
    if (collection === 'users' && ['email','googleSubject','appleSubject'].includes(p.name)) suffix += ' @unique';
    if (collection === 'reviews' && p.name === 'orderId') suffix += ' @unique';
    if (collection === 'agencies' && p.name === 'publicId') suffix += ' @unique';
    if (collection === 'gamePolicies' && p.name === 'gameId') suffix += ' @unique';
    if (p.name === 'seq' || p.name === 'idempotencyKey') suffix += ' @unique';
    if (scalar === 'Decimal') suffix += ' @db.Decimal(30, 12)';
    fields.push(`  ${p.name} ${scalar}${optional ? '?' : ''}${suffix}`);
  }
  if (['AssetLedgerEntry','AssetLot','DebtObligation'].includes(model)) fields.push('  @@index([userId])');
  models.push({ collection, model, key, fields });
  schemas.push(`  ${collection}: ${array ? 'z.array' : 'z.record'}(${zodRow(collection, row)})${["diamondPolicies","assetLedgerEntries","assetLots","assetAllocationEdges","debtObligations","regionRequests", "communityPosts", "relationships", "socialNotifications", "systemNotifications", "pushDevices", "greetings", "moderationAppeals", "homeBanners", "companionGames", "companionServices", "gamePolicies", "agencies", "agencyMemberships", "agencyApplications", "agencyInvitations", "agencyCooldowns", "agencyWrites", "playerApplications", "playerDrafts", "playerIdempotencyRecords", "companionLevels", "companionLevelSettlements", "companionLoginDays", "companionSettlementRuns", "companionLevelConfigs"].includes(collection) ? ".default([])" : ""},`);
  inventory.push(`| ${collection} | ${model} | ${key}${array ? '' : ' (map key)'} | ${keys.join(', ')} |`);
}
// Core ownership and stable references; polymorphic and historical actor IDs stay scalar.
const relations = [
 ['Wallet','userId','User'], ['DiamondWallet','userId','User'], ['Session','userId','User'],
 ['DailyRechargeLimit','userId','User'], ['Companion','userId','User'],
 ['CompanionGame','companionId','Companion'], ['CompanionGame','userId','User'],
 ['CompanionService','companionId','Companion'], ['CompanionService','companionGameId','CompanionGame'], ['CompanionService','userId','User'],
 ['Agency','ownerId','User'], ['AgencyMembership','agencyId','Agency'], ['AgencyMembership','userId','User'],
 ['AgencyApplication','userId','User'], ['AgencyApplication','agencyId','Agency'],
 ['AgencyInvitation','userId','User'], ['AgencyInvitation','agencyId','Agency'], ['AgencyCooldown','userId','User'], ['AgencyWrite','userId','User'],
 ['PlayerApplication','userId','User'], ['PlayerDraft','userId','User'], ['PlayerIdempotencyRecord','userId','User'],
 ['CompanionLevel','companionId','Companion'], ['CompanionLevel','userId','User'],
 ['CompanionLevelSettlement','companionId','Companion'], ['CompanionLevelSettlement','userId','User'],
 ['CompanionLoginDay','userId','User'],
 ['Order','userId','User'],
 ['Order','companionId','Companion'], ['Review','userId','User'], ['Review','companionId','Companion'],
 ['Review','orderId','Order'], ['RechargeOrder','userId','User'], ['WithdrawalRequest','userId','User'],
 ['CouponGrant','templateId','CouponTemplate'], ['CouponGrant','userId','User'], ['CouponGrant','orderId','Order'],
 ['SupportTicket','userId','User'], ['ModerationReport','reporterUserId','User'], ['ModerationAppeal','authorUserId','User'], ['RegionChangeRequest','userId','User'],
];
for (const [from, field, to] of relations) {
  const a = models.find(m=>m.model===from), b = models.find(m=>m.model===to);
  const optional = a.fields.find(f=>f.trim().startsWith(field+' ')).includes('String?');
  const name = from+field;
  const relationField = field.endsWith('Id') ? field.slice(0, -2) : field;
  const singular = field === a.key || (from === 'Review' && field === 'orderId');
  const inverseField = from === 'Agency' ? 'agencies' : from[0].toLowerCase() + from.slice(1) + (singular ? '' : 's');
  a.fields.push(`  ${relationField} ${to}${optional?'?':''} @relation("${name}", fields: [${field}], references: [id], onDelete: Restrict)`);
  b.fields.push(`  ${inverseField} ${from}${singular ? '?' : '[]'} @relation("${name}")`);
  if (field !== a.key && !(from==='Review' && field==='orderId')) a.fields.push(`  @@index([${field}])`);
}
fs.writeFileSync(out('prisma/schema.prisma'), `// Schema v11-v18 mirror. Epoch timestamps remain numeric milliseconds. Nested snapshots remain JSON.\ngenerator client {\n  provider = "prisma-client-js"\n}\ndatasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n\n${enums.join('\n\n')}\n\n${models.map(m=>`model ${m.model} {\n${m.fields.join('\n')}\n}`).join('\n\n')}\n\n// Reserved infrastructure models have no JSON source collection.\nmodel PaymentIdempotency {\n transactionId String @id\n userId String\n resultJson String\n createdAt DateTime @default(now())\n}\nmodel SettlementJob {\n id String @id @default(cuid())\n weekKey String @unique\n status String\n createdAt DateTime @default(now())\n}\n`);
fs.writeFileSync(out('scripts/pg-snapshot-schema.ts'), `// Generated by scripts/generate-pg-models.mjs from PersistedState; do not hand edit.\nimport { z } from 'zod';\nexport const snapshotSchema = z.object({\n  schemaVersion: z.union([z.literal(11), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16), z.literal(17), z.literal(18)]),\n  localSeedOnly: z.boolean().optional(),\n${schemas.join('\n')}\n}).strict();\nexport const collectionModels = ${JSON.stringify(Object.fromEntries(models.map(m=>[m.collection,{model:m.model[0].toLowerCase()+m.model.slice(1),key:m.key,array:!['wallets','diamondWallets','sessions','dailyRechargeLimits'].includes(m.collection)}])),null,2)} as const;\n`);
fs.writeFileSync(out('docs/postgres-field-inventory.md'), `# Schema v11-v18 persistent field inventory\n\nSources: backend/domain/types.ts, backend/routes/ops.ts, shared/regions.ts, shared/types.ts, shared/directMessages.ts, shared/money.ts, shared/tickets.ts, shared/moderation.ts; shared/schemas.ts contains request validation, not the persisted snapshot schema. README data/storage describes JSON as the sole business store.\n\n| Collection | PG model | Primary key | Persisted fields |\n|---|---|---|---|\n${inventory.join('\n')}\n\nIdentifier-safe scalar string unions are PG enums; MIME values remain String columns with strict enum validation at import. Nested services, game policy price ranges, optional voice greeting metadata, conversations (participants/messages/readThrough), ticket attachments/responses, report attachments, content moderation metadata, permission arrays, banModules, moneyPolicy snapshots, region decisions/streaks/snapshots, account deletion/review metadata, store refund event receipts, idempotency response snapshots and audit metadata are JSON with recursive strict import validation (metadata and idempotency responseBody intentionally accept unknown record values). No client-only mocks are imported. Session map keys must equal token; wallet map keys must equal userId; daily limits acquire userId from their map key.\n\nNumeric epoch milliseconds and day reset values retain their source units as Float; money uses Decimal(30,12). The importer reads actual scalar and JSON columns back and compares them to the validated source for exact retry/conflict checks; numeric amounts with more than 12 fractional digits are rejected before commit rather than rounded. Absent optional fields map to SQL NULL. Source files are never modified.\n\nCore users/companions/companion-games/companion-services/orders/reviews/coupons/wallet/region-request/moderation ownership uses restrictive FKs. Audit/risk/transaction references are polymorphic or may be historical/system IDs and are intentionally scalar. Exposure viewer/companion, withdrawal reviewer, device-ban creator and ticket assignee IDs remain historical scalar references. Recharge transactionId is not globally unique: failed attempts can share a provider reference in current JSON semantics. Review orderId, GameServicePolicy gameId, user email and optional Google and Apple subjects are unique.\n\nPaymentIdempotency and SettlementJob are reserved infrastructure tables with no persisted JSON collection. schemaVersion and localSeedOnly are snapshot metadata. Relationship edges acquire a deterministic id from the JSON encoding of [actorId, userId, type], without modifying the source. The newer optional collections default to empty when absent, matching the current JSON loader; source schemaVersion (11-18) is retained and no runtime permission/password/region migration is run. Field coverage derives from the type definitions; the authorized real staging v12 daily snapshot passed isolated sanitized acceptance as recorded in postgres-phase-1-followup.md. Real historical v11 data remains unavailable; v11 compatibility has synthetic evidence only.\n`);
