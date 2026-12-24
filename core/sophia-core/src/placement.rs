//! Time words in the wrong place, and Harper's false alarm about them.
//!
//! Same rule as `confusions.rs`: a rule that cannot fire on correct prose beats a rule that
//! catches more.

use harper_core::linting::{Lint, LintKind, Linter, Suggestion};
use harper_core::{Document, Span};

/// `tomorrow` wedged between a subject and its verb: `I will tomorrow go to the store`,
/// `we tomorrow will call`. Suggests moving it to the end of the clause.
///
/// Only a subject pronoun that cannot also be an object starts a match. `you` and `it` are out
/// because `I promise you tomorrow will be better` is correct, and so is every sentence where
/// `tomorrow` is the subject (`What will tomorrow bring?`).
pub struct MisplacedTomorrow;

const SUBJECTS: &[&str] = &["i", "we", "they", "he", "she"];
const WILL: &[&str] = &["will", "shall", "won't"];
const SUBJECT_WILL: &[&str] = &["i'll", "we'll", "they'll", "he'll", "she'll"];
const BE: &[&str] = &["am", "is", "are"];
const SUBJECT_BE: &[&str] = &["i'm", "we're", "they're", "he's", "she's"];

/// Verbs that cannot be read as anything else after `will tomorrow`. `I will tomorrow if I can`
/// and `I will tomorrow night` stay silent because `if` and `night` are not here.
const VERBS: &[&str] = &[
    "be", "go", "come", "call", "send", "finish", "leave", "meet", "see", "have", "do", "make",
    "take", "get", "give", "visit", "write", "tell", "bring", "buy",
];
const ING_VERBS: &[&str] = &[
    "going", "coming", "calling", "sending", "finishing", "leaving", "seeing", "taking",
    "getting", "giving", "visiting", "writing", "bringing", "buying", "flying", "starting",
];

/// A second clause after one of these makes "the end" ambiguous, so no fix is offered.
const JOINERS: &[&str] = &[
    "and", "but", "or", "so", "because", "if", "when", "while", "before", "after", "until",
    "unless", "that", "who", "which", "what", "where", "how", "why", "since", "although",
    "though", "then", "as", "than", "to",
];
/// `to` joins clauses only before a verb; `go to the store` is safe to read past.
const AFTER_PLAIN_TO: &[&str] = &[
    "the", "a", "an", "my", "our", "your", "his", "her", "their", "this", "that", "me", "us",
    "you", "him", "them", "it", "work", "school", "church", "class", "town",
];
const ABBREVIATIONS: &[&str] = &[
    "mr", "mrs", "ms", "dr", "prof", "st", "sr", "jr", "rev", "fr", "vs", "no", "inc", "co",
];
const MAX_CLAUSE_WORDS: usize = 12;

fn words(document: &Document) -> Vec<(String, Span<char>)> {
    document
        .tokens()
        .filter(|t| t.kind.is_word())
        .map(|t| {
            let text = document.get_span_content_str(&t.span);
            (text.to_lowercase().replace('\u{2019}', "'"), t.span)
        })
        .collect()
}

/// The rest of the clause after `tomorrow`, when moving `tomorrow` behind it is surely right.
fn movable_rest(source: &[char], from: usize) -> Option<Span<char>> {
    let mut end = from;
    while let Some(&c) = source.get(end) {
        let next_is_gap = source.get(end + 1).is_none_or(|n| n.is_whitespace());
        match c {
            '\n' => break,
            '.' | '!' | '?' | ',' | ';' if next_is_gap => break,
            ' ' | '\'' | '\u{2019}' | '-' => {}
            c if c.is_alphanumeric() => {}
            // Quotes, brackets, times and prices: moving a word past them is a guess.
            _ => return None,
        }
        end += 1;
    }
    let text: String = source[from..end].iter().collect();
    let lower = text.to_lowercase();
    let list: Vec<&str> = lower.split_whitespace().collect();
    let last = *list.last()?;
    if list.len() > MAX_CLAUSE_WORDS || text.ends_with(' ') || ABBREVIATIONS.contains(&last) {
        return None;
    }
    // `at 5 p.m.` ends on a lone letter; so does an initial.
    if source.get(end) == Some(&'.') && last.chars().count() < 2 {
        return None;
    }
    for (i, word) in list.iter().enumerate() {
        let plain_to = *word == "to" && list.get(i + 1).is_some_and(|w| AFTER_PLAIN_TO.contains(w));
        if (JOINERS.contains(word) && !plain_to) || *word == "tomorrow" {
            return None;
        }
    }
    Some(Span::new(from, end))
}

impl Linter for MisplacedTomorrow {
    fn lint(&mut self, document: &Document) -> Vec<Lint> {
        let source = document.get_source();
        let words = words(document);
        let mut lints = Vec::new();
        for (i, (word, span)) in words.iter().enumerate() {
            if word != "tomorrow" {
                continue;
            }
            // Words only count as neighbours when nothing but spaces sits between them:
            // `I will, tomorrow, go` is punctuated on purpose.
            let joined = |a: usize, b: usize| {
                source[words[a].1.end..words[b].1.start].iter().all(|c| *c == ' ')
            };
            let back = |k: usize| {
                (i >= k && (i - k..i).all(|j| joined(j, j + 1))).then(|| words[i - k].0.as_str())
            };
            let is = |word: Option<&str>, list: &[&str]| word.is_some_and(|w| list.contains(&w));
            let next = (i + 1 < words.len() && joined(i, i + 1)).then(|| words[i + 1].0.as_str());

            let subject_then = |list: &[&str]| is(back(1), list) && is(back(2), SUBJECTS);
            let after_will = subject_then(WILL) || is(back(1), SUBJECT_WILL);
            let after_be = subject_then(BE) || is(back(1), SUBJECT_BE);
            let fires = (after_will && is(next, VERBS))
                || (after_be && is(next, ING_VERBS))
                || (is(back(1), SUBJECTS) && is(next, WILL));
            if !fires {
                continue;
            }
            let rest = movable_rest(source, words[i + 1].1.start);
            let (span, suggestions) = match rest {
                Some(rest) => {
                    let mut moved = source[rest.start..rest.end].to_vec();
                    moved.extend(" tomorrow".chars());
                    (Span::new(span.start, rest.end), vec![Suggestion::ReplaceWith(moved)])
                }
                None => (*span, vec![]),
            };
            lints.push(Lint {
                span,
                lint_kind: LintKind::WordOrder,
                suggestions,
                message: "`tomorrow` reads better at the end, after the verb.".to_string(),
                priority: 60,
            });
        }
        lints
    }

    fn description(&self) -> &str {
        "Flags `tomorrow` placed between a subject and its verb."
    }
}

/// A move covers the rest of the clause. If another issue sits inside it (a typo, say), shrink
/// the flag to the word itself so neither one hides the other.
pub fn shrink_where_crowded(moves: &mut [Lint], others: &[Lint]) {
    for lint in moves {
        let crowded = others
            .iter()
            .any(|o| o.span.start < lint.span.end && lint.span.start < o.span.end);
        if crowded {
            lint.span = Span::new(lint.span.start, lint.span.start + "tomorrow".len());
            lint.suggestions.clear();
        }
    }
}

const MISSING_PREPOSITION: &str = "You may be missing a preposition here.";
const TIME_WORDS: &[&str] = &[
    "today", "tonight", "tomorrow", "yesterday", "now", "monday", "tuesday", "wednesday",
    "thursday", "friday", "saturday", "sunday",
];
const AUXILIARIES: &[&str] = &[
    "is", "are", "was", "were", "am", "be", "been", "being", "has", "have", "had", "will",
    "would", "can", "could", "may", "might", "must", "shall", "should", "do", "does", "did",
];

/// Harper reads `The weather is lovely today` as adjective + noun with a preposition missing
/// between them. A time word needs none. Every other use of that rule is kept
/// (`The city is famous its beaches`).
pub fn is_time_word_false_alarm(lint: &Lint, source: &[char]) -> bool {
    if lint.message != MISSING_PREPOSITION {
        return false;
    }
    let after: String = source[lint.span.start..].iter().take(120).collect();
    let after: Vec<String> = after
        .split(|c: char| !(c.is_alphanumeric() || c == '\'' || c == '\u{2019}'))
        .filter(|w| !w.is_empty())
        .take(4)
        .map(str::to_lowercase)
        .collect();
    // Harper's span starts at the verb, or at the noun before it when a determiner opens the
    // match. The word it tripped on comes right after the adjective in both cases.
    let verb = after.iter().take(2).position(|w| AUXILIARIES.contains(&w.as_str()));
    verb.and_then(|v| after.get(v + 2))
        .is_some_and(|w| TIME_WORDS.contains(&w.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fix(text: &str) -> Option<String> {
        let doc = Document::new_plain_english_curated(text);
        let lints = MisplacedTomorrow.lint(&doc);
        assert_eq!(lints.len(), 1, "expected one flag: {text}");
        lints[0].suggestions.first().map(|s| match s {
            Suggestion::ReplaceWith(chars) => {
                let source: Vec<char> = text.chars().collect();
                let mut out: String = source[..lints[0].span.start].iter().collect();
                out.extend(chars.iter());
                out.extend(source[lints[0].span.end..].iter());
                out
            }
            _ => panic!("expected a replacement"),
        })
    }

    #[test]
    fn moves_a_misplaced_tomorrow_to_the_end() {
        for (wrong, right) in [
            ("I will tomorrow go to the store.", "I will go to the store tomorrow."),
            ("I'll tomorrow call you.", "I'll call you tomorrow."),
            ("We tomorrow will meet them", "We will meet them tomorrow"),
            ("She is tomorrow leaving for Rome.", "She is leaving for Rome tomorrow."),
            ("They will tomorrow be ready, I think.", "They will be ready tomorrow, I think."),
        ] {
            assert_eq!(fix(wrong).as_deref(), Some(right));
        }
    }

    #[test]
    fn flags_without_a_fix_when_the_end_is_unclear() {
        for text in [
            "I will tomorrow go to the store and buy milk.",
            "I will tomorrow meet Dr. Smith.",
            "I will tomorrow call you at 5 p.m.",
            "I will tomorrow meet you at 5:30.",
            "I will tomorrow go to see her.",
        ] {
            assert_eq!(fix(text), None, "{text}");
        }
    }

    #[test]
    fn stays_silent_on_correct_tomorrows() {
        for clean in [
            "I will go to the store tomorrow.",
            "Tomorrow I will go to the store.",
            "What will tomorrow bring?",
            "Will tomorrow be better?",
            "I promise you tomorrow will be better.",
            "He told me tomorrow will be fine.",
            "I can't go today, but I will tomorrow if I can.",
            "I will tomorrow night.",
            "We are going tomorrow to the store.",
            "I will, tomorrow, go to the store.",
            "She is here today and he is tomorrow.",
            "The meeting is tomorrow.",
            "Not today, but we will tomorrow. Call me.",
        ] {
            let doc = Document::new_plain_english_curated(clean);
            assert!(MisplacedTomorrow.lint(&doc).is_empty(), "false positive on: {clean}");
        }
    }
}
