//! The workspace on disk: saving, reopening, and never losing the person's
//! data. Each check uses its own scratch folder, so nothing here can reach the
//! workspace the app keeps for the person using it.

use hoopoe::commands::{Command, UiState, Workspace};
use hoopoe::model::{self, Status, Store};
use serde_json::json;

fn scratch_dir(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("hoopoe-store-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn command(value: serde_json::Value) -> Command {
    serde_json::from_value(value).expect("the core knows this command")
}

#[test]
fn a_changed_workspace_comes_back_after_a_restart() {
    let dir = scratch_dir("roundtrip");
    let mut w = Workspace::open(Some(dir.clone()));
    let number = w.store.issues[0].number;

    w.apply(command(
        json!({ "type": "UpdateIssue", "number": number, "patch": { "status": "Done", "estimate": 8, "title": "Edited before the restart" } }),
    ));
    w.apply(command(json!({ "type": "AddLabel", "name": "Motion", "rgb": [10, 20, 30] })));
    w.apply(command(
        json!({ "type": "CreateProject", "name": "Website refresh", "key": "WEB", "team": "Design" }),
    ));
    w.apply(command(json!({ "type": "SetUi", "patch": { "sidebarOpen": false, "viewsTab": "projects" } })));
    w.save();

    assert!(dir.join("store.json").exists(), "the workspace file was written");
    assert!(dir.join("ui.json").exists(), "the window state was written beside it");

    let back = Workspace::open(Some(dir));
    let i = back.store.issue_index(number).expect("the edited issue is there");
    assert_eq!(back.store.issues[i].status, Status::Done);
    assert_eq!(back.store.issues[i].estimate, Some(8));
    assert_eq!(back.store.issues[i].title, "Edited before the restart");
    assert!(back.store.labels.iter().any(|l| l.name == "Motion"));
    assert!(back.store.projects.iter().any(|p| p.name == "Website refresh"));
    assert!(!back.ui.sidebar_open, "the window state came back too");
    assert_eq!(back.ui.views_tab, "projects");
}

#[test]
fn an_empty_folder_starts_from_the_sample_workspace() {
    let dir = scratch_dir("empty");
    let w = Workspace::open(Some(dir.clone()));
    assert_eq!(w.store.issues.len(), Store::seed().issues.len());
    assert_eq!(w.store.workspace, "Hoopoe");
    assert_eq!(w.ui.tabs.len(), 1);
    assert_eq!(w.ui.active, 0);
    assert!(!dir.join("store.json").exists(), "opening does not write");
}

#[test]
fn a_damaged_file_is_not_fatal_and_is_kept() {
    let dir = scratch_dir("damaged");
    std::fs::write(dir.join("store.json"), "{ this is not json").unwrap();
    // A window state left from the workspace that cannot be read names a team
    // the sample does not have; the sample opens the way it opens.
    std::fs::write(
        dir.join("ui.json"),
        r#"{"tabs":[{"id":"issues:Gone:all","kind":"issues","team":"Gone","target":null,"view":"all","title":"All issues"}],"active":0}"#,
    )
    .unwrap();

    let w = Workspace::open(Some(dir.clone()));
    assert_eq!(w.store.issues.len(), Store::seed().issues.len(), "the app starts on the sample workspace");
    assert_eq!(
        w.ui.tabs[0].team.as_deref(),
        Some("Design"),
        "the sample's own tab, not the one left behind"
    );
    let kept = std::fs::read_to_string(dir.join("store.damaged.json")).unwrap();
    assert_eq!(kept, "{ this is not json", "what was in the file is kept beside it");

    // the next save replaces the file the app could not read
    w.save();
    assert!(model::load_from(&dir).is_some());
}

#[test]
fn a_file_that_predates_the_new_fields_loads_with_defaults() {
    let dir = scratch_dir("old-schema");
    // What an earlier version wrote: no teams, notifications, milestones,
    // label groups, favourites or cycles, and issues with none of the newer
    // fields.
    let old = json!({
        "workspace": "Hoopoe",
        "me": "Avery Quinn",
        "projects": [{
            "name": "Docs",
            "key": "DOC",
            "description": "",
            "rgb": [1, 2, 3]
        }],
        "members": [{ "name": "Avery Quinn", "initials": "AQ", "rgb": [4, 5, 6] }],
        "labels": [{ "name": "Bug", "rgb": [7, 8, 9] }],
        "issues": [{
            "number": 1,
            "title": "An old issue",
            "description": "",
            "status": "Todo",
            "priority": "None",
            "assignee": null,
            "labels": [],
            "project": "Docs",
            "due": null,
            "estimate": null,
            "created": 20000,
            "updated": 20001,
            "comments": []
        }],
        "views": [],
        "next_number": 2
    });
    std::fs::write(dir.join("store.json"), old.to_string()).unwrap();

    let store = model::load_from(&dir).expect("an old file still loads");
    assert!(store.teams.is_empty());
    assert!(store.notifications.is_empty());
    assert!(store.milestones.is_empty());
    assert!(store.cycles.is_empty());
    assert!(store.label_groups.is_empty());
    assert!(store.favourites.is_empty());
    assert_eq!(store.members[0].handle, "", "a member without a handle gets an empty one");
    assert_eq!(store.projects[0].status, model::ProjectStatus::Backlog);
    assert_eq!(store.projects[0].health, None);
    assert!(!store.projects[0].archived);
    assert_eq!(store.issues[0].team, "");
    assert_eq!(store.issues[0].creator, "");
    assert!(store.issues[0].links.is_empty());
    assert!(store.issues[0].subscribers.is_empty());
    assert!(store.issues[0].relations.is_empty());
    assert_eq!(store.issues[0].status_since, 0);

    // The window cannot open a workspace with no teams, so it keeps the old
    // file beside the sample workspace it starts instead.
    let w = Workspace::open(Some(dir.clone()));
    assert_eq!(w.store.workspace, "Hoopoe");
    assert!(w.store.teams.len() > 0);
    assert!(dir.join("store.legacy.json").exists(), "the old file is kept, not lost");
    let kept: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(dir.join("store.legacy.json")).unwrap()).unwrap();
    assert_eq!(kept["issues"][0]["title"], "An old issue");
}

#[test]
fn a_workspace_with_no_window_state_opens_on_its_own_team() {
    let dir = scratch_dir("no-ui");
    let mut store = Store::seed();
    store.teams[0].name = "S.moosa".into();
    model::save_to(&dir, &store);

    let w = Workspace::open(Some(dir));
    assert_eq!(w.ui.tabs.len(), 1, "one issues tab");
    assert_eq!(w.ui.active, 0);
    assert_eq!(w.ui.tabs[0].team.as_deref(), Some("S.moosa"));
    assert_eq!(w.ui.tabs[0].view.as_deref(), Some("all"));
    assert_eq!(w.ui.tabs[0].id, "issues:S.moosa:all");
    assert!(w.ui.sidebar_open && w.ui.rail_open);
}

#[test]
fn a_window_state_that_names_no_tab_is_mended() {
    let dir = scratch_dir("bad-ui");
    model::save_to(&dir, &Store::seed());
    // A window state with no tabs at all, and one pointing past the end.
    std::fs::write(dir.join("ui.json"), r#"{"tabs":[],"active":9}"#).unwrap();

    let w = Workspace::open(Some(dir));
    assert_eq!(w.ui.tabs.len(), 1, "the window always has somewhere to go");
    assert_eq!(w.ui.active, 0);
    assert_eq!(w.ui.tabs[0].kind, "issues");
    assert!(w.ui.sidebar_open, "the missing flags take their defaults");

    // and a window state that is not JSON at all is treated as none
    let dir2 = scratch_dir("bad-ui-2");
    model::save_to(&dir2, &Store::seed());
    std::fs::write(dir2.join("ui.json"), "not json").unwrap();
    let w2 = Workspace::open(Some(dir2));
    assert_eq!(w2.ui.tabs.len(), 1);
    assert_eq!(w2.ui.active, 0);
}

#[test]
fn a_save_never_leaves_half_a_file_behind() {
    let dir = scratch_dir("atomic");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(json!({ "type": "AddLabel", "name": "Motion", "rgb": [1, 2, 3] })));
    w.save();

    assert!(
        !dir.join("store.tmp").exists() && !dir.join("ui.tmp").exists(),
        "the temp file was moved into place, not left behind"
    );
    // A crash between the two steps leaves the temp file and the old file.
    std::fs::write(dir.join("store.tmp"), "{ half a wor").unwrap();
    let back = Workspace::open(Some(dir.clone()));
    assert!(
        back.store.labels.iter().any(|l| l.name == "Motion"),
        "the file that was already there still loads"
    );
    // and the next save puts a whole file back
    back.save();
    assert!(model::load_from(&dir).is_some());
    assert!(!dir.join("store.tmp").exists());
}

#[test]
fn a_picture_run_never_writes() {
    let dir = scratch_dir("picture");
    let mut w = Workspace::picture();
    assert_eq!(w.store.issues.len(), Store::seed().issues.len(), "it shows the sample workspace");

    w.apply(command(json!({ "type": "DeleteIssue", "number": 1 })));
    w.apply(command(json!({ "type": "SetUi", "patch": { "sidebarOpen": false } })));
    w.save();

    let entries: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
        .collect();
    assert!(entries.is_empty(), "nothing was written: {:?}", entries);

    // the window state it draws is the one the captures were taken in
    let fresh = Workspace::picture();
    assert_eq!(fresh.ui.tabs.len(), 1);
    assert_eq!(fresh.ui.tabs[0].id, "issues:Design:all");
    assert_eq!(UiState::for_store(&fresh.store).tabs[0].id, "issues:Design:all");
}
