import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { CONTENT_WORDLIST_BLOCKED_CODE } from '../../shared/moderation.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

// Strictly synthetic placeholder terms only (this repository is public).
const TEST_WORDLIST = {
  version: 1,
  en: ['badword_en_test', 'flam'],
  ar: ['كلمة_اختبار', 'ممنوعتجريبي'],
  tr: ['yasak_ornek', 'yasakifade'],
};

function makePostForm(metadata: object, bytes: Uint8Array<ArrayBuffer> | null = null) {
  const form = new FormData();
  form.set('metadata', JSON.stringify(metadata));
  if (bytes) form.append('images', new Blob([bytes], { type: 'image/jpeg' }), 'match.jpg');
  return form;
}

describe('content wordlist blocking integration', () => {
  let wordlistDir: string;
  let wordlistPath: string;
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let buyer1Token: string;
  let buyer2Token: string;
  let companionToken: string;

  async function api(origin: string, endpoint: string, token?: string, method = 'GET', body?: FormData | object) {
    const headers = new Headers(token ? { Authorization: 'Bearer ' + token } : undefined);
    if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
    return fetch(origin + endpoint, {
      method,
      headers,
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
  }

  async function login(origin: string, account: string) {
    const response = await api(origin, '/api/auth/login', undefined, 'POST', {
      email: account + '@local.le3eb.invalid',
      password: LOCAL_SEED_PASSWORD,
    });
    expect(response.ok).toBe(true);
    return (await response.json()).token as string;
  }

  beforeAll(async () => {
    wordlistDir = mkdtempSync(path.join(tmpdir(), 'le3eb-wordlist-int-'));
    wordlistPath = path.join(wordlistDir, 'wordlist.json');
    writeFileSync(wordlistPath, JSON.stringify(TEST_WORDLIST), 'utf8');

    app = await isolatedApp({
      env: { CONTENT_WORDLIST_PATH: wordlistPath },
    });
    [buyer1Token, buyer2Token, companionToken] = await Promise.all([
      login(app.origin, 'buyer1'),
      login(app.origin, 'buyer2'),
      login(app.origin, 'pubg'),
    ]);
  }, 45_000);

  afterAll(async () => {
    await app?.stop();
    if (wordlistDir) rmSync(wordlistDir, { recursive: true, force: true });
  });

  function assertBlocked(
    status: number,
    payload: { error?: { code?: string; message?: string; details?: { field?: string } }; legacyError?: string },
    expectedField: string,
    leakedTerms: string[],
  ) {
    expect(status).toBe(422);
    expect(payload.error?.code).toBe(CONTENT_WORDLIST_BLOCKED_CODE);
    expect(payload.error?.details).toEqual({ field: expectedField });
    const raw = JSON.stringify(payload);
    for (const term of leakedTerms) {
      expect(raw.toLowerCase()).not.toContain(term.toLowerCase());
    }
  }

  it('blocks posts in EN, AR, and TR with zero side effects and no leaked terms', async () => {
    const photo = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
    const postsBefore = app.state().communityPosts.length;
    const communityImgDir = path.join(app.root, 'backend/data/community');
    const dirsBefore = existsSync(communityImgDir) ? readdirSync(communityImgDir) : [];

    for (const [text, term] of [
      ['Hello f.l.a.m squad', 'flam'],
      ['تجربة كَلِمَةُ إِخْتِبَار اليوم', 'كلمة_اختبار'],
      ['Selam YASAKİFADE oyuncu', 'yasakifade'],
    ] as const) {
      const res = await api(
        app.origin,
        '/api/community/posts',
        buyer1Token,
        'POST',
        makePostForm({ clientId: randomUUID(), content: text, gameId: 'pubg' }, photo),
      );
      assertBlocked(res.status, await res.json(), 'content', [term, text]);
    }

    expect(app.state().communityPosts.length).toBe(postsBefore);
    // The upload folder of a refused post is removed right after the answer is sent, so give it a moment.
    await expect.poll(() => existsSync(communityImgDir) ? readdirSync(communityImgDir) : [], { timeout: 5000 }).toEqual(dirsBefore);

    // Normal trilingual post succeeds
    const okRes = await api(
      app.origin,
      '/api/community/posts',
      buyer1Token,
      'POST',
      makePostForm({ clientId: randomUUID(), content: 'Sık sık PUBG oynuyorum, أهلاً بالجميع, ready to squad!', gameId: 'pubg' }),
    );
    expect(okRes.status).toBe(201);
  });

  it('blocks comments in EN, AR, and TR without creating comments or notifications', async () => {
    const created = await api(
      app.origin,
      '/api/community/posts',
      buyer1Token,
      'POST',
      makePostForm({ clientId: randomUUID(), content: 'Clean post for comment test', gameId: 'pubg' }),
    );
    expect(created.status).toBe(201);
    const post = await created.json();

    const notifsBefore = app.state().socialNotifications?.length ?? 0;

    for (const [text, term] of [
      ['badword_en_test comment', 'badword_en_test'],
      ['مـمـنـوعـتـجـريـبـي', 'ممنوعتجريبي'],
      ['Bu yasak_ornek yorum', 'yasak_ornek'],
    ] as const) {
      const res = await api(app.origin, `/api/community/posts/${post.id}/comments`, buyer2Token, 'POST', {
        clientId: randomUUID(),
        content: text,
      });
      assertBlocked(res.status, await res.json(), 'content', [term, text]);
    }

    const storedPost = app.state().communityPosts.find((p: { id: string }) => p.id === post.id);
    expect(storedPost.comments).toHaveLength(0);
    expect(app.state().socialNotifications?.length ?? 0).toBe(notifsBefore);

    // Clean comment succeeds
    const ok = await api(app.origin, `/api/community/posts/${post.id}/comments`, buyer2Token, 'POST', {
      clientId: randomUUID(),
      content: 'Great match! بالتوفيق و iyi oyunlar!',
    });
    expect(ok.status).toBe(201);
  });

  it('blocks profile nickname and bio atomically on PATCH /api/profile/me', async () => {
    const before = await (await api(app.origin, '/api/profile/me', buyer1Token)).json();

    // Blocked nickname alongside clean bio -> neither field changes
    const badNick = await api(app.origin, '/api/profile/me', buyer1Token, 'PATCH', {
      username: '★flaaaam★',
      bio: 'Clean bio that must not be saved',
    });
    assertBlocked(badNick.status, await badNick.json(), 'username', ['flam', 'flaaaam']);
    expect(await (await api(app.origin, '/api/profile/me', buyer1Token)).json()).toMatchObject({
      username: before.username,
      bio: before.bio,
    });

    // Blocked bio alongside clean nickname -> neither field changes
    const badBio = await api(app.origin, '/api/profile/me', buyer1Token, 'PATCH', {
      username: 'CleanNick99',
      bio: 'My bio has كَلِمَةُ إِخْتِبَار inside',
    });
    assertBlocked(badBio.status, await badBio.json(), 'bio', ['كلمة_اختبار']);
    expect(await (await api(app.origin, '/api/profile/me', buyer1Token)).json()).toMatchObject({
      username: before.username,
      bio: before.bio,
    });

    // Turkish blocked bio
    const badBioTr = await api(app.origin, '/api/profile/me', buyer1Token, 'PATCH', {
      bio: 'Merhaba YASAKİFADE',
    });
    assertBlocked(badBioTr.status, await badBioTr.json(), 'bio', ['yasakifade', 'YASAKİFADE']);

    // Clean update succeeds
    const good = await api(app.origin, '/api/profile/me', buyer1Token, 'PATCH', {
      username: 'Nova_Player',
      bio: 'Sık sık PUBG & Valorant oynuyorum',
    });
    expect(good.status).toBe(200);
    expect(await good.json()).toMatchObject({
      username: 'Nova_Player',
      bio: 'Sık sık PUBG & Valorant oynuyorum',
    });
  });

  it('blocks playlinks nickname and style atomically on PUT /api/profile/me/playlinks/:gameId', async () => {
    const playlinkPath = '/api/profile/me/playlinks/pubg';
    const before = await (await api(app.origin, '/api/profile/me', buyer1Token)).json();

    // Blocked nickname with clean style -> rejected with details.field=nickname, no mutation
    const badNick = await api(app.origin, playlinkPath, buyer1Token, 'PUT', {
      nickname: 'Pro_flaaaam',
      style: 'Calm duo',
    });
    assertBlocked(badNick.status, await badNick.json(), 'nickname', ['flam', 'flaaaam']);
    expect((await (await api(app.origin, '/api/profile/me', buyer1Token)).json()).playlinks).toEqual(before.playlinks);

    // Blocked style (EN/AR/TR) with clean nickname -> rejected with details.field=style, no mutation
    for (const [style, term] of [
      ['f.l.a.m duo', 'flam'],
      ['مـمـنـوعـتـجـريـبـي', 'ممنوعتجريبي'],
      ['YASAKİFADE', 'yasakifade'],
    ] as const) {
      const badStyle = await api(app.origin, playlinkPath, buyer1Token, 'PUT', {
        nickname: 'SquadOne',
        style,
      });
      assertBlocked(badStyle.status, await badStyle.json(), 'style', [term, style]);
    }
    expect((await (await api(app.origin, '/api/profile/me', buyer1Token)).json()).playlinks).toEqual(before.playlinks);

    // Clean playlink nickname + style succeeds
    const good = await api(app.origin, playlinkPath, buyer1Token, 'PUT', {
      nickname: 'SquadOne',
      style: 'Sıkı takım',
    });
    expect(good.status).toBe(200);
    expect((await good.json()).playlinks[0]).toMatchObject({
      id: 'pubg',
      nickname: 'SquadOne',
      style: 'Sıkı takım',
    });
  });

  it('allows draft saves with blocked terms, but blocks companion application/edit intro and coverIntro on submission', async () => {
    const withIdempotency = (endpoint: string, token: string, method: string, body?: object, key = randomUUID()) =>
      fetch(app.origin + endpoint, {
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: body ? JSON.stringify(body) : undefined,
      });

    const uploadPlayerImage = async (token: string, purpose: 'player_cover' | 'player_game_screenshot') => {
      const signed = await (await api(app.origin, '/api/uploads/signed', token, 'POST', { purpose, mime: 'image/png' })).json();
      const putRes = await fetch(app.origin + signed.url, {
        method: 'PUT',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/png' },
        body: Buffer.from('89504e470d0a1a0a', 'hex'),
      });
      expect(putRes.status).toBe(204);
      return signed.key as string;
    };

    // 1. Legacy POST /api/companions/apply blocks intro atomically without creating companion record
    const companionsBefore = app.state().companions.length;
    const legacyBad = await api(app.origin, '/api/companions/apply', buyer2Token, 'POST', {
      gameName: 'PUBG Mobile',
      intro: 'Experienced coach with badword_en_test inside',
      hourlyRate: 10,
    });
    assertBlocked(legacyBad.status, await legacyBad.json(), 'intro', ['badword_en_test']);
    expect(app.state().companions.length).toBe(companionsBefore);

    // Clean legacy apply succeeds
    const legacyOk = await api(app.origin, '/api/companions/apply', buyer2Token, 'POST', {
      gameName: 'PUBG Mobile',
      intro: 'Friendly duo partner for ranked matches',
      hourlyRate: 10,
    });
    expect(legacyOk.status).toBe(201);
    expect(app.state().companions.length).toBe(companionsBefore + 1);

    // 2. Structured application flow (FIRST_PLAYER for buyer1): draft saves MUST NOT be blocked
    const policy = await (await api(app.origin, '/api/player/games/ludo/policy', buyer1Token)).json();
    const screenshotKey = await uploadPlayerImage(buyer1Token, 'player_game_screenshot');
    const coverImageKey = await uploadPlayerImage(buyer1Token, 'player_cover');

    const draftPayload = {
      type: 'FIRST_PLAYER',
      gameId: 'ludo',
      step: 3,
      gameDetails: {
        gameAccountId: 'NovaLudo',
        style: 'Calm',
        introduction: 'Draft intro temporarily has كَلِمَةُ إِخْتِبَار text',
        screenshotKeys: [screenshotKey],
      },
      presentation: {
        coverIntro: 'Draft cover with YASAKİFADE',
        coverImageKey,
      },
      services: [{ name: 'Duo Match', description: 'Fun matches together', unitPrice: 10, unit: 'match' }],
    };

    const draftSaveRes = await withIdempotency('/api/player/drafts/wl-draft-1', buyer1Token, 'PUT', draftPayload);
    expect(draftSaveRes.status).toBe(200);
    const savedDraft = await draftSaveRes.json();
    expect(savedDraft.version).toBe(1);

    // Submitting with blocked introduction -> 422 field=introduction, draft preserved, no application created
    const appsBefore = app.state().playerApplications.length;
    const submitBase = {
      type: 'FIRST_PLAYER',
      gameId: 'ludo',
      draftId: 'wl-draft-1',
      draftVersion: savedDraft.version,
      policyVersion: policy.policyVersion,
      rulesVersion: 'v1',
      rulesAccepted: true,
      gameDetails: draftPayload.gameDetails,
      presentation: { coverIntro: 'Clean cover introduction', coverImageKey },
      services: draftPayload.services,
    };

    const badIntroSubmit = await withIdempotency('/api/player/applications', buyer1Token, 'POST', submitBase);
    assertBlocked(badIntroSubmit.status, await badIntroSubmit.json(), 'introduction', ['كلمة_اختبار']);
    expect(app.state().playerApplications.length).toBe(appsBefore);
    expect((await api(app.origin, '/api/player/drafts/wl-draft-1', buyer1Token)).status).toBe(200);

    // Submitting with clean introduction + blocked coverIntro -> 422 field=coverIntro, draft preserved
    const badCoverSubmit = await withIdempotency('/api/player/applications', buyer1Token, 'POST', {
      ...submitBase,
      gameDetails: { ...submitBase.gameDetails, introduction: 'Friendly experienced Ludo teammate' },
      presentation: { coverIntro: 'Welcome YASAKİFADE players', coverImageKey },
    });
    assertBlocked(badCoverSubmit.status, await badCoverSubmit.json(), 'coverIntro', ['yasakifade', 'YASAKİFADE']);
    expect(app.state().playerApplications.length).toBe(appsBefore);
    expect((await api(app.origin, '/api/player/drafts/wl-draft-1', buyer1Token)).status).toBe(200);

    // Clean submission succeeds (201)
    const okSubmit = await withIdempotency('/api/player/applications', buyer1Token, 'POST', {
      ...submitBase,
      gameDetails: { ...submitBase.gameDetails, introduction: 'Friendly experienced Ludo teammate' },
      presentation: { coverIntro: 'Clean welcoming cover caption', coverImageKey },
    });
    expect(okSubmit.status).toBe(201);
    expect(app.state().playerApplications.length).toBe(appsBefore + 1);

    // 3. Approved companion live profile edit (EDIT_GAME_PROFILE): draft allowed, submission blocked on intro & coverIntro
    const pubgPolicy = await (await api(app.origin, '/api/player/games/pubg/policy', companionToken)).json();
    const pubgChoices = Object.fromEntries(
      (pubgPolicy.fields as Array<{ field: string; visible: boolean; options?: string[] }>)
        .filter(f => f.visible && f.options?.length)
        .map(f => [f.field, f.options![0]]),
    );
    const editShot = await uploadPlayerImage(companionToken, 'player_game_screenshot');
    const editCover = await uploadPlayerImage(companionToken, 'player_cover');
    const editDraftPayload = {
      type: 'EDIT_GAME_PROFILE',
      gameId: 'pubg',
      step: 2,
      gameDetails: {
        gameAccountId: 'PubgAce',
        ...pubgChoices,
        style: 'Friendly',
        introduction: 'Draft edit with f.l.a.m text',
        screenshotKeys: [editShot],
      },
      presentation: {
        coverIntro: 'Draft edit cover with badword_en_test',
        coverImageKey: editCover,
      },
    };
    const editDraftRes = await withIdempotency('/api/player/drafts/wl-edit-1', companionToken, 'PUT', editDraftPayload);
    expect(editDraftRes.status).toBe(200);
    const editDraft = await editDraftRes.json();

    const editAppsBefore = app.state().playerApplications.length;
    const editSubmitBase = {
      type: 'EDIT_GAME_PROFILE',
      gameId: 'pubg',
      draftId: 'wl-edit-1',
      draftVersion: editDraft.version,
      policyVersion: pubgPolicy.policyVersion,
      rulesVersion: 'v1',
      rulesAccepted: true,
      gameDetails: editDraftPayload.gameDetails,
      presentation: { coverIntro: 'Clean cover for edit', coverImageKey: editCover },
    };

    const badEditIntro = await withIdempotency('/api/player/applications', companionToken, 'POST', editSubmitBase);
    assertBlocked(badEditIntro.status, await badEditIntro.json(), 'introduction', ['flam', 'f.l.a.m']);
    expect(app.state().playerApplications.length).toBe(editAppsBefore);

    const badEditCover = await withIdempotency('/api/player/applications', companionToken, 'POST', {
      ...editSubmitBase,
      gameDetails: { ...editSubmitBase.gameDetails, introduction: 'Clean updated squad introduction' },
      presentation: { coverIntro: 'Updated cover badword_en_test', coverImageKey: editCover },
    });
    assertBlocked(badEditCover.status, await badEditCover.json(), 'coverIntro', ['badword_en_test']);
    expect(app.state().playerApplications.length).toBe(editAppsBefore);

    const okEditSubmit = await withIdempotency('/api/player/applications', companionToken, 'POST', {
      ...editSubmitBase,
      gameDetails: { ...editSubmitBase.gameDetails, introduction: 'Clean updated squad introduction' },
      presentation: { coverIntro: 'Clean updated cover caption', coverImageKey: editCover },
    });
    expect(okEditSubmit.status).toBe(201);
  }, 30_000);

  it('blocks nickname on /api/auth/register, /api/auth/email-code/login, and /api/auth/welcome/complete without consuming tickets or codes', async () => {
    const usersBefore = app.state().users.length;

    // 1. /api/auth/register
    const regBad = await api(app.origin, '/api/auth/register', undefined, 'POST', {
      username: 'pro_flam_99',
      email: 'reg-blocked@local.le3eb.invalid',
      password: 'Password123',
      country: 'SA',
    });
    assertBlocked(regBad.status, await regBad.json(), 'username', ['flam', 'pro_flam_99']);
    expect(app.state().users.length).toBe(usersBefore);

    // 2. /api/auth/welcome/complete (verify ticket is NOT consumed on rejection)
    const readEmailCode = async (email: string) => {
      let code: string | undefined;
      await expect.poll(() => {
        try {
          const logs = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8');
          const entry = logs.split('\n').reverse().find(line => line.includes('auth_email_code') && line.includes(email));
          code = entry ? JSON.parse(entry).code : undefined;
        } catch { /* logger writes asynchronously */ }
        return code;
      }).toMatch(/^\d{6}$/);
      return code!;
    };

    const welcomeEmail = 'welcome-wordlist@local.le3eb.invalid';
    const sendRes = await api(app.origin, '/api/auth/email-code/send', undefined, 'POST', {
      email: welcomeEmail,
      purpose: 'login',
    });
    expect(sendRes.status).toBe(200);
    const emailCode = await readEmailCode(welcomeEmail);

    const welcomeRes = await api(app.origin, '/api/auth/welcome/email', undefined, 'POST', {
      email: welcomeEmail,
      code: emailCode,
    });
    expect(welcomeRes.status).toBe(200);
    const { ticket } = await welcomeRes.json();
    expect(typeof ticket).toBe('string');

    const badComplete = await api(app.origin, '/api/auth/welcome/complete', ticket, 'POST', {
      username: 'YASAKİFADE',
      gender: 'M',
      genderConfirmed: true,
      useDefaultAvatar: true,
      country: 'TR',
      birthDate: '1998-05-10',
    });
    assertBlocked(badComplete.status, await badComplete.json(), 'username', ['yasakifade', 'YASAKİFADE']);
    expect(app.state().users.length).toBe(usersBefore);

    // Same ticket still works with a clean nickname!
    const okComplete = await api(app.origin, '/api/auth/welcome/complete', ticket, 'POST', {
      username: 'CleanWelcome',
      gender: 'M',
      genderConfirmed: true,
      useDefaultAvatar: true,
      country: 'TR',
      birthDate: '1998-05-10',
    });
    expect(okComplete.status).toBe(201);
    expect(app.state().users.length).toBe(usersBefore + 1);

    // 3. /api/auth/email-code/login (verify code is NOT consumed on nickname rejection)
    const codeLoginEmail = 'codelogin-wordlist@local.le3eb.invalid';
    const sendRes2 = await api(app.origin, '/api/auth/email-code/send', undefined, 'POST', {
      email: codeLoginEmail,
      purpose: 'login',
    });
    expect(sendRes2.status).toBe(200);
    const emailCode2 = await readEmailCode(codeLoginEmail);

    const badCodeLogin = await api(app.origin, '/api/auth/email-code/login', undefined, 'POST', {
      email: codeLoginEmail,
      code: emailCode2,
      username: 'badword_en_test',
      country: 'SA',
    });
    assertBlocked(badCodeLogin.status, await badCodeLogin.json(), 'username', ['badword_en_test']);

    // Same code still works when retrying with a clean nickname
    const okCodeLogin = await api(app.origin, '/api/auth/email-code/login', undefined, 'POST', {
      email: codeLoginEmail,
      code: emailCode2,
      username: 'CleanCodeUser',
      country: 'SA',
    });
    expect(okCodeLogin.status).toBe(200);
  });

  it('does NOT block private chat (IM), refuses review text without leaving a review, and leaves pre-existing stored content untouched', async () => {
    // 1. Private chat MUST NOT be blocked
    const convRes = await api(app.origin, '/api/conversations', buyer1Token, 'POST', {
      companionId: 'local_cp_pubg',
    });
    expect([200, 201]).toContain(convRes.status);
    const conv = await convRes.json();
    const msgRes = await api(app.origin, `/api/conversations/${conv.id}/messages`, buyer1Token, 'POST', {
      content: 'Private chat allows badword_en_test كلمة_اختبار yasak_ornek',
      clientId: randomUUID(),
    });
    expect(msgRes.status).toBe(201);

    // 2. Review text is checked: a refusal leaves no review, and the corrected text is accepted for the same order
    // Create a completed order in state via restart fixture mutation or direct API flow
    const completedOrderId = 'ord_wordlist_review_' + randomUUID().slice(0, 8);
    await app.restart({}, () => {
      const storagePath = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(storagePath, 'utf8'));
      const companion = state.companions.find((c: { userId: string }) => c.userId === 'local_player_pubg');
      // Also plant a pre-existing post & pre-existing profile bio containing a blocked term to verify existing data is untouched
      state.communityPosts.push({
        id: 'legacy_post_wordlist_test',
        userId: 'local_buyer_2',
        timestamp: Date.now() - 60_000,
        clientId: randomUUID(),
        content: 'Legacy stored post with badword_en_test',
        gameId: 'pubg',
        imageMimes: [],
        likedBy: [],
        comments: [],
      });
      const buyer2 = state.users.find((u: { id: string }) => u.id === 'local_buyer_2');
      buyer2.profileBio = 'Legacy bio with yasak_ornek';
      state.orders.unshift({
        id: completedOrderId,
        userId: 'local_buyer_1',
        companionId: companion.id,
        serviceName: 'PUBG Mobile',
        quantity: 1,
        unitPrice: 10,
        totalPrice: 10,
        status: 'COMPLETED',
        fundingStatus: 'SETTLED',
        createdAt: Date.now() - 30_000,
        completedAt: Date.now() - 5_000,
      });
      writeFileSync(storagePath, JSON.stringify(state, null, 2));
    });

    const reviewsBefore = app.state().reviews.length;
    for (const [content, term] of [
      ['Review mentioning badword_en_test here', 'badword_en_test'],
      ['تقييم فيه ممنوعتجريبي', 'ممنوعتجريبي'],
      ['Harika ama YASAKİFADE', 'yasakifade'],
    ] as const) {
      const refusedReview = await api(app.origin, '/api/reviews', buyer1Token, 'POST', { orderId: completedOrderId, rating: 4, content });
      assertBlocked(refusedReview.status, await refusedReview.json(), 'content', [term]);
    }
    expect(app.state().reviews.length).toBe(reviewsBefore);
    const reviewRes = await api(app.origin, '/api/reviews', buyer1Token, 'POST', {
      orderId: completedOrderId,
      rating: 4,
      content: 'Friendly teammate, great callouts',
    });
    expect(reviewRes.status).toBe(201);
    expect(app.state().reviews.length).toBe(reviewsBefore + 1);

    // 3. Pre-existing stored post remains readable and unchanged
    const legacyPostRes = await api(app.origin, '/api/community/posts/legacy_post_wordlist_test', buyer1Token);
    expect(legacyPostRes.status).toBe(200);
    expect((await legacyPostRes.json()).content).toBe('Legacy stored post with badword_en_test');

    // 4. Updating another field (country) on a profile with legacy bio is NOT retroactively blocked
    const patchCountryRes = await api(app.origin, '/api/profile/me', buyer2Token, 'PATCH', {
      country: 'AE',
    });
    expect(patchCountryRes.status).toBe(200);
    expect((await patchCountryRes.json()).bio).toBe('Legacy bio with yasak_ornek');
    // Also verify companion token still valid (keeps variable used)
    expect((await api(app.origin, '/api/profile/me', companionToken)).status).toBe(200);
  }, 30_000);

  it('emits a clear startup warning when CONTENT_WORDLIST_PATH is unset or missing without crashing', async () => {
    const waitLogEvent = async (rootDir: string, stdoutFn: () => string, event: string) => {
      await expect.poll(() => {
        if (stdoutFn().includes(event)) return true;
        try {
          return readFileSync(path.join(rootDir, 'logs/dev.log'), 'utf8').includes(event);
        } catch {
          return false;
        }
      }).toBe(true);
    };

    const appNoEnv = await isolatedApp();
    try {
      await waitLogEvent(appNoEnv.root, appNoEnv.log, 'content_wordlist_disabled');
    } finally {
      await appNoEnv.stop();
    }

    const appMissing = await isolatedApp({
      env: { CONTENT_WORDLIST_PATH: path.join(tmpdir(), 'definitely-missing-wordlist.json') },
    });
    try {
      await waitLogEvent(appMissing.root, appMissing.log, 'content_wordlist_missing');
    } finally {
      await appMissing.stop();
    }
  }, 30_000);
});
