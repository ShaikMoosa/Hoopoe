//! The workspace on disk: saving, reopening, and never losing the person's data.
//!
//! These checks point the app's storage folder at a scratch directory, which is
//! a process-wide setting, so they take turns behind one lock.

use hoopoe::model::{self, Status, Store};

/// One test at a time: the storage folder is shared by the whole process.
static DISK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn scratch_dir(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("hoopoe-store-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    // the app reads LOCALAPPDATA to find its folder
    std::env::set_var("LOCALAPPDATA", &dir);
    dir
}

#[test]
fn a_changed_workspace_comes_back_after_a_restart() {
    let _turn = DISK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = scratch_dir("roundtrip");

    // First run: start from the sample workspace, change one issue, save.
    let mut store = Store::seed();
    let number = store.issues[0].number;
    {
        let i = store.issue_index(number).unwrap();
        store.issues[i].status = Status::Done;
        store.issues[i].estimate = Some(8);
        store.issues[i].title = "Edited before the restart".into();
    }
    store.add_label("Motion", (10, 20, 30));
    assert!(store.add_project("Website refresh", "WEB", (40, 50, 60)));
    model::save(&store);

    // the file really landed where the app looks for it
    let path = dir.join("Hoopoe Workspace").join("store.json");
    assert!(path.exists(), "the workspace file was written");

    // Second run: load it back.
    let back = model::load().expect("a saved workspace loads again");
    let i = back.issue_index(number).expect("the edited issue is there");
    assert_eq!(back.issues[i].status, Status::Done);
    assert_eq!(back.issues[i].estimate, Some(8));
    assert_eq!(back.issues[i].title, "Edited before the restart");
    assert!(back.labels.iter().any(|l| l.name == "Motion"));
    assert!(back.projects.iter().any(|p| p.name == "Website refresh"));
}

#[test]
fn an_empty_folder_has_nothing_to_load() {
    let _turn = DISK.lock().unwrap_or_else(|e| e.into_inner());
    scratch_dir("empty");
    assert!(model::load().is_none(), "a fresh machine starts from the sample");
}

#[test]
fn a_damaged_file_is_not_fatal() {
    let _turn = DISK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = scratch_dir("damaged");
    let path = dir.join("Hoopoe Workspace").join("store.json");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, "{ this is not json").unwrap();
    // A half-written file must not crash the app: it simply starts fresh.
    assert!(model::load().is_none());
}
