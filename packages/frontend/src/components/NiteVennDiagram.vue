<!--
  SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="venn" aria-label="Diagrama de Venn dos participantes">
	<div class="project-label project-label-a">Conjunto A · {{ projetoA }}</div>
	<div class="project-label project-label-b">Conjunto B · {{ projetoB }}</div>
	<!-- O desenho e os textos escalam juntos com a largura (unidades cqw), então fica igual no celular e no PC. -->
	<div class="venn-area">
		<svg class="venn-svg" viewBox="0 0 100 66" aria-hidden="true">
			<defs>
				<clipPath :id="`${uid}-dentro-a`"><circle cx="35" cy="33" r="32"/></clipPath>
				<mask :id="`${uid}-fora-b`"><rect width="100" height="66" fill="white"/><circle cx="65" cy="33" r="32" fill="black"/></mask>
				<mask :id="`${uid}-fora-a`"><rect width="100" height="66" fill="white"/><circle cx="35" cy="33" r="32" fill="black"/></mask>
			</defs>
			<circle cx="35" cy="33" r="32" class="fill-a" :class="{ ativa: ativa('a-only') }" :mask="`url(#${uid}-fora-b)`"/>
			<circle cx="65" cy="33" r="32" class="fill-b" :class="{ ativa: ativa('b-only') }" :mask="`url(#${uid}-fora-a)`"/>
			<circle cx="65" cy="33" r="32" class="fill-ab" :class="{ ativa: ativa('intersection') }" :clip-path="`url(#${uid}-dentro-a)`"/>
			<circle cx="35" cy="33" r="32" class="borda borda-a" vector-effect="non-scaling-stroke"/>
			<circle cx="65" cy="33" r="32" class="borda borda-b" vector-effect="non-scaling-stroke"/>
		</svg>
		<div v-for="r in REGIOES" :key="r.id" class="regiao" :class="[r.classe, { inativa: !ativa(r.id) }]">
			<strong>{{ regioes[r.id].length }}</strong>
			<span class="rotulo">{{ r.rotulo }}</span>
			<ul>
				<li v-for="(nome, i) in nomes[r.id].visiveis" :key="i">{{ nome }}</li>
				<li v-if="nomes[r.id].resto > 0" class="mais">e mais {{ nomes[r.id].resto }}</li>
			</ul>
		</div>
	</div>
	<p class="region-summary">A: {{ totalA }} participantes <span>·</span> B: {{ totalB }} participantes</p>
</section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { OperacaoConjunto, Participante, RegiaoDiagramaVenn } from '@/domain/nite-participants.js';

const props = defineProps<{
	projetoA: string;
	projetoB: string;
	totalA: number;
	totalB: number;
	regioes: Record<RegiaoDiagramaVenn, Participante[]>;
	destaque: OperacaoConjunto;
}>();

const REGIOES: { id: RegiaoDiagramaVenn; classe: string; rotulo: string }[] = [
	{ id: 'a-only', classe: 'regiao-a', rotulo: 'exclusivos de A' },
	{ id: 'intersection', classe: 'regiao-ab', rotulo: 'em comum' },
	{ id: 'b-only', classe: 'regiao-b', rotulo: 'exclusivos de B' },
];

// Regiões que a operação escolhida acende; as outras ficam apagadas.
const ATIVAS: Record<OperacaoConjunto, RegiaoDiagramaVenn[]> = {
	'union': ['a-only', 'intersection', 'b-only'],
	'intersection': ['intersection'],
	'difference': ['a-only'],
	'reverse-difference': ['b-only'],
};

function ativa(regiao: RegiaoDiagramaVenn): boolean {
	return ATIVAS[props.destaque].includes(regiao);
}

// Ids únicos para as máscaras do SVG, caso o diagrama apareça mais de uma vez na tela.
const uid = `nite-venn-${Math.random().toString(36).slice(2, 8)}`;

// No desenho, só nome e sobrenome: "Vitor dos Anjos Silva de Araujo" vira "Vitor Araujo".
// A lista completa, abaixo do diagrama, continua com o nome inteiro.
// Também corrige a inicial maiúscula, porque a planilha tem nomes como "Renan pires andrade".
const SUFIXOS = new Set(['filho', 'filha', 'neto', 'neta', 'júnior', 'junior', 'jr', 'jr.', 'sobrinho', 'sobrinha']);
const inicialMaiuscula = (palavra: string) => palavra.charAt(0).toLocaleUpperCase('pt-BR') + palavra.slice(1);

function nomeCurto(nome: string): string {
	const partes = nome.trim().split(/\s+/);
	const ultimo = partes[partes.length - 1];
	const escolhidas = partes.length <= 2 ? partes
		: SUFIXOS.has(ultimo.toLowerCase()) ? [partes[0], partes[partes.length - 2], ultimo]
		: [partes[0], ultimo];
	return escolhidas.map(inicialMaiuscula).join(' ');
}

// Até 5 nomes por região; com mais gente, mostra 4 e "e mais N".
const LIMITE = 5;
const nomes = computed(() => {
	const montar = (lista: Participante[]) => lista.length <= LIMITE
		? { visiveis: lista.map((p) => nomeCurto(p.nome)), resto: 0 }
		: { visiveis: lista.slice(0, LIMITE - 1).map((p) => nomeCurto(p.nome)), resto: lista.length - (LIMITE - 1) };
	return {
		'a-only': montar(props.regioes['a-only']),
		'intersection': montar(props.regioes.intersection),
		'b-only': montar(props.regioes['b-only']),
	} satisfies Record<RegiaoDiagramaVenn, { visiveis: string[]; resto: number }>;
});
</script>

<style lang="scss" scoped>
.venn { min-width: 0; }
.project-label { font-weight: 700; text-align: center; margin-bottom: 6px; overflow-wrap: anywhere; }
.project-label-a { color: #ff6e9c; }
.project-label-b { color: #69b7ff; margin-bottom: 14px; }

.venn-area {
	position: relative;
	width: 100%;
	max-width: 680px;
	margin: 0 auto;
	aspect-ratio: 100 / 66;
	container-type: inline-size;
}

.venn-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.fill-a { fill: rgb(239 73 127); }
.fill-b { fill: rgb(51 146 227); }
.fill-ab { fill: rgb(150 92 230); }
.fill-a, .fill-b, .fill-ab { opacity: .16; transition: opacity .2s; }
.fill-a.ativa, .fill-b.ativa { opacity: .4; }
.fill-ab.ativa { opacity: .6; }
.borda { fill: none; stroke-width: 2.5px; }
.borda-a { stroke: #ff6e9c; }
.borda-b { stroke: #62b6ff; }

// Cada bloco de texto fica no meio da sua região: só A (esquerda), A ∩ B (centro) e só B (direita).
.regiao {
	position: absolute;
	top: 50%;
	transform: translateY(-50%);
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	font-size: 12px;
	font-size: clamp(10px, 3.4cqw, 15px);
	line-height: 1.25;
	transition: opacity .2s;
}
.regiao-a { left: 5.5%; width: 27%; }
.regiao-ab { left: 35%; width: 30%; }
.regiao-b { left: 67.5%; width: 27%; }
.regiao strong { font-size: 1.9em; line-height: 1.1; }
.regiao .rotulo { font-size: .85em; opacity: .8; margin-bottom: .4em; }
.regiao ul { margin: 0; padding: 0; list-style: none; }
.regiao li { overflow-wrap: anywhere; }
.regiao .mais { opacity: .75; font-style: italic; }
.inativa { opacity: .45; }

.region-summary { text-align: center; color: var(--MI_THEME-fgTransparentWeak); font-size: .9em; margin: 12px 0 8px; }
</style>
