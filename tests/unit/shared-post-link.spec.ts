// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { captureSharedPostLink, takeSharedPostId } from '../../client/app/sharedPostLink';

describe('shared post links', () => {
  it('keeps the post id for after sign-in, takes it off the address bar and hands it out once', () => {
    window.history.replaceState(null, '', '/?postId=post_42&lang=ar#top');
    captureSharedPostLink();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/?lang=ar#top');
    expect(takeSharedPostId()).toBe('post_42');
    expect(takeSharedPostId()).toBeNull();
  });

  it('does nothing without a post id', () => {
    window.history.replaceState(null, '', '/?postId=%20');
    captureSharedPostLink();
    expect(takeSharedPostId()).toBeNull();
  });
});
