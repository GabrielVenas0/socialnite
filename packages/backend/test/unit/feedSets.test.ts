process.env.NODE_ENV = 'test';

import { describe, expect, test } from '@jest/globals';
import { deriveViewerFeedSets } from '@/models/feed-sets.js';
import { buildMixedFeedSetSql } from '@/services/timeline/FeedTimelineService.js';

describe('deriveViewerFeedSets', () => {
	test('derives union, difference, symmetric difference, exclusions, and unseen candidates', () => {
		const result = deriveViewerFeedSets('viewer' as any, {
			universal: new Set(['follow', 'interest', 'both', 'blocked', 'seen', 'other'] as any),
			authorOf: new Map([
				['follow', 'followee'], ['both', 'followee'], ['blocked', 'blocked-user'],
			] as any),
			followingUsers: new Set(['followee'] as any),
			interestTags: new Set(['music']),
			interestMedia: new Set(),
			postTags: new Map([
				['interest', new Set(['music'])], ['both', new Set(['music'])],
			] as any),
			postMedia: new Map(),
			blockedUsers: new Set(['blocked-user'] as any),
			mutedUsers: new Set(),
			viewedPosts: new Set(['seen'] as any),
			restrictiveNsfwFilter: false,
		});

		expect(result.followingPosts).toEqual(new Set(['follow', 'both']));
		expect(result.interestPosts).toEqual(new Set(['interest', 'both']));
		expect(result.candidatePosts).toEqual(new Set(['follow', 'interest', 'both']));
		expect(result.discoveryPosts).toEqual(new Set(['follow', 'interest']));
		expect(result.mutedPosts).toEqual(new Set(['blocked']));
		expect(result.unseenCandidatePosts).toEqual(new Set(['follow', 'interest', 'both']));
	});

	test('removes sensitive candidates only when restrictive NSFW filtering is enabled', () => {
		const base = {
			universal: new Set(['sensitive'] as any), authorOf: new Map([['sensitive', 'followee']] as any),
			followingUsers: new Set(['followee'] as any), interestTags: new Set(), interestMedia: new Set(),
			postTags: new Map(), postMedia: new Map(), blockedUsers: new Set(), mutedUsers: new Set(),
			sensitivePosts: new Set(['sensitive'] as any),
		};
		expect(deriveViewerFeedSets('viewer' as any, { ...base, restrictiveNsfwFilter: false }).candidatePosts.has('sensitive' as any)).toBe(true);
		expect(deriveViewerFeedSets('viewer' as any, { ...base, restrictiveNsfwFilter: true }).candidatePosts.has('sensitive' as any)).toBe(false);
	});
});

describe('buildMixedFeedSetSql', () => {
	const input = {
		viewerId: 'viewer', followeeIds: ['followee'], interestTags: ['music'],
		seenPostIds: ['seen'], blockedUserIds: ['blocked'], mutedUserIds: ['muted'],
		restrictiveNsfwFilter: true, limit: 15, offset: 5,
	};

	test('generates union, difference, filters, and relevance ordering', () => {
		const sql = buildMixedFeedSetSql(input);
		expect(sql).toContain('UNION');
		expect(sql).toContain('NOT EXISTS (SELECT 1 FROM V');
		expect(sql).toContain('NOT EXISTS (SELECT 1 FROM B');
		expect(sql).toContain('n."visibility" = \'public\'');
		expect(sql).toContain('c."cw" IS NULL');
		expect(sql).toContain('ORDER BY (');
		expect(sql).toContain(') DESC, c."id" DESC');
		expect(sql).toContain('LIMIT 15');
		expect(sql).toContain('OFFSET 5');
	});

	test('escapes literals and omits empty exclusion sets', () => {
		const sql = buildMixedFeedSetSql({ viewerId: 'viewer', interestTags: ["kid's"], limit: 1 });
		expect(sql).toContain("'kid''s'");
		expect(sql).not.toContain('FROM V');
		expect(sql).not.toContain('FROM B');
		expect(sql).toContain('ORDER BY (');
	});
});
