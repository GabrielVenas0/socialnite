/*
 * SPDX-FileCopyrightText: syuilo and misskey-project (SocialNite fork)
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { deriveViewerFeedSets } from '@/models/feed-sets.js';
import type { PostId, UserId } from '@/models/feed-sets.js';
import { isFeedEligible } from '@/services/feed-eligibility.js';

export interface RankableFeedPost {
	readonly id: PostId;
	readonly userId: UserId;
	readonly createdAt: Date;
	readonly tags?: readonly string[];
	readonly attachedFileTypes?: readonly string[];
}

export interface FeedRankingContext {
	readonly viewerId: UserId;
	readonly followingUsers: ReadonlySet<UserId>;
	readonly interestTags: ReadonlySet<string>;
	readonly blockedUsers: ReadonlySet<UserId>;
	readonly mutedUsers: ReadonlySet<UserId>;
	readonly viewedPosts?: ReadonlySet<PostId>;
	readonly now?: number;
}

/** E = (p_follow ∨ p_interest) ∧ ¬p_nsfw ∧ ¬p_muted. */
export function rankEligibleFeedPosts<T extends RankableFeedPost>(
	posts: readonly T[],
	context: FeedRankingContext,
): T[] {
	const sensitivePosts = new Set<PostId>();
	const derived = deriveViewerFeedSets(context.viewerId, {
		universal: new Set(posts.map(post => post.id)),
		authorOf: new Map(posts.map(post => [post.id, post.userId])),
		followingUsers: context.followingUsers,
		interestTags: context.interestTags,
		interestMedia: new Set(),
		postTags: new Map(posts.map(post => [post.id, new Set(post.tags ?? [])])),
		postMedia: new Map(posts.map(post => [post.id, new Set(post.attachedFileTypes ?? [])])),
		blockedUsers: context.blockedUsers,
		mutedUsers: context.mutedUsers,
		viewedPosts: context.viewedPosts,
		sensitivePosts,
		restrictiveNsfwFilter: false,
	});
	const now = context.now ?? Date.now();
	const DAY_MS = 86_400_000;
	const eligible = posts.filter(post => isFeedEligible(
		derived.followingPosts.has(post.id),
		derived.interestPosts.has(post.id),
		false,
		derived.mutedPosts.has(post.id),
	));

	return eligible.sort((a, b) => {
		const score = (post: T): number => {
			const followWeight = derived.followingPosts.has(post.id) ? 2 : 0;
			const interestWeight = derived.interestPosts.has(post.id) ? 1 : 0;
			const ageInDays = Math.max(0, now - post.createdAt.getTime()) / DAY_MS;
			const recency = 0.5 / (1 + ageInDays);
			const viewedAdjustment = derived.viewedPosts.has(post.id) ? -0.25 : 0;
			return followWeight + interestWeight + recency + viewedAdjustment;
		};
		return score(b) - score(a) || String(b.id).localeCompare(String(a.id));
	});
}
