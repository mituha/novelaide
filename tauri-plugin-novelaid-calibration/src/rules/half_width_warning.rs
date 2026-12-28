use crate::models::{CalibrationIssue, CalibrationRange};
use crate::rules::context::CalibrationContext;
use crate::rules::CalibrationRule;

/// 半角警告ルールで対象とする半角英数字・記号（0x21..=0x7E）
/// ただし以下は既存ルール・小説運用と重複するため除外する：
/// - `|` : ルビ開始記号（半角運用）
/// - `!`, `?` : `novel-exclamation-normalization` が担当
fn is_target_half_char(c: char) -> bool {
    let code = c as u32;
    (0x21..=0x7E).contains(&code) && c != '|' && c != '!' && c != '?'
}

/// 隣接する全角英数字・記号（混在トークンを1塊として扱うため）
fn is_target_full_char(c: char) -> bool {
    let code = c as u32;
    (0xFF01..=0xFF5E).contains(&code) && c != '｜' && c != '！' && c != '？'
}

fn is_alnum(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '０'..='９' | 'Ａ'..='Ｚ' | 'ａ'..='ｚ')
}

fn is_target_token_char(c: char) -> bool {
    is_target_half_char(c) || is_target_full_char(c)
}

/// 記号のみで構成され、かつ同一記号が2文字以上連続する装飾・区切り塊か判定
/// 例: `:--------------:`, `---`, `===`, `***`, `:::`, `－－－`
fn is_decorative_symbol_run(chars: &[char]) -> bool {
    if chars.len() < 2 {
        return false;
    }
    let mut has_repeated = false;
    for i in 0..chars.len() {
        if is_alnum(chars[i]) {
            return false;
        }
        if i > 0 && chars[i] == chars[i - 1] {
            has_repeated = true;
        }
    }
    has_repeated
}

fn to_full_width_str(chars: &[char]) -> String {
    chars
        .iter()
        .map(|&c| {
            let code = c as u32;
            if (0x21..=0x7E).contains(&code) && c != '|' {
                char::from_u32(code + 0xFEE0).unwrap_or(c)
            } else {
                c
            }
        })
        .collect()
}

/// 半角英数字・記号（`:`, `-`, `@` 等）の使用に対して波線ワーニングを出すルール
///
/// - 校正パネルから ON/OFF 切替可能（デフォルト ON）
/// - ルビ内（`《...》`）および連続装飾記号（`:--------------:`, `---` 等）は除外
/// - `|`（ルビパイプ）・`' '`（半角空白）・`!` / `?`（感嘆符正規化）は既存ルールに委譲し重複防止
pub struct HalfWidthWarningRule {
    pub default_enabled: bool,
}

impl Default for HalfWidthWarningRule {
    fn default() -> Self {
        Self {
            default_enabled: true,
        }
    }
}

impl CalibrationRule for HalfWidthWarningRule {
    fn id(&self) -> &'static str {
        "novel-half-width-warning"
    }

    fn name(&self) -> &'static str {
        "半角英数字・記号の警告"
    }

    fn rule_type(&self) -> &'static str {
        "half_width"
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

            // 《...》 内（ルビ・傍点）を除外
            let mut in_ruby = vec![false; len];
            let mut depth = 0usize;
            for i in 0..len {
                if chars[i] == '《' {
                    depth += 1;
                    in_ruby[i] = true;
                } else if chars[i] == '》' {
                    in_ruby[i] = true;
                    depth = depth.saturating_sub(1);
                } else if depth > 0 {
                    in_ruby[i] = true;
                }
            }

            let mut i = 0;
            while i < len {
                if in_ruby[i] || !is_target_token_char(chars[i]) {
                    i += 1;
                    continue;
                }

                let start = i;
                while i < len && !in_ruby[i] && is_target_token_char(chars[i]) {
                    i += 1;
                }

                let slice = &chars[start..i];

                // 装飾・区切り記号塊（:--------------: や --- 等）は除外
                if is_decorative_symbol_run(slice) {
                    continue;
                }

                // 半角文字を1文字以上含む場合のみワーニング指摘
                if slice.iter().any(|&c| is_target_half_char(c)) {
                    let surface: String = slice.iter().collect();
                    let suggestion = to_full_width_str(slice);
                    let start_col = (start + 1) as u32;
                    let end_col = (i + 1) as u32;

                    issues.push(CalibrationIssue {
                        id: format!("half-width-{}-{}", line_num, start_col),
                        rule_id: self.id().to_string(),
                        rule_type: self.rule_type().to_string(),
                        message: format!(
                            "半角文字「{}」が使用されています。全角表記「{}」への統一を検討してください",
                            surface, suggestion
                        ),
                        range: CalibrationRange {
                            start_line: line_num,
                            start_column: start_col,
                            end_line: line_num,
                            end_column: end_col,
                        },
                        suggestion: Some(suggestion),
                    });
                }
            }
        }

        issues
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_half_width_warning_detects_alnum_and_symbols_excludes_dividers() {
        let rule = HalfWidthWarningRule::default();
        let lines = vec![
            ":--------------:",
            "---",
            "　２－Ｏクラスは正常。|魔力《MP100》も除外。本当!?も別ルール担当。",
            "　2-Oクラス、時刻12:30、名前: 太郎、連絡@テスト。",
        ];
        let ctx = CalibrationContext {
            text: "",
            lines: &lines,
            tokens: &[],
        };

        let issues = rule.check(&ctx);
        assert_eq!(issues.len(), 4);
        assert_eq!(issues[0].rule_type, "half_width");
        assert_eq!(issues[0].suggestion, Some("２－Ｏ".into()));
        assert_eq!(issues[1].suggestion, Some("１２：３０".into()));
        assert_eq!(issues[2].suggestion, Some("：".into()));
        assert_eq!(issues[3].suggestion, Some("＠".into()));
    }
}
