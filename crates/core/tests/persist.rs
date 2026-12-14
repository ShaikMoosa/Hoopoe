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
    w.apply(command(
        json!({ "type": "AddLabel", "name": "Motion", "rgb": [10, 20, 30] }),
    ));
    w.apply(command(
        json!({ "type": "CreateProject", "name": "Website refresh", "key": "WEB", "team": "Design" }),
    ));
    w.apply(command(
        json!({ "type": "SetUi", "patch": { "sidebarOpen": false, "viewsTab": "projects" } }),
    ));
    w.save().unwrap();

    assert!(
        dir.join("store.json").exists(),
        "the workspace file was written"
    );
    assert!(
        dir.join("ui.json").exists(),
        "the window state was written beside it"
    );

    let back = Workspace::open(Some(dir));
    let i = back
        .store
        .issue_index(number)
        .expect("the edited issue is there");
    assert_eq!(back.store.issues[i].status, Status::Done);
    assert_eq!(back.store.issues[i].estimate, Some(8));
    assert_eq!(back.store.issues[i].title, "Edited before the restart");
    assert!(back.store.labels.iter().any(|l| l.name == "Motion"));
    assert!(back
        .store
        .projects
        .iter()
        .any(|p| p.name == "Website refresh"));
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
    assert_eq!(
        w.store.issues.len(),
        Store::seed().issues.len(),
        "the app starts on the sample workspace"
    );
    assert_eq!(
        w.ui.tabs[0].team.as_deref(),
        Some("Design"),
        "the sample's own tab, not the one left behind"
    );
    let kept = std::fs::read_to_string(dir.join("store.damaged.json")).unwrap();
    assert_eq!(
        kept, "{ this is not json",
        "what was in the file is kept beside it"
    );

    // the next save replaces the file the app could not read
    w.save().unwrap();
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
    assert_eq!(
        store.members[0].handle, "",
        "a member without a handle gets an empty one"
    );
    assert_eq!(store.projects[0].status, "Backlog");
    assert_eq!(store.projects[0].health, None);
    assert!(!store.projects[0].archived);
    assert_eq!(store.issues[0].team, "");
    assert_eq!(store.issues[0].creator, "");
    assert!(store.issues[0].links.is_empty());
    assert!(store.issues[0].subscribers.is_empty());
    assert!(store.issues[0].relations.is_empty());
    assert_eq!(store.issues[0].status_since, 0);
    assert!(
        store.issues[0].events.is_empty(),
        "an old issue has no event log"
    );
    assert!(!store.issues[0].deleted);
    assert_eq!(store.last_deleted, None);
    assert_eq!(store.notifications.len(), 0);

    // The window cannot open a workspace with no teams, so it keeps the old
    // file beside the sample workspace it starts instead.
    let w = Workspace::open(Some(dir.clone()));
    assert_eq!(w.store.workspace, "Hoopoe");
    assert!(!w.store.teams.is_empty());
    assert!(
        dir.join("store.legacy.json").exists(),
        "the old file is kept, not lost"
    );
    let kept: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(dir.join("store.legacy.json")).unwrap())
            .unwrap();
    assert_eq!(kept["issues"][0]["title"], "An old issue");
}

#[test]
fn a_workspace_with_no_window_state_opens_on_its_own_team() {
    let dir = scratch_dir("no-ui");
    let mut store = Store::seed();
    store.teams[0].name = "S.moosa".into();
    model::save_to(&dir, &store).unwrap();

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
    model::save_to(&dir, &Store::seed()).unwrap();
    // A window state with no tabs at all, and one pointing past the end.
    std::fs::write(dir.join("ui.json"), r#"{"tabs":[],"active":9}"#).unwrap();

    let w = Workspace::open(Some(dir));
    assert_eq!(w.ui.tabs.len(), 1, "the window always has somewhere to go");
    assert_eq!(w.ui.active, 0);
    assert_eq!(w.ui.tabs[0].kind, "issues");
    assert!(w.ui.sidebar_open, "the missing flags take their defaults");

    // and a window state that is not JSON at all is treated as none
    let dir2 = scratch_dir("bad-ui-2");
    model::save_to(&dir2, &Store::seed()).unwrap();
    std::fs::write(dir2.join("ui.json"), "not json").unwrap();
    let w2 = Workspace::open(Some(dir2));
    assert_eq!(w2.ui.tabs.len(), 1);
    assert_eq!(w2.ui.active, 0);
}

#[test]
fn a_save_never_leaves_half_a_file_behind() {
    let dir = scratch_dir("atomic");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(
        json!({ "type": "AddLabel", "name": "Motion", "rgb": [1, 2, 3] }),
    ));
    w.save().unwrap();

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
    back.save().unwrap();
    assert!(model::load_from(&dir).is_some());
    assert!(!dir.join("store.tmp").exists());
}

#[test]
fn the_open_tabs_come_back_after_a_restart() {
    let dir = scratch_dir("tabs");
    let mut w = Workspace::open(Some(dir.clone()));
    let first = w.ui.tabs[0].clone();
    w.apply(command(
        json!({
            "type": "SetUi",
            "patch": {
                "tabs": [
                    first,
                    { "id": "issue:2", "kind": "issue", "team": "Design", "target": "2", "view": null, "title": "DSN-2" }
                ],
                "active": 1
            }
        }),
    ));
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    assert_eq!(back.ui.tabs.len(), 2);
    assert_eq!(back.ui.tabs[1].id, "issue:2");
    assert_eq!(back.ui.tabs[1].kind, "issue");
    assert_eq!(
        back.ui.active, 1,
        "the tab that was open is the one that opens"
    );
}

#[test]
fn numbering_that_fell_behind_the_issues_is_caught_up() {
    let dir = scratch_dir("numbering");
    let mut store = Store::seed();
    store.next_number = 1;
    let highest = store.issues.iter().map(|i| i.number).max().unwrap();
    model::save_to(&dir, &store).unwrap();

    let w = Workspace::open(Some(dir));
    assert_eq!(
        w.store.next_number,
        highest + 1,
        "a new issue cannot take a number that is already in use"
    );
}

#[test]
fn a_save_that_cannot_land_is_reported() {
    let dir = scratch_dir("save-fails");
    let w = Workspace::open(Some(dir.clone()));
    // A folder where the store file should be makes the move into place fail.
    std::fs::create_dir_all(dir.join("store.json")).unwrap();
    let failed = w.save();
    assert!(failed.is_err(), "a save that did not land is an error");
}

#[test]
fn a_picture_run_never_writes() {
    let dir = scratch_dir("picture");
    let mut w = Workspace::picture();
    assert!(w.dir().is_none(), "a picture run has no folder to write to");
    assert_eq!(
        w.store.issues.len(),
        Store::seed().issues.len(),
        "it shows the sample workspace"
    );
    let opened = Workspace::open(Some(dir.clone()));
    assert_eq!(
        opened.dir(),
        Some(dir.as_path()),
        "a normal workspace does have one"
    );

    w.apply(command(json!({ "type": "DeleteIssue", "number": 1 })));
    w.apply(command(
        json!({ "type": "SetUi", "patch": { "sidebarOpen": false } }),
    ));
    w.save().unwrap();

    let entries: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
        .collect();
    assert!(entries.is_empty(), "nothing was written: {:?}", entries);

    // the window state it draws is the one the captures were taken in
    let fresh = Workspace::picture();
    assert_eq!(fresh.ui.tabs.len(), 1);
    assert_eq!(fresh.ui.tabs[0].id, "issues:Design:all");
    assert_eq!(
        UiState::for_store(&fresh.store).tabs[0].id,
        "issues:Design:all"
    );
}

#[test]
fn a_comment_its_attachment_and_its_notification_survive_a_restart() {
    let dir = scratch_dir("activity");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(
        json!({ "type": "SetIssueSubscribers", "number": 2, "subscribers": ["Sam Rivera"] }),
    ));
    w.apply(command(json!({
        "type": "AddComment",
        "number": 2,
        "body": "Attached the outline",
        "attachment": { "name": "outline.svg", "size": 512 }
    })));
    w.apply(command(
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "status": "Done" } }),
    ));
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    let issue = back.store.issues.iter().find(|i| i.number == 2).unwrap();
    let comment = issue.comments.last().expect("the comment");
    assert_eq!(comment.body, "Attached the outline");
    assert_eq!(
        comment.attachment.as_ref().map(|a| a.name.as_str()),
        Some("outline.svg")
    );
    assert!(
        back.store
            .notifications
            .iter()
            .any(|n| n.to == "Sam Rivera" && n.body == "Attached the outline"),
        "the notification was saved with the workspace"
    );
    let status = issue
        .events
        .iter()
        .find(|e| e.kind == model::IssueEventKind::Status)
        .expect("the status event was saved too");
    assert_eq!(status.to.as_deref(), Some("Done"));
}

#[test]
fn display_options_and_their_defaults_survive_a_restart() {
    let dir = scratch_dir("display");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(json!({
        "type": "SetUi",
        "patch": {
            "display": {
                "issues:Design:all": { "group": "Priority" }
            },
            "displayDefaults": {
                "issues": { "group": "No grouping", "showSubIssues": false }
            }
        }
    })));
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    let own = back
        .ui
        .display
        .get("issues:Design:all")
        .expect("the view's own options");
    assert_eq!(own.group.as_deref(), Some("Priority"));
    let shared = back
        .ui
        .display_defaults
        .get("issues")
        .expect("the workspace default");
    assert_eq!(shared.group.as_deref(), Some("No grouping"));
    assert_eq!(shared.show_sub_issues, Some(false));
}

#[test]
fn relations_links_and_milestones_survive_a_restart() {
    let dir = scratch_dir("relations");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(
        json!({ "type": "AddRelation", "number": 2, "kind": "Blocks", "other": 5 }),
    ));
    w.apply(command(json!({
        "type": "AddIssueLink",
        "number": 2,
        "link": { "kind": "PullRequest", "label": "#7", "url": "https://example.com/pr/7", "state": "Open" }
    })));
    w.apply(command(json!({
        "type": "CreateMilestone", "project": "Font preview", "name": "Launch", "target": 21000
    })));
    w.apply(command(json!({
        "type": "UpdateIssue", "number": 2, "patch": { "milestone": "Launch" }
    })));
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    let i = back.store.issue_index(2).expect("issue 2");
    assert!(back.store.issues[i]
        .relations
        .iter()
        .any(|r| r.kind == model::RelationKind::Blocks && r.other == 5));
    assert!(back.store.issues[i].links.iter().any(|l| l.label == "#7"));
    assert_eq!(back.store.issues[i].milestone.as_deref(), Some("Launch"));
    assert!(back
        .store
        .milestones
        .iter()
        .any(|m| m.name == "Launch" && m.target == Some(21000)));
}

#[test]
fn filters_default_views_and_stars_survive_a_restart() {
    let dir = scratch_dir("views");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(
        json!({ "type": "SetProjectFavourite", "name": "Font preview", "favourite": true }),
    ));
    w.apply(command(
        json!({ "type": "SetViewFavourite", "name": "Mine", "favourite": true }),
    ));
    w.apply(command(json!({
        "type": "SetUi",
        "patch": {
            "filters": { "issues:Design:all": { "statuses": ["Todo"], "text": "glyph" } },
            "defaultView": { "issues": "Mine" }
        }
    })));
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    assert!(back
        .store
        .favourite_projects
        .iter()
        .any(|p| p == "Font preview"));
    assert!(back.store.favourite_views.iter().any(|v| v == "Mine"));
    assert_eq!(
        back.ui.default_view.get("issues").map(String::as_str),
        Some("Mine")
    );
    let f = back
        .ui
        .filters
        .get("issues:Design:all")
        .expect("the filter");
    assert_eq!(f.text, "glyph");
    assert_eq!(f.statuses, vec![Status::Todo]);
}

#[test]
fn documents_drafts_and_triage_survive_a_restart() {
    let dir = scratch_dir("documents");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(json!({
        "type": "UpdateWorkspace", "name": "Studio", "description": "Type tools."
    })));
    w.apply(command(json!({
        "type": "CreateDocument", "title": "Handbook", "body": "Text", "team": "Design"
    })));
    let id = w.store.documents.iter().map(|d| d.id).max().unwrap();
    w.apply(command(
        json!({ "type": "LinkDocument", "document": id, "number": 2 }),
    ));
    w.apply(command(json!({
        "type": "SaveDraft", "title": "Later", "description": "Some text", "project": "Docs", "team": "Design"
    })));
    w.apply(command(json!({
        "type": "CreateIssue", "title": "Triage me", "description": "", "project": "Docs",
        "team": "Design", "status": "Todo", "priority": "None", "labels": [], "parent": null,
        "assignee": null, "triage": true
    })));
    let triaged = w.store.next_number - 1;
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    assert_eq!(back.store.workspace, "Studio");
    assert_eq!(back.store.workspace_description, "Type tools.");
    assert!(back.store.document(id).is_some());
    let i = back.store.issue_index(2).expect("issue 2");
    assert!(back.store.issues[i]
        .links
        .iter()
        .any(|l| l.url == format!("hoopoe://document/{id}")));
    assert_eq!(back.store.drafts.len(), 1);
    let t = back.store.issue_index(triaged).expect("the triaged issue");
    assert!(back.store.issues[t].triage);
}

#[test]
fn templates_statuses_and_feature_switches_survive_a_restart() {
    let dir = scratch_dir("settings");
    let mut w = Workspace::open(Some(dir.clone()));
    w.apply(command(json!({
        "type": "SaveTemplate", "name": "Release checklist", "description": "Steps"
    })));
    w.apply(command(json!({
        "type": "AddProjectStatus", "group": "Planned", "name": "Shaping"
    })));
    w.apply(command(json!({
        "type": "UpdateFeatures", "initiatives_enabled": true, "initiative_update_schedule": "Daily"
    })));
    w.save().unwrap();

    let back = Workspace::open(Some(dir));
    assert!(back
        .store
        .templates
        .iter()
        .any(|t| t.name == "Release checklist"));
    assert!(back.store.project_status("Shaping").is_some());
    assert!(back.store.initiatives_enabled);
    assert_eq!(back.store.initiative_update_schedule, "Daily");
}

#[test]
fn an_old_status_name_is_migrated_on_open() {
    let dir = scratch_dir("legacy-status");
    let mut w = Workspace::open(Some(dir.clone()));
    // An older file: no status list, and the group enum's name on a project.
    w.store.project_statuses.clear();
    w.store.projects[0].status = "InProgress".into();
    let text = serde_json::to_string(&w.store).unwrap();
    std::fs::write(dir.join("store.json"), text).unwrap();

    let back = Workspace::open(Some(dir));
    assert_eq!(
        back.store.project_statuses.len(),
        5,
        "defaults are filled in"
    );
    assert_eq!(back.store.projects[0].status, "In Progress");
}

#[test]
fn a_write_from_another_process_survives_the_next_save() {
    let dir = scratch_dir("shared-writer");
    let mut app = Workspace::open(Some(dir.clone()));
    let number = app.store.issues[0].number;
    app.apply(command(
        json!({ "type": "UpdateIssue", "number": number, "patch": { "title": "From the app" } }),
    ));
    app.save().unwrap();

    // Another process (the MCP server) edits the same folder under the shared
    // lock: read, apply, write.
    {
        let _lock = model::lock_workspace(&dir).unwrap();
        let mut other = Workspace::open(Some(dir.clone()));
        other.apply(command(
            json!({ "type": "UpdateIssue", "number": number, "patch": { "status": "Done" } }),
        ));
        model::save_to(&dir, &other.store).unwrap();
    }

    // The app takes the lock and reads the store again before saving, so the
    // other process's change is kept rather than overwritten.
    {
        let _lock = model::lock_workspace(&dir).unwrap();
        assert!(app.reload_store(), "the store on disk was read again");
        app.apply(command(
            json!({ "type": "UpdateIssue", "number": number, "patch": { "priority": "High" } }),
        ));
        app.save().unwrap();
    }

    let back = Workspace::open(Some(dir));
    let i = back.store.issue_index(number).unwrap();
    assert_eq!(back.store.issues[i].title, "From the app");
    assert_eq!(
        back.store.issues[i].status,
        Status::Done,
        "the other process's change survived"
    );
    assert_eq!(back.store.issues[i].priority, hoopoe::model::Priority::High);
}
