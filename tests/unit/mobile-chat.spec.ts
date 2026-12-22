import { expect, it } from 'vitest';
import { buildTimeline, lastSequence, mergeMessages } from '../../mobile/src/lib/chat.js';
import { GraphemeSegmenter, installSegmenter } from '../../mobile/src/lib/intl-segmenter.js';
import type { ConversationOrderEvent, DirectMessage } from '../../shared/directMessages.js';

const message = (sequence: number, createdAt = sequence * 10): DirectMessage => ({ sequence, senderId: 'u', content: 'm' + sequence, createdAt });
const event = (kind: ConversationOrderEvent['kind'], createdAt: number): ConversationOrderEvent => ({ orderId: 'o', serviceName: 'PUBG Mobile', kind, createdAt });

it('merges polled and sent messages by sequence without duplicates', () => {
  const merged = mergeMessages([message(1), message(2)], [message(2), message(4), message(3)]);
  expect(merged.map(item => item.sequence)).toEqual([1, 2, 3, 4]);
  expect(lastSequence(merged)).toBe(4);
  expect(lastSequence([])).toBe(0);
});
it('orders messages and order milestones by time, milestone first on a tie', () => {
  const timeline = buildTimeline([message(1), message(2)], [event('PLACED', 5), event('ACCEPTED', 20)], false);
  expect(timeline.map(entry => entry.key)).toEqual(['eoPLACED', 'm1', 'eoACCEPTED', 'm2']);
});
it('holds back milestones older than the first loaded message while older messages remain', () => {
  const timeline = buildTimeline([message(5), message(6)], [event('PLACED', 5), event('COMPLETED', 55)], true);
  expect(timeline.map(entry => entry.key)).toEqual(['m5', 'eoCOMPLETED', 'm6']);
});
it('gives engines without Intl.Segmenter a grapheme splitter and leaves a real one alone', () => {
  const units = new GraphemeSegmenter().segment('né👨‍👩‍👧ي').map(part => part.segment);
  expect(units).toEqual(['n', 'é', '👨‍👩‍👧', 'ي']);
  const bare: { Segmenter?: unknown } = {};
  installSegmenter(bare);
  expect(bare.Segmenter).toBe(GraphemeSegmenter);
  const native = { Segmenter: Intl.Segmenter };
  installSegmenter(native);
  expect(native.Segmenter).toBe(Intl.Segmenter);
});
