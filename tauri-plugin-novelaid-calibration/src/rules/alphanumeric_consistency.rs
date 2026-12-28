use std::collections::HashMap;
use crate::models::{CalibrationIssue, CalibrationRange};
use crate::rules::context::CalibrationContext;
use crate::rules::CalibrationRule;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TokenWidth {
    Full,
    Half,
    Mixed,
}

struct ExtractedToken {
    surface: String,
    normalized_key: String,
    width: TokenWidth,
    full_char_count: usize,
    half_char_count: usize,
    line_num: u32,
    start_col: u32,
    end_col: u32,
}

fn is_half_alnum(c: char) -> bool {
    c.is_ascii_alphanumeric()
}

fn is_full_alnum(c: char) -> bool {
    matches!(c, '０'..='９' | 'Ａ'..='Ｚ' | 'ａ'..='ｚ')
}

fn is_alnum(c: char) -> bool {
    is_half_alnum(c) || is_full_alnum(c)
}

fn is_hyphen(c: char) -> bool {
    c == '-' || c == '－' || c == ':' || c == '：'
}

fn to_half_char(c: char) -> char {
    match c {
        '０'..='９' | 'Ａ'..='Ｚ' | 'ａ'..='ｚ' | '－' | '：' => {
            char::from_u32((c as u32) - 0xFEE0).unwrap_or(c)
        }
        _ => c,
    }
}

fn to_full_char(c: char) -> char {
    match c {
        '0'..='9' | 'A'..='Z' | 'a'..='z' | '-' | ':' => {
            char::from_u32((c as u32) + 0xFEE0).unwrap_or(c)
        }
        _ => c,
    }
}

fn to_half_str(s: &str) -> String {
    s.chars().map(to_half_char).collect()
}

fn to_full_str(s: &str) -> String {
    s.chars().map(to_full_char).collect()
}

/// エピソード内の英数字・ハイフン列の全角／半角表記ゆれおよび1語内混在を検出するルール
///
/// 小説や媒体によって全角派・半角派が異なるため、エピソード内で一貫している場合は指摘しません。
/// 1トークン内での全半混在（例: `２-O`）や、同一エピソード内で全角・半角が併存している場合
/// （例: `２－Ｏ` と `2-O`）のみ `consistency` として指摘します。
pub struct AlphanumericConsistencyRule {
    pub default_enabled: bool,
}

impl Default for AlphanumericConsistencyRule {
    fn default() -> Self {
        Self {
            default_enabled: true,
        }
    }
}

impl CalibrationRule for AlphanumericConsistencyRule {
    fn id(&self) -> &'static str {
        "novel-alphanumeric-width-consistency"
    }

    fn name(&self) -> &'static str {
        "英数字・記号の全角半角ゆれ"
    }

    fn rule_type(&self) -> &'static str {
        "consistency"
    }

    fn default_enabled(&self) -> bool {
        self.default_enabled
    }

    fn check(&self, ctx: &CalibrationContext) -> Vec<CalibrationIssue> {
        let mut tokens: Vec<ExtractedToken> = Vec::new();

        for (line_idx, line) in ctx.lines.iter().enumerate() {
            let line_num = (line_idx + 1) as u32;
            let chars: Vec<char> = line.chars().collect();
            let len = chars.len();

            // 《...》 内のルビ・傍点は除外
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
                if in_ruby[i] || !is_alnum(chars[i]) {
                    i += 1;
                    continue;
                }

                let start = i;
                let mut end = i + 1;
                while end < len && !in_ruby[end] {
                    if is_alnum(chars[end]) {
                        end += 1;
                    } else if is_hyphen(chars[end])
                        && end + 1 < len
                        && !in_ruby[end + 1]
                        && is_alnum(chars[end + 1])
                    {
                        end += 2;
                    } else {
                        break;
                    }
                }

                let surface: String = chars[start..end].iter().collect();
                let mut full_chars = 0usize;
                let mut half_chars = 0usize;
                for &c in &chars[start..end] {
                    if is_full_alnum(c) || c == '－' || c == '：' {
                        full_chars += 1;
                    } else if is_half_alnum(c) || c == '-' || c == ':' {
                        half_chars += 1;
                    }
                }

                let width = if full_chars > 0 && half_chars > 0 {
                    TokenWidth::Mixed
                } else if full_chars > 0 {
                    TokenWidth::Full
                } else {
                    TokenWidth::Half
                };

                tokens.push(ExtractedToken {
                    normalized_key: to_half_str(&surface),
                    surface,
                    width,
                    full_char_count: full_chars,
                    half_char_count: half_chars,
                    line_num,
                    start_col: (start + 1) as u32,
                    end_col: (end + 1) as u32,
                });

                i = end;
            }
        }

        // 正規化キーごとに全角・半角の出現回数を集計
        let mut counts: HashMap<String, (usize, usize)> = HashMap::new();
        for t in &tokens {
            let entry = counts.entry(t.normalized_key.clone()).or_insert((0, 0));
            match t.width {
                TokenWidth::Full => entry.0 += 1,
                TokenWidth::Half => entry.1 += 1,
                TokenWidth::Mixed => {}
            }
        }

        let mut issues = Vec::new();
        for t in &tokens {
            let (full_cnt, half_cnt) = counts.get(&t.normalized_key).copied().unwrap_or((0, 0));

            match t.width {
                TokenWidth::Mixed => {
                    // 1語内の全半混在は常に指摘
                    let prefer_full = if full_cnt != half_cnt {
                        full_cnt > half_cnt
                    } else {
                        t.full_char_count >= t.half_char_count
                    };
                    let suggestion = if prefer_full {
                        to_full_str(&t.surface)
                    } else {
                        to_half_str(&t.surface)
                    };
                    issues.push(CalibrationIssue {
                        id: format!("alnum-mixed-{}-{}", t.line_num, t.start_col),
                        rule_id: self.id().to_string(),
                        rule_type: self.rule_type().to_string(),
                        message: format!(
                            "「{}」に全角と半角が混在しています。表記を統一してください",
                            t.surface
                        ),
                        range: CalibrationRange {
                            start_line: t.line_num,
                            start_column: t.start_col,
                            end_line: t.line_num,
                            end_column: t.end_col,
                        },
                        suggestion: Some(suggestion),
                    });
                }
                TokenWidth::Half if full_cnt > 0 => {
                    // 同一エピソード内に全角表記も存在する
                    if full_cnt >= half_cnt {
                        let suggestion = to_full_str(&t.surface);
                        let msg = if full_cnt > half_cnt {
                            format!(
                                "エピソード内で全角「{}」（{}件）と半角「{}」（{}件）が混在しています",
                                suggestion, full_cnt, t.surface, half_cnt
                            )
                        } else {
                            format!(
                                "エピソード内で全角「{}」と半角「{}」が同数（各{}件）混在しています",
                                suggestion, t.surface, half_cnt
                            )
                        };
                        issues.push(CalibrationIssue {
                            id: format!("alnum-consistency-{}-{}", t.line_num, t.start_col),
                            rule_id: self.id().to_string(),
                            rule_type: self.rule_type().to_string(),
                            message: msg,
                            range: CalibrationRange {
                                start_line: t.line_num,
                                start_column: t.start_col,
                                end_line: t.line_num,
                                end_column: t.end_col,
                            },
                            suggestion: Some(suggestion),
                        });
                    }
                }
                TokenWidth::Full if half_cnt > 0 => {
                    // 同一エピソード内に半角表記も存在する
                    if half_cnt >= full_cnt {
                        let suggestion = to_half_str(&t.surface);
                        let msg = if half_cnt > full_cnt {
                            format!(
                                "エピソード内で半角「{}」（{}件）と全角「{}」（{}件）が混在しています",
                                suggestion, half_cnt, t.surface, full_cnt
                            )
                        } else {
                            format!(
                                "エピソード内で全角「{}」と半角「{}」が同数（各{}件）混在しています",
                                t.surface, suggestion, full_cnt
                            )
                        };
                        issues.push(CalibrationIssue {
                            id: format!("alnum-consistency-{}-{}", t.line_num, t.start_col),
                            rule_id: self.id().to_string(),
                            rule_type: self.rule_type().to_string(),
                            message: msg,
                            range: CalibrationRange {
                                start_line: t.line_num,
                                start_column: t.start_col,
                                end_line: t.line_num,
                                end_column: t.end_col,
                            },
                            suggestion: Some(suggestion),
                        });
                    }
                }
                _ => {}
            }
        }

        issues
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_consistent_full_width_no_issue() {
        let rule = AlphanumericConsistencyRule::default();
        let lines = vec!["　２－Ｏクラスへ行く。", "　２－Ｏクラスは騒がしい。"];
        let ctx = CalibrationContext {
            text: "　２－Ｏクラスへ行く。\n　２－Ｏクラスは騒がしい。",
            lines: &lines,
            tokens: &[],
        };
        assert_eq!(rule.check(&ctx).len(), 0);
    }

    #[test]
    fn test_consistent_half_width_no_issue() {
        let rule = AlphanumericConsistencyRule::default();
        let lines = vec!["　2-Oクラスへ行く。", "　2-Oクラスは騒がしい。"];
        let ctx = CalibrationContext {
            text: "　2-Oクラスへ行く。\n　2-Oクラスは騒がしい。",
            lines: &lines,
            tokens: &[],
        };
        assert_eq!(rule.check(&ctx).len(), 0);
    }

    #[test]
    fn test_inconsistent_majority_full_flags_half() {
        let rule = AlphanumericConsistencyRule::default();
        let lines = vec![
            "　２－Ｏクラスへ行く。",
            "　２－Ｏクラスは騒がしい。",
            "　2-Oクラスの教室。",
        ];
        let ctx = CalibrationContext {
            text: "　２－Ｏクラスへ行く。\n　２－Ｏクラスは騒がしい。\n　2-Oクラスの教室。",
            lines: &lines,
            tokens: &[],
        };
        let issues = rule.check(&ctx);
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].rule_type, "consistency");
        assert_eq!(issues[0].range.start_line, 3);
        assert_eq!(issues[0].suggestion, Some("２－Ｏ".into()));
    }

    #[test]
    fn test_mixed_within_single_token_and_ignore_ruby() {
        let rule = AlphanumericConsistencyRule::default();
        let lines = vec!["　２－Oクラスと２-Oクラスと|魔力《MP100》のMP100。"];
        let ctx = CalibrationContext {
            text: "　２－Oクラスと２-Oクラスと|魔力《MP100》のMP100。",
            lines: &lines,
            tokens: &[],
        };
        let issues = rule.check(&ctx);
        assert_eq!(issues.len(), 2);
        // ２－O（全角2・半角1）-> 全角統一案
        assert_eq!(issues[0].suggestion, Some("２－Ｏ".into()));
        // ２-O（全角1・半角2）-> 半角統一案
        assert_eq!(issues[1].suggestion, Some("2-O".into()));
    }
}
