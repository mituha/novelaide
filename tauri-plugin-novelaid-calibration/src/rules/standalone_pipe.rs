use crate::models::{CalibrationIssue, CalibrationRange};
use crate::rules::context::CalibrationContext;
use crate::rules::CalibrationRule;

/// ルビ記法（|親文字《ルビ》）を構成しない単独の半角パイプ「|」を検出するルール
///
/// 小説執筆において半角パイプ `|` はルビ開始区切り専用であり、単体での使用は想定されません。
/// 単独のパイプが残存すると、後続のルビ表記と結合して誤動作する原因になるため検出します。
/// ※ 全角パイプ `｜` は既存ルール `novel-no-full-width-pipe` が担当するため対象外とします。
pub struct StandalonePipeRule {
    pub default_enabled: bool,
}

impl Default for StandalonePipeRule {
    fn default() -> Self {
        Self {
            default_enabled: true,
        }
    }
}

/// `chars[pipe_idx] == '|'` が有効なルビ記法（`|親文字《ルビ》`）の開始パイプかを判定し、
/// 有効な場合はルビ閉じ括弧 `》` のインデックスを返す。
///
/// `tauri-plugin-novelaid-ruby` の `strip_ruby_with_map` と同一の構文規則に従う。
fn find_valid_ruby_close(chars: &[char], pipe_idx: usize) -> Option<usize> {
    let n = chars.len();
    let mut ruby_open = None;
    let mut j = pipe_idx + 1;

    while j < n {
        let c = chars[j];
        if c == '\n' || c == '|' || c == '｜' {
            break;
        }
        if c == '《' {
            // 傍点 《《...》》 はルビではない
            if j + 1 < n && chars[j + 1] == '《' {
                break;
            }
            ruby_open = Some(j);
            break;
        }
        j += 1;
    }

    let open_idx = ruby_open?;
    // 親文字が空（例: |《ルビ》）は無効
    if open_idx <= pipe_idx + 1 {
        return None;
    }

    let mut k = open_idx + 1;
    while k < n {
        let c = chars[k];
        if c == '\n' || c == '《' {
            break;
        }
        if c == '》' {
            // ルビ本文が空（例: |親文字《》）は無効
            if k > open_idx + 1 {
                return Some(k);
            }
            return None;
        }
        k += 1;
    }

    None
}

impl CalibrationRule for StandalonePipeRule {
    fn id(&self) -> &'static str {
        "novel-no-standalone-pipe"
    }

    fn name(&self) -> &'static str {
        "単独パイプ「|」の禁止"
    }

    fn rule_type(&self) -> &'static str {
        "novel_style"
    }

    fn default_enabled(&self) -> bool {
        self.default_enabled
    }

    fn check(&self, ctx: &CalibrationContext) -> Vec<CalibrationIssue> {
        let mut issues = Vec::new();

        for (line_idx, line) in ctx.lines.iter().enumerate() {
            let line_num = (line_idx + 1) as u32;
            let chars: Vec<char> = line.chars().collect();
            let n = chars.len();
            let mut i = 0;

            while i < n {
                if chars[i] == '|' {
                    if let Some(close_idx) = find_valid_ruby_close(&chars, i) {
                        // 正常なルビ記法 |親文字《ルビ》 はスキップ
                        i = close_idx + 1;
                        continue;
                    }

                    let col = (i + 1) as u32;
                    issues.push(CalibrationIssue {
                        id: format!("{}-{}-{}", self.id(), line_num, i),
                        rule_id: self.id().to_string(),
                        rule_type: self.rule_type().to_string(),
                        message: "小説執筆ではルビ記法（|親文字《ルビ》）以外の単独のパイプ「|」は使用しません。不要なパイプの削除、または正しいルビ記法への修正を推奨します".to_string(),
                        range: CalibrationRange {
                            start_line: line_num,
                            start_column: col,
                            end_line: line_num,
                            end_column: col + 1,
                        },
                        suggestion: None,
                    });
                }
                i += 1;
            }
        }

        issues
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_standalone_pipe_rule_valid_rubies_ignored() {
        let rule = StandalonePipeRule::default();
        let lines = vec![
            "　|漢字《かんじ》は正常。",
            "　|探索者《シーカー》と|遺物《レリック》の物語。",
            "　｜全角パイプ《ぜんかく》や｜全角単独は別ルール担当なので対象外。",
        ];
        let ctx = CalibrationContext {
            text: "",
            lines: &lines,
            tokens: &[],
        };

        let issues = rule.check(&ctx);
        assert!(issues.is_empty(), "正常なルビ記法や全角パイプでは誤検知しないこと: {:?}", issues);
    }

    #[test]
    fn test_standalone_pipe_rule_detects_invalid_and_standalone_pipes() {
        let rule = StandalonePipeRule::default();
        let lines = vec![
            "　これは|テストです。",           // L1, col 5: 単独パイプ
            "|行頭パイプのみ",                // L2, col 1: 行頭単独パイプ
            "　行末パイプ|",                  // L3, col 7: 行末単独パイプ
            "　|親文字《未閉じルビ",          // L4, col 2: 未閉じ
            "　|《ルビ》と|親文字《》",       // L5, col 2 & col 8: 空親文字・空ルビ
            "　|《《傍点》》",                // L6, col 2: 傍点直前のパイプ
            "　||漢字《かんじ》",             // L7, col 2: 1つ目のパイプのみ単独、2つ目は正常
            "　|A|探索者《シーカー》の途中で|", // L8, col 2 & col 18: 先頭と末尾の単独パイプのみ検出
        ];
        let ctx = CalibrationContext {
            text: "",
            lines: &lines,
            tokens: &[],
        };

        let issues = rule.check(&ctx);
        let positions: Vec<(u32, u32)> = issues
            .iter()
            .map(|i| (i.range.start_line, i.range.start_column))
            .collect();

        assert_eq!(
            positions,
            vec![
                (1, 5),
                (2, 1),
                (3, 7),
                (4, 2),
                (5, 2),
                (5, 8),
                (6, 2),
                (7, 2),
                (8, 2),
                (8, 18),
            ]
        );
        assert!(issues.iter().all(|i| i.rule_id == "novel-no-standalone-pipe"));
        assert!(issues.iter().all(|i| i.suggestion.is_none()));
    }
}
