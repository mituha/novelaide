import { invoke as e } from "@tauri-apps/api/core";
import { listen as t } from "@tauri-apps/api/event";
// guest-js/domain/tools.ts
var n = [
	{
		name: "read_file",
		description: "プロジェクト内のファイル（原稿・設定・プロット等）を読み込みます。エディターで開かれている未保存バッファを最優先します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: {
				path: {
					type: "string",
					description: "読み込み対象のファイルパス（プロジェクト相対パスまたはファイル名）"
				},
				offset: {
					type: "number",
					description: "開始行番号（1-indexed, 省略時は先頭）"
				},
				limit: {
					type: "number",
					description: "最大読み込み行数（省略時はファイル末尾まで）"
				}
			},
			required: ["path"]
		}
	},
	{
		name: "get_open_documents",
		description: "現在エディターで開かれているドキュメント（タブ）一覧と未保存（dirty）状態を取得します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: {},
			required: []
		}
	},
	{
		name: "get_active_document",
		description: "現在フォーカスされている原稿の最新バッファ（未保存テキスト含む）を取得します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: { side: {
				type: "string",
				enum: ["left", "right"],
				description: "左右ペインの指定（省略時はアクティブペイン）"
			} },
			required: []
		}
	},
	{
		name: "search_metadata",
		description: "作品内の設定資料（登場人物・地名・世界観・プロット）のFrontmatterおよび本文をキーワード検索します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: { query: {
				type: "string",
				description: "検索するキーワードやキャラクター名（例: \"主人公\", \"帝都\", \"魔法\"）"
			} },
			required: ["query"]
		}
	},
	{
		name: "scan_proofread",
		description: "原稿テキストに対し、純Rust製 Lindera による本格校正（三点リーダー、会話文末、重言、ら抜き言葉等）を実行します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: { text: {
				type: "string",
				description: "校正対象のテキスト（省略時は現在アクティブな原稿の全バッファ）"
			} },
			required: []
		}
	},
	{
		name: "extract_ruby",
		description: "本文内の難読漢字や固有名詞からルビ候補を自動抽出し、novelaid形式（|親文字《ルビ》）を返却します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: { text: {
				type: "string",
				description: "ルビ抽出対象のテキスト（省略時は現在アクティブな原稿の全バッファ）"
			} },
			required: []
		}
	},
	{
		name: "get_project_structure",
		description: "プロジェクト内のファイルツリー構造（原稿・設定・プロット一覧）を取得します。",
		permission: "read",
		parameters: {
			type: "object",
			properties: {},
			required: []
		}
	},
	{
		name: "write_file",
		description: "ファイルの内容を新規作成または全置換更新します（エディターバッファへ即時同期、未保存状態）。",
		permission: "write",
		parameters: {
			type: "object",
			properties: {
				path: {
					type: "string",
					description: "書き込み対象のファイルパス（プロジェクト相対パス）"
				},
				content: {
					type: "string",
					description: "ファイルの内容"
				}
			},
			required: ["path", "content"]
		}
	},
	{
		name: "edit_file",
		description: "原稿または設定ファイルに対し、完全一致テキスト置換（oldText -> newText）による安全な部分編集を適用します。",
		permission: "write",
		parameters: {
			type: "object",
			properties: {
				path: {
					type: "string",
					description: "編集対象のファイルパス（プロジェクト相対パス）"
				},
				edits: {
					type: "array",
					description: "置換ブロックの配列",
					items: {
						type: "object",
						properties: {
							oldText: {
								type: "string",
								description: "置換前の完全一致テキスト（原稿内のテキストと完全一致する必要があります）"
							},
							newText: {
								type: "string",
								description: "置換後の新しいテキスト"
							}
						},
						required: ["oldText", "newText"]
					}
				}
			},
			required: ["path", "edits"]
		}
	}
];
function r(e) {
	return e === "none" ? [] : e === "read" ? n.filter((e) => e.permission === "read") : n;
}
// guest-js/index.ts
async function i() {
	return await e("plugin:novelaid-mcp|get_mcp_status");
}
async function a(t, n) {
	return await e("plugin:novelaid-mcp|start_mcp_server", {
		port: t,
		permission: n
	});
}
async function o() {
	return await e("plugin:novelaid-mcp|stop_mcp_server");
}
async function s(t) {
	return await e("plugin:novelaid-mcp|respond_tool_call", { payload: t });
}
async function c(t) {
	return await e("plugin:novelaid-mcp|update_mcp_config", { config: t });
}
async function l(e) {
	return await t("mcp://tool-call", async (t) => {
		let { callId: n } = t.payload;
		try {
			let { result: r, isError: i } = await e(t.payload);
			await s({
				callId: n,
				result: r,
				isError: !!i
			}).catch((e) => console.warn("[novelaid-mcp] Failed to respond tool call:", e));
		} catch (e) {
			await s({
				callId: n,
				result: { error: String(e?.message || e) },
				isError: !0
			}).catch((e) => console.warn("[novelaid-mcp] Failed to respond error tool call:", e));
		}
	});
}
export { n as NOVELAID_TOOLS, r as getFilteredTools, i as getMcpStatus, l as listenToolCalls, s as respondToolCall, a as startMcpServer, o as stopMcpServer, c as updateMcpConfig };

//# sourceMappingURL=index.js.map