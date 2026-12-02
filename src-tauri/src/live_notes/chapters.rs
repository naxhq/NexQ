//! Chapters: the Topic blocks of the live notes, as the sections the overlay
//! shows and the meeting saves. No model call of their own: they follow the
//! notes document, so notes off means no chapters.

use super::doc::{strip_tags, BlockKind, NoteDoc};
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub struct Chapter {
    /// Unique across meetings (the table's key) and stable for the block, so a rename updates the section.
    pub id: String,
    pub title: String,
    pub start_ms: u64,
    pub end_ms: Option<u64>,
}

pub fn chapter_id(meeting_id: &str, block_id: &str) -> String {
    format!("topic-{meeting_id}-{block_id}")
}

/// The chapters of a document in time order. Each ends where the next begins; the last one stays
/// open (`end_ms` None) while the meeting runs and ends with its last note once `closed`.
pub fn chapters_of(doc: &NoteDoc, meeting_id: &str, closed: bool) -> Vec<Chapter> {
    let mut topics: Vec<_> = doc
        .blocks
        .iter()
        .filter(|b| b.kind == BlockKind::Topic)
        .filter_map(|b| {
            let title = strip_tags(&b.text).trim().to_string();
            (!title.is_empty()).then_some((b, title))
        })
        .collect();
    topics.sort_by_key(|(b, _)| (b.start_ms, b.order));
    let mut out: Vec<Chapter> = topics
        .iter()
        .map(|(b, title)| Chapter { id: chapter_id(meeting_id, &b.id), title: title.clone(), start_ms: b.start_ms, end_ms: None })
        .collect();
    for i in 0..out.len() {
        if let Some(next) = out.get(i + 1).map(|n| n.start_ms) {
            out[i].end_ms = Some(next.max(out[i].start_ms));
        } else if closed {
            let (b, _) = topics[i];
            let last = doc.blocks.iter().filter(|c| c.parent.as_deref() == Some(b.id.as_str())).map(|c| c.end_ms).max().unwrap_or(0);
            out[i].end_ms = Some(b.end_ms.max(last).max(b.start_ms));
        }
    }
    out
}

#[derive(Debug, Default, PartialEq)]
pub struct ChapterDiff {
    /// Chapters that are new or whose title or start changed.
    pub upserts: Vec<Chapter>,
    pub removed: Vec<String>,
}

/// Remembers what was told to the overlay, so only changes are emitted.
#[derive(Default)]
pub struct ChapterTracker {
    sent: HashMap<String, (String, u64)>,
}

impl ChapterTracker {
    pub fn diff(&mut self, doc: &NoteDoc, meeting_id: &str) -> ChapterDiff {
        let now = chapters_of(doc, meeting_id, false);
        let mut diff = ChapterDiff::default();
        for c in &now {
            let key = (c.title.clone(), c.start_ms);
            if self.sent.get(&c.id) != Some(&key) {
                self.sent.insert(c.id.clone(), key);
                // the live event leaves the end open: the overlay closes a chapter when the next begins
                diff.upserts.push(Chapter { end_ms: None, ..c.clone() });
            }
        }
        let alive: std::collections::HashSet<&str> = now.iter().map(|c| c.id.as_str()).collect();
        let gone: Vec<String> = self.sent.keys().filter(|k| !alive.contains(k.as_str())).cloned().collect();
        for id in gone {
            self.sent.remove(&id);
            diff.removed.push(id);
        }
        diff.removed.sort();
        diff
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live_notes::doc::Block;

    fn blk(id: &str, kind: BlockKind, parent: Option<&str>, text: &str, start: u64, end: u64, order: u32) -> Block {
        Block { id: id.into(), kind, parent: parent.map(Into::into), text: text.into(), start_ms: start, end_ms: end, edited: false, pinned: false, order }
    }

    fn doc(blocks: Vec<Block>) -> NoteDoc {
        NoteDoc { blocks, ..NoteDoc::default() }
    }

    #[test]
    fn a_new_topic_is_emitted_once() {
        let mut t = ChapterTracker::default();
        let d = doc(vec![blk("b1", BlockKind::Topic, None, "Pricing", 1000, 5000, 0)]);
        let first = t.diff(&d, "m1");
        assert_eq!(first.upserts.len(), 1);
        assert_eq!(first.upserts[0].id, "topic-m1-b1");
        assert_eq!(first.upserts[0].title, "Pricing");
        assert_eq!(first.upserts[0].end_ms, None);
        assert_eq!(t.diff(&d, "m1"), ChapterDiff::default());
    }

    #[test]
    fn a_rename_updates_the_same_section() {
        let mut t = ChapterTracker::default();
        let mut d = doc(vec![blk("b1", BlockKind::Topic, None, "Pricing", 1000, 5000, 0)]);
        t.diff(&d, "m1");
        d.blocks[0].text = "Pricing and discounts".into();
        let diff = t.diff(&d, "m1");
        assert_eq!(diff.upserts.len(), 1);
        assert_eq!(diff.upserts[0].id, "topic-m1-b1");
        assert_eq!(diff.upserts[0].title, "Pricing and discounts");
        assert!(diff.removed.is_empty());
    }

    #[test]
    fn bullets_and_tags_do_not_make_chapters() {
        let mut t = ChapterTracker::default();
        let d = doc(vec![
            blk("b1", BlockKind::Topic, None, "Plan with {{p:Ana}}", 0, 9000, 0),
            blk("b2", BlockKind::Bullet, Some("b1"), "a point", 2000, 3000, 1),
        ]);
        let diff = t.diff(&d, "m1");
        assert_eq!(diff.upserts.len(), 1);
        assert_eq!(diff.upserts[0].title, "Plan with Ana");
    }

    #[test]
    fn a_deleted_topic_is_reported_removed() {
        let mut t = ChapterTracker::default();
        let mut d = doc(vec![blk("b1", BlockKind::Topic, None, "A", 0, 1000, 0), blk("b2", BlockKind::Topic, None, "B", 2000, 3000, 1)]);
        t.diff(&d, "m1");
        d.blocks.remove(1);
        assert_eq!(t.diff(&d, "m1").removed, vec!["topic-m1-b2".to_string()]);
    }

    #[test]
    fn no_topics_no_chapters() {
        let mut t = ChapterTracker::default();
        let d = doc(vec![blk("b1", BlockKind::Bullet, None, "loose", 0, 1000, 0)]);
        assert_eq!(t.diff(&d, "m1"), ChapterDiff::default());
        assert!(chapters_of(&d, "m1", true).is_empty());
    }

    #[test]
    fn final_chapters_end_where_the_next_begins_and_the_last_with_its_notes() {
        let d = doc(vec![
            blk("b2", BlockKind::Topic, None, "Second", 60_000, 61_000, 2),
            blk("b1", BlockKind::Topic, None, "First", 0, 1_000, 0),
            blk("b3", BlockKind::Bullet, Some("b2"), "late point", 90_000, 120_000, 3),
        ]);
        let c = chapters_of(&d, "m1", true);
        assert_eq!(c.iter().map(|c| c.title.as_str()).collect::<Vec<_>>(), ["First", "Second"]);
        assert_eq!(c[0].end_ms, Some(60_000));
        assert_eq!(c[1].end_ms, Some(120_000));
        assert_eq!(chapters_of(&d, "m1", false)[1].end_ms, None);
    }
}
