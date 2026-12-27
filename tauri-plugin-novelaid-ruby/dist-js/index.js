import { invoke as e } from "@tauri-apps/api/core";
// guest-js/patterns.ts
var t = {
	PIPE: "|",
	FULLWIDTH_PIPE: "｜",
	OPEN_BRACKET: "《",
	CLOSE_BRACKET: "》",
	BOUTEN_OPEN: "《《",
	BOUTEN_CLOSE: "》》"
}, n = {
	RUBY_WITH_PIPE: /[|｜]([^|｜\n《》]+)《([^《》\n]+)》/g,
	RUBY_WITHOUT_PIPE: /([々〇\u4e00-\u9fcf\u3400-\u4dbf]+)《([^《》\n]+)》/g,
	BOUTEN: /《《([^《》\n]+)》》/g,
	MONARCH: {
		RUBY_PIPE: /[|｜]([^|｜\n《》]+)《([^《》\n]+)》/,
		RUBY_KANJI: /([々〇\u4e00-\u9fcf\u3400-\u4dbf]+)《([^《》\n]+)》/,
		BOUTEN: /《《[^》]*》》/
	}
}, r = {
	DIALOGUE: /「(.*?)」/g,
	DIALOGUE_DOUBLE: /『(.*?)』/g,
	LINE_START: /^\s*[「『]/,
	MONARCH: {
		DIALOGUE_START: /「/,
		DIALOGUE_END: /」/,
		DIALOGUE_DOUBLE_START: /『/,
		DIALOGUE_DOUBLE_END: /』/
	}
}, i = {
	RUBY_WITH_PIPE: n.RUBY_WITH_PIPE,
	RUBY_WITHOUT_PIPE: n.RUBY_WITHOUT_PIPE,
	BOUTEN: n.BOUTEN,
	DIALOGUE: r.DIALOGUE,
	DIALOGUE_DOUBLE: r.DIALOGUE_DOUBLE,
	FULL_WIDTH_SPACE: /\u3000/g,
	HALF_WIDTH_SPACE: / /g,
	NEWLINE: /\n/g,
	WHITESPACE_AND_NEWLINE: /[\s\u3000]/g,
	DIALOGUE_LINE_START: r.LINE_START
}, a = {
	...n.MONARCH,
	...r.MONARCH
}, o = [
	{
		open: "「",
		close: "」",
		label: "」 を閉じる",
		name: "鉤括弧（会話文）"
	},
	{
		open: "『",
		close: "』",
		label: "』 を閉じる",
		name: "二重鉤括弧（セリフ・強調・電話）"
	},
	{
		open: "（",
		close: "）",
		label: "） を閉じる",
		name: "丸括弧（心情・補足）"
	},
	{
		open: "【",
		close: "】",
		label: "】 を閉じる",
		name: "隅付き括弧（見出し・場面）"
	},
	{
		open: "［",
		close: "］",
		label: "］ を閉じる",
		name: "角括弧"
	},
	{
		open: "〈",
		close: "〉",
		label: "〉 を閉じる",
		name: "山括弧"
	},
	{
		open: "《",
		close: "》",
		label: "》 を閉じる",
		name: "二重山括弧（ルビ等）"
	},
	{
		open: "〔",
		close: "〕",
		label: "〕 を閉じる",
		name: "亀甲括弧"
	}
], s = {
	PAIRS: o,
	OPEN_CHARS: o.map((e) => e.open),
	CLOSE_CHARS: o.map((e) => e.close),
	SILENT_CHARS: [
		"。",
		"、",
		...o.map((e) => e.close)
	]
};
// guest-js/index.ts
function c(e, t) {
	return `|${e}《${t}》`;
}
function l(e) {
	return e ? e.replace(/｜([^|｜\n《》]+《[^《》\n]+》)/g, "|$1") : "";
}
function u(e) {
	let t = !!(e && e.length > 0), n = t ? e.replace(/[$}\\]/g, "\\$&") : "";
	return {
		label: "ルビ: |漢字《かんじ》",
		insertText: t ? `|${n}《\${1:よみ}》` : "|${1:漢字}《${2:よみ}》",
		detail: t ? `ルビ記法: |${e}《…》` : "ルビ記法（novelaid標準）",
		filterText: t ? `${e} ルビ るび ruby 漢字 かんじ |｜` : "ルビ るび ruby 漢字 かんじ |｜",
		documentation: t ? `選択中の「${e}」にルビ記法を適用します。Tabキーで読みの入力へジャンプできます。` : "小説ルビ記法スニペット。Tabキーで漢字と読みに順次ジャンプできます。",
		sortText: "03_ruby"
	};
}
function d(e) {
	let t = !!(e && e.length > 0), n = t ? e.replace(/[$}\\]/g, "\\$&") : "";
	return {
		label: "傍点: 《《強調》》",
		insertText: t ? `《《${n}》》` : "《《${1:テキスト}》》",
		detail: t ? `傍点記法: 《《${e}》》` : "傍点記法（強調）",
		filterText: t ? `${e} 傍点 ぼうてん 強調 きょうちょう 《《` : "傍点 ぼうてん 強調 きょうちょう 《《",
		documentation: t ? `選択中の「${e}」を傍点（《《…》》）で囲みます。` : "傍点記法スニペット。Tabキーでテキスト部分を直接入力できます。",
		sortText: "04_bouten"
	};
}
var f = (e) => e >= "぀" && e <= "ゟ", p = (e) => e >= "一" && e <= "鿿" || e === "々" || e === "〇";
function m(e, t) {
	if (!e || !t) return "";
	let n = Array.from(e), r = Array.from(t);
	if (!n.some(p)) return c(e, t);
	let i = 0;
	for (; i < n.length && i < r.length && f(n[i]) && n[i] === r[i];) i++;
	let a = n.length, o = r.length, s = [];
	for (; a > i && o > i && f(n[a - 1]) && n[a - 1] === r[o - 1];) s.push(n[a - 1]), a--, o--;
	if (s.reverse(), s.length === 0 && r.every(f)) {
		let e = a, t = [];
		for (; e > i && f(n[e - 1]);) t.push(n[e - 1]), e--;
		e > i && n.slice(i, e).some(p) && (t.reverse(), s.push(...t), a = e);
	}
	let l = n.slice(i, a).join(""), u = r.slice(i, o).join("");
	return l && u && Array.from(l).some(p) ? `${n.slice(0, i).join("")}|${l}《${u}》${s.join("")}` : c(e, t);
}
async function h(t) {
	return await e("plugin:novelaid-ruby|transform_to_html", { text: t });
}
async function g(t) {
	return await e("plugin:novelaid-ruby|strip_ruby", { text: t });
}
async function _(t) {
	return await e("plugin:novelaid-ruby|strip_ruby_with_map", { text: t });
}
async function v(t) {
	return await e("plugin:novelaid-ruby|extract_ruby_text", { text: t });
}
async function y(t, n) {
	return await e("plugin:novelaid-ruby|count_characters", {
		text: t,
		options: n
	});
}
export { s as BRACKET_PATTERNS, r as DIALOGUE_PATTERNS, o as NOVEL_BRACKET_PAIRS, a as NOVEL_MONARCH_PATTERNS, i as NOVEL_PATTERNS, t as RUBY_CONSTANTS, n as RUBY_PATTERNS, y as countCharacters, d as createBoutenSnippet, u as createRubySnippet, v as extractRubyText, c as formatRuby, m as formatSmartRuby, l as normalizeRubyPipe, g as stripRuby, _ as stripRubyWithMap, h as transformToHtml };

//# sourceMappingURL=index.js.map