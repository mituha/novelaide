/// 校正ルール共通の「文の区切り」判定ユーティリティ
///
/// 小説組版規則に基づき、句点「。」に加えて感嘆符・疑問符（`！`・`？`・`!`・`?`）も
/// 文末区切りとして一貫して扱う。

/// 文末の終止記号（句点・感嘆符・疑問符）かどうか
pub fn is_sentence_end_punct(c: char) -> bool {
    matches!(c, '。' | '！' | '？' | '!' | '?')
}

/// 会話・引用括弧による文境界文字かどうか
pub fn is_dialogue_boundary_char(c: char) -> bool {
    matches!(c, '「' | '」' | '『' | '』')
}

/// 形態素解析トークンが文の区切り（デリミタ）を含むかを判定する
///
/// Lindera (IPADIC) では「？　」「！？　」「？？？」「！！」のように
/// 終止記号と後続の全角空白・連続記号が1トークンに結合される場合があるため、
/// 完全一致ではなく文字含有ベースで判定する。
pub fn is_sentence_delimiter_token(surface: &str, pos_sub1: &str) -> bool {
    if pos_sub1 == "句点" {
        return true;
    }
    surface
        .chars()
        .any(|c| is_sentence_end_punct(c) || is_dialogue_boundary_char(c))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sentence_delimiter_token_handles_combined_symbols_and_spaces() {
        assert!(is_sentence_delimiter_token("。", "句点"));
        assert!(is_sentence_delimiter_token("？", "一般"));
        assert!(is_sentence_delimiter_token("？　", "一般"));
        assert!(is_sentence_delimiter_token("！　", "一般"));
        assert!(is_sentence_delimiter_token("！？　", "一般"));
        assert!(is_sentence_delimiter_token("？？？", "一般"));
        assert!(is_sentence_delimiter_token("「", "括弧開"));
        assert!(!is_sentence_delimiter_token("の", "連体化"));
        assert!(!is_sentence_delimiter_token("　", "空白"));
    }
}
