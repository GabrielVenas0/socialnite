/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Brackets } from 'typeorm';
import type { NotesRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { QueryService } from '@/core/QueryService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import ActiveUsersChart from '@/core/chart/charts/active-users.js';
import { DI } from '@/di-symbols.js';
import { RoleService } from '@/core/RoleService.js';
import { ApiError } from '../../error.js';
import type { BlockingsRepository, FollowingsRepository, MutingsRepository, NoteFavoritesRepository, PromoReadsRepository } from '@/models/_.js';
import { In } from 'typeorm';
import { rankEligibleFeedPosts } from '@/services/timeline/feed-ranking.js';
import { IdService } from '@/core/IdService.js';

const SET_BASED_FEED_ENABLED = process.env.SET_BASED_FEED_ENABLED === 'true';

export const meta = {
	tags: ['notes'],

	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			ref: 'Note',
		},
	},

	errors: {
		gtlDisabled: {
			message: 'Global timeline has been disabled.',
			code: 'GTL_DISABLED',
			id: '0332fc13-6ab2-4427-ae80-a9fadffd1a6b',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		withFiles: { type: 'boolean', default: false },
		withRenotes: { type: 'boolean', default: true },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
		sinceId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
		sinceDate: { type: 'integer' },
		untilDate: { type: 'integer' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,
		@Inject(DI.followingsRepository)
		private followingsRepository: FollowingsRepository,
		@Inject(DI.blockingsRepository)
		private blockingsRepository: BlockingsRepository,
		@Inject(DI.mutingsRepository)
		private mutingsRepository: MutingsRepository,
		@Inject(DI.noteFavoritesRepository)
		private noteFavoritesRepository: NoteFavoritesRepository,
		@Inject(DI.promoReadsRepository)
		private promoReadsRepository: PromoReadsRepository,

		private noteEntityService: NoteEntityService,
		private queryService: QueryService,
		private roleService: RoleService,
		private activeUsersChart: ActiveUsersChart,
		private idService: IdService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const policies = await this.roleService.getUserPolicies(me ? me.id : null);
			if (!policies.gtlAvailable) {
				throw new ApiError(meta.errors.gtlDisabled);
			}

			//#region Construct query
			const query = this.queryService.makePaginationQuery(this.notesRepository.createQueryBuilder('note'),
				ps.sinceId, ps.untilId, ps.sinceDate, ps.untilDate)
				.andWhere('note.visibility = \'public\'')
				.andWhere('note.channelId IS NULL')
				.innerJoinAndSelect('note.user', 'user')
				.leftJoinAndSelect('note.reply', 'reply')
				.leftJoinAndSelect('note.renote', 'renote')
				.leftJoinAndSelect('reply.user', 'replyUser')
				.leftJoinAndSelect('renote.user', 'renoteUser');

			this.queryService.generateBaseNoteFilteringQuery(query, me);
			if (me) this.queryService.generateMutedUserRenotesQueryForNotes(query, me);

			if (ps.withFiles) {
				query.andWhere('note.fileIds != \'{}\'');
			}

			if (ps.withRenotes === false) {
				query.andWhere(new Brackets(qb => {
					qb.where('note.renoteId IS NULL');
					qb.orWhere(new Brackets(qb => {
						qb.where('note.text IS NOT NULL');
						qb.orWhere('note.fileIds != \'{}\'');
						qb.orWhere('0 < (SELECT COUNT(*) FROM poll WHERE poll."noteId" = note.id)');
					}));
				}));
			}
			//#endregion

			// A janela cronológica define os cursores da página; o ranking só
			// reordena essa janela, evitando mudar a semântica sinceId/untilId.
			const chronological = await query.orderBy('note.id', 'DESC').limit(ps.limit).getMany();
			let timeline = chronological;

			if (SET_BASED_FEED_ENABLED && me && chronological.length > 0) {
				const favoriteNotes = await this.noteFavoritesRepository.find({
					where: { userId: me.id },
					take: 100,
				});
				const favoriteNoteIds = [...new Set(favoriteNotes.map(favorite => favorite.noteId))];
				const postIds = chronological.map(post => post.id);
				const [followings, blockings, mutings, favoritedNotes, viewedPosts] = await Promise.all([
					this.followingsRepository.findBy({ followerId: me.id }),
					this.blockingsRepository.findBy({ blockerId: me.id }),
					this.mutingsRepository.createQueryBuilder('muting')
						.where('muting.muterId = :meId', { meId: me.id })
						.andWhere('(muting.expiresAt IS NULL OR muting.expiresAt > :now)', { now: new Date() })
						.getMany(),
					favoriteNoteIds.length === 0 ? Promise.resolve([]) : this.notesRepository.find({
						where: { id: In(favoriteNoteIds) },
						select: ['id', 'tags'],
					}),
					this.promoReadsRepository.find({ where: { userId: me.id, noteId: In(postIds) } }),
				]);
				const eligible = rankEligibleFeedPosts(chronological.map(post => ({
					...post,
					createdAt: this.idService.parse(post.id).date,
				})), {
					viewerId: me.id,
					followingUsers: new Set(followings.map(following => following.followeeId)),
					interestTags: new Set(favoritedNotes.flatMap(note => note.tags ?? [])),
					blockedUsers: new Set(blockings.map(blocking => blocking.blockeeId)),
					mutedUsers: new Set(mutings.map(muting => muting.muteeId)),
					viewedPosts: new Set(viewedPosts.map(viewed => viewed.noteId)),
				});
				// Conta nova/sem interesses: retornar timeline padrão explicitamente.
				if (eligible.length > 0) {
					timeline = eligible.map(post => chronological.find(candidate => candidate.id === post.id)!);
				}
			}

			process.nextTick(() => {
				if (me) {
					this.activeUsersChart.read(me);
				}
			});

			return await this.noteEntityService.packMany(timeline, me);
		});
	}
}
