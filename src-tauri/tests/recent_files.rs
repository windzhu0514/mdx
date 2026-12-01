use mdxnote_lib::{
    push_recent_entry, read_recent_file, write_recent_file, RecentEntryKind, RecentFileEntry,
    MAX_RECENT_FILES,
};

#[test]
fn deduplicates_by_identity_and_keeps_only_fifty() {
    let mut entries = Vec::new();
    for index in 0..52 {
        entries = push_recent_entry(
            entries,
            format!("note-{index}.mdx"),
            format!("N{index}"),
            format!("{index:02}"),
            RecentEntryKind::File,
        )
        .unwrap();
    }

    entries = push_recent_entry(
        entries,
        "note-20.mdx".into(),
        "Latest".into(),
        "99".into(),
        RecentEntryKind::File,
    )
    .unwrap();

    assert_eq!(entries.len(), MAX_RECENT_FILES);
    assert_eq!(entries[0].title, "Latest");
    assert_eq!(
        entries.iter().filter(|item| item.title == "Latest").count(),
        1
    );
}

#[test]
fn accepts_markdown_paths_without_changing_the_extension() {
    let entries = push_recent_entry(
        Vec::new(),
        "notes/readme.md".into(),
        "Readme".into(),
        "now".into(),
        RecentEntryKind::File,
    )
    .unwrap();

    assert!(entries[0].path.ends_with("readme.md"));
}

#[test]
fn recent_entry_includes_current_availability() {
    let entries = push_recent_entry(
        Vec::<RecentFileEntry>::new(),
        "missing-note.mdx".into(),
        "Missing".into(),
        "now".into(),
        RecentEntryKind::File,
    )
    .unwrap();

    assert!(!entries[0].available);
}

#[test]
fn rereading_history_refreshes_file_availability() {
    let dir = std::env::temp_dir().join(format!("mora-recent-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let note_path = dir.join("note.md");
    let history_path = dir.join("recent-files.json");
    let entries = serde_json::json!([{
        "path": note_path.to_string_lossy(),
        "title": "Note",
        "lastOpenedAt": "now",
        "available": false
    }]);
    std::fs::write(&history_path, serde_json::to_string(&entries).unwrap()).unwrap();
    std::fs::write(&note_path, "content").unwrap();

    let read_back = read_recent_file(&history_path).unwrap();
    assert_eq!(read_back[0].kind, RecentEntryKind::File);
    assert!(read_back[0].available);

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn persists_folders_and_checks_that_the_path_is_still_a_directory() {
    let dir = std::env::temp_dir().join(format!("mora-recent-{}", uuid::Uuid::new_v4()));
    let folder = dir.join("workspace");
    std::fs::create_dir_all(&folder).unwrap();
    let history = dir.join("recent-files.json");
    let entries = push_recent_entry(
        vec![],
        folder.to_string_lossy().to_string(),
        "Workspace".into(),
        "now".into(),
        RecentEntryKind::Folder,
    )
    .unwrap();
    assert!(entries[0].available);
    write_recent_file(&history, &entries).unwrap();

    let read_back = read_recent_file(&history).unwrap();
    assert_eq!(read_back[0].kind, RecentEntryKind::Folder);
    assert!(read_back[0].available);
    std::fs::remove_dir(&folder).unwrap();
    std::fs::write(&folder, "path now points to a file").unwrap();
    assert!(!read_recent_file(&history).unwrap()[0].available);

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn rereading_history_deduplicates_equivalent_paths_keeping_the_most_recent_entry() {
    let dir = std::env::temp_dir().join(format!("mora-recent-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let note_path = dir.join("note.md");
    let history_path = dir.join("recent-files.json");
    std::fs::write(&note_path, "content").unwrap();
    let entries = vec![
        RecentFileEntry {
            path: dir.join(".").join("note.md").to_string_lossy().to_string(),
            title: "Latest".into(),
            last_opened_at: "newer".into(),
            kind: RecentEntryKind::File,
            available: false,
        },
        RecentFileEntry {
            path: note_path.to_string_lossy().to_string(),
            title: "Older duplicate".into(),
            last_opened_at: "older".into(),
            kind: RecentEntryKind::File,
            available: false,
        },
    ];
    std::fs::write(&history_path, serde_json::to_string(&entries).unwrap()).unwrap();

    let entries = mdxnote_lib::read_recent_file(&history_path).unwrap();

    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].title, "Latest");
    assert!(entries[0].available);

    std::fs::remove_dir_all(dir).unwrap();
}
