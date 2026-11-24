/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Círculo Social: recorde no aparelho e identificação no ranking.
// O ranking reaproveita os endpoints do jogo das bolhas (bubble-game/register
// e bubble-game/ranking), separado pelo modo de jogo abaixo.

import { miLocalStorage } from '@/local-storage.js';
import { $i } from '@/i.js';

export const MODO_DO_RANKING = 'circulo-social';
// Versão 2: os dois modos valem para o ranking e a pontuação vai no fim de cada fase.
export const VERSAO_DO_JOGO = 2;

export type ModoDoJogo = 'ficticia' | 'minha-rede';

/** Progresso salvo no fim de cada fase: `fase` é a próxima a jogar (de 1 a 3). */
export type ProgressoSalvo = {
	fase: number;
	pontos: number[];
	resultados: boolean[][];
	salvoEm: number;
};

function chaveProgresso(modo: ModoDoJogo): string {
	return `${$i?.id ?? 'visitante'}:${modo}`;
}

function lerTodosProgressos(): Record<string, ProgressoSalvo> {
	try {
		const bruto = miLocalStorage.getItem('circuloSocialProgresso');
		const obj = bruto ? JSON.parse(bruto) : {};
		return obj != null && typeof obj === 'object' ? obj : {};
	} catch {
		return {};
	}
}

function gravarTodosProgressos(todos: Record<string, ProgressoSalvo>): void {
	try {
		miLocalStorage.setItem('circuloSocialProgresso', JSON.stringify(todos));
	} catch {
		// sem armazenamento (janela anônima): o progresso só não fica salvo
	}
}

/** Progresso salvo deste modo, ou null se não houver (ou se a partida já terminou). */
export function lerProgresso(modo: ModoDoJogo): ProgressoSalvo | null {
	const p = lerTodosProgressos()[chaveProgresso(modo)];
	if (p == null || typeof p.fase !== 'number' || p.fase < 1 || p.fase > 3) return null;
	if (!Array.isArray(p.pontos) || p.pontos.length !== 4 || !Array.isArray(p.resultados)) return null;
	return p;
}

export function salvarProgresso(modo: ModoDoJogo, progresso: ProgressoSalvo): void {
	const todos = lerTodosProgressos();
	todos[chaveProgresso(modo)] = { ...progresso, salvoEm: Date.now() };
	gravarTodosProgressos(todos);
}

export function apagarProgresso(modo: ModoDoJogo): void {
	const todos = lerTodosProgressos();
	delete todos[chaveProgresso(modo)];
	gravarTodosProgressos(todos);
}

export function lerRecorde(): number {
	try {
		return Number(miLocalStorage.getItem('circuloSocialRecorde')) || 0;
	} catch {
		return 0;
	}
}

export function guardarRecorde(pontos: number): void {
	try {
		if (pontos > lerRecorde()) miLocalStorage.setItem('circuloSocialRecorde', String(pontos));
	} catch {
		// Sem armazenamento disponível (janela anônima, por exemplo): o recorde só não fica salvo.
	}
}
