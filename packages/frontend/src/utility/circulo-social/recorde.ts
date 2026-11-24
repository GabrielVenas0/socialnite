/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Círculo Social: recorde no aparelho e identificação no ranking.
// O ranking reaproveita os endpoints do jogo das bolhas (bubble-game/register
// e bubble-game/ranking), separado pelo modo de jogo abaixo.

import { miLocalStorage } from '@/local-storage.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';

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

// Social Nite: o progresso fica na conta (registro do Misskey), para valer em qualquer
// aparelho, e também no aparelho, como reserva. Vale o mais recente dos dois.
// `fase: 0` na conta quer dizer "sem progresso" (partida terminada ou começada do zero).
const ESCOPO_DA_CONTA = ['client', 'circuloSocial'];

function chaveDaConta(modo: ModoDoJogo): string {
	return `progresso-${modo}`;
}

function semProgresso(): ProgressoSalvo {
	return { fase: 0, pontos: [0, 0, 0, 0], resultados: [[], [], [], []], salvoEm: Date.now() };
}

function formatoValido(p: unknown): p is ProgressoSalvo {
	const q = p as ProgressoSalvo | null;
	return q != null && typeof q === 'object' && typeof q.fase === 'number' && typeof q.salvoEm === 'number'
		&& Array.isArray(q.pontos) && q.pontos.length === 4 && Array.isArray(q.resultados);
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
		// sem armazenamento (janela anônima): fica só o da conta
	}
}

async function lerDaConta(modo: ModoDoJogo): Promise<ProgressoSalvo | null> {
	try {
		const valor = await misskeyApi('i/registry/get', { scope: ESCOPO_DA_CONTA, key: chaveDaConta(modo) });
		return formatoValido(valor) ? valor : null;
	} catch {
		return null; // ainda não salvou nada nesta conta (ou está sem conexão)
	}
}

function gravarNaConta(modo: ModoDoJogo, valor: ProgressoSalvo): void {
	misskeyApi('i/registry/set', { scope: ESCOPO_DA_CONTA, key: chaveDaConta(modo), value: valor }).catch(() => {
		// sem conexão: fica o do aparelho, e a próxima fase concluída tenta de novo
	});
}

/** Progresso deste modo (o mais recente entre a conta e o aparelho), ou null se não houver. */
export async function lerProgresso(modo: ModoDoJogo): Promise<ProgressoSalvo | null> {
	const doAparelho = lerTodosProgressos()[chaveProgresso(modo)];
	const daConta = await lerDaConta(modo);
	const candidatos = [daConta, formatoValido(doAparelho) ? doAparelho : null].filter((x): x is ProgressoSalvo => x != null);
	candidatos.sort((a, b) => b.salvoEm - a.salvoEm);
	const p = candidatos[0];
	if (p == null || p.fase < 1 || p.fase > 3) return null;
	return p;
}

export function salvarProgresso(modo: ModoDoJogo, progresso: ProgressoSalvo): void {
	const valor = { ...progresso, salvoEm: Date.now() };
	const todos = lerTodosProgressos();
	todos[chaveProgresso(modo)] = valor;
	gravarTodosProgressos(todos);
	gravarNaConta(modo, valor);
}

export function apagarProgresso(modo: ModoDoJogo): void {
	const todos = lerTodosProgressos();
	delete todos[chaveProgresso(modo)];
	gravarTodosProgressos(todos);
	gravarNaConta(modo, semProgresso());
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
