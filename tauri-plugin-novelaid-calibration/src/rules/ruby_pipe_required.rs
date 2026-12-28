use crate::models::{CalibrationIssue, CalibrationRange};
use crate::rules::context::CalibrationContext;
use crate::rules::CalibrationRule;

fn is_ruby_base_char(c: char) -> bool {
    matches!(
        c,
        '\u{4E00}'..='\u{9FFF}'
            | '\u{3400}'..='\u{4DBF}'
            | '々'
            | '〇'
            | 'ヶ'
            | 'ヵ'
            | '0'..='9'
            | 'A'..='Z'
            | 'a'..='z'
            | '０'..='９'
            | 'Ａ'..='Ｚ'
            | 'ａ'..='ｚ'
    )
}

fn is_pipe_scan_boundary(c: char) -> bool {
    matches!(
        c,
        '》' | '《' | '「' | '」' | '『' | '』' | '（' | '）' | '。' | '、' | '！' | '？' | '　' | ' '
    )
}

/// ルビ開始パイプ「|」の省略を検出するルール
///
/// 実際の表示や変換ではパイプなし表記（例: `漢字《かんじ》`）も許容されますが、
/// 意図しない範囲にルビが振られる事故を防ぐため、開始パイプ `|` の明示を推奨します。
/// ※ 傍点（`《《...》》`）および全角パイプ付き（`｜...《...》`：別ルール担当）は除外します。
pub struct RubyPipeRequiredRule {
    pub default_enabled: bool,
}

impl Default for RubyPipeRequiredRule {
    fn default() -> Self {
        Self {
            default_enabled: true,
        }
    }
}

impl CalibrationRule for RubyPipeRequiredRule {
    fn id(&self) -> &'static str {
        "novel-ruby-require-pipe"
    }

    fn name(&self) -> &'static str {
        "ルビ開始パイプ「|」の省略"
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
            let len = chars.len();
            let mut i = 0;

            while i < len {
                if chars[i] != '《' {
                    i += 1;
                    continue;
                }

                // 傍点 《《...》》 は除外
                if (i + 1 < len && chars[i + 1] == '《') || (i > 0 && chars[i - 1] == '《') {
                    i += 1;
                    continue;
                }

                // 対応する閉じ括弧 》 を検索
                let mut close_idx = None;
                let mut j = i + 1;
                while j < len {
                    if chars[j] == '》' {
                        close_idx = Some(j);
                        break;
                    }
                    if chars[j] == '《' {
                        break;
                    }
                    j += 1;
                }

                let Some(end_idx) = close_idx else {
                    i += 1;
                    continue;
                };

                // 空の 《》 は除外
                if end_idx == i + 1 {
                    i = end_idx + 1;
                    continue;
                }

                // 直前に親文字がない（行頭など）場合は除外
                if i == 0 || !is_ruby_base_char(chars[i - 1]) {
                    i = end_idx + 1;
                    continue;
                }

                // 後方スキャンして既にパイプ（| または ｜）が付いているか確認
                let mut has_pipe = false;
                let mut k = i;
                while k > 0 {
                    k -= 1;
                    if chars[k] == '|' || chars[k] == '｜' {
                        has_pipe = true;
                        break;
                    }
                    if is_pipe_scan_boundary(chars[k]) {
                        break;
                    }
                }

                if !has_pipe {
                    // 連続する親文字（漢字・英数字）の開始位置を特定
                    let mut base_start = i - 1;
                    while base_start > 0 && is_ruby_base_char(chars[base_start - 1]) {
                        base_start -= 1;
                    }

                    let matched: String = chars[base_start..=end_idx].iter().collect();
                    let start_col = (base_start + 1) as u32;
                    let end_col = (end_idx + 2) as u32;

                    issues.push(CalibrationIssue {
                        id: format!("ruby-pipe-required-{}-{}", line_num, start_col),
                        rule_id: self.id().to_string(),
                        rule_type: self.rule_type().to_string(),
                        message: format!(
                            "ルビ記法「{}」に開始パイプ「|」がありません。意図しない範囲指定を防ぐため「|{}」を推奨します",
                            matched, matched
                        ),
                        range: CalibrationRange {
                            start_line: line_num,
                            start_column: start_col,
                            end_line: line_num,
                            end_column: end_col,
                        },
                        suggestion: Some(format!("|{}", matched)),
                    });
                }

                i = end_idx + 1;
            }
        }

        issues
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ruby_pipe_required_rule() {
        let rule = RubyPipeRequiredRule::default();
        let lines = vec![
            "　|漢字《かんじ》は正常。",
            "　｜全角パイプ《ぜんかく》は別ルール担当なのでスキップ。",
            "　《《傍点》》もスキップ。",
            "　これは漢字《かんじ》のテスト。",
            "　|青い空《ブルースカイ》と魔力《マナ》が光る。",
        ];
        let ctx = CalibrationContext {
            text: "",
            lines: &lines,
            tokens: &[],
        };

        let issues = rule.check(&ctx);
        assert_eq!(issues.len(), 2);
        assert_eq!(issues[0].range.start_line, 4);
        assert_eq!(issues[0].suggestion, Some("|漢字《かんじ》".into()));
        assert_eq!(issues[1].range.start_line, 5);
        assert_eq!(issues[1].suggestion, Some("|魔力《マナ》".into()));
    }
}
