/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import sharp from 'sharp';
import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { Injectable } from '@nestjs/common';

export interface MediaHashSignature {
	phash: string;
	phashMid: string | null;
	phashEnd: string | null;
}

@Injectable()
export class ServicoHashPercentual {
	/**
	 * Calcula o dHash (64 bits) de imagem estática via gradiente horizontal 8x9.
	 */
	public async computeImageDHash(input: string | Buffer): Promise<string> {
		const { data } = await sharp(input)
			.grayscale()
			.resize(9, 8, { fit: 'fill', kernel: sharp.kernel.cubic })
			.raw()
			.toBuffer({ resolveWithObject: true });

		let bits = '';
		for (let y = 0; y < 8; y++) {
			for (let x = 0; x < 8; x++) {
				const left = data[y * 9 + x];
				const right = data[y * 9 + (x + 1)];
				bits += left > right ? '1' : '0';
			}
		}
		return bits;
	}

	/**
	 * Extrai assinatura temporal de 3 quadros (15%, 50%, 85%) para GIFs e vídeos.
	 */
	public async computeTemporalDHash(filePath: string): Promise<MediaHashSignature> {
		const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nite-phash-'));
		try {
			await new Promise<void>((resolve, reject) => {
				ffmpeg(filePath)
					.on('end', () => resolve())
					.on('error', (err: Error) => reject(err))
					.screenshots({
						timestamps: ['15%', '50%', '85%'],
						filename: 'frame-%i.png',
						folder: tmpDir,
						size: '32x32',
					});
			});

			const h1 = await this.computeImageDHash(path.join(tmpDir, 'frame-1.png'));
			const h2 = await this.computeImageDHash(path.join(tmpDir, 'frame-2.png'));
			const h3 = await this.computeImageDHash(path.join(tmpDir, 'frame-3.png'));

			return { phash: h1, phashMid: h2, phashEnd: h3 };
		} finally {
			await fs.rm(tmpDir, { recursive: true, force: true });
		}
	}
}