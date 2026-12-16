//! One check per command the window can send, applied to the sample workspace
//! through the same JSON the window sends, so the wire shape is covered too.

use hoopoe::commands::{Command, Workspace};
use hoopoe::model::{self, Cycle, Notification, NotificationKind, Priority, ProjectHealth, Status};
use serde_json::{json, Value};

/// The sample workspace, with nothing on disk behind it.
fn ws() -> Workspace {
    Workspace::picture()
}

/// Builds a command the way the window sends it, failing the test when the
/// core would not accept it.
fn cmd(value: Value) -> Command {
    serde_json::from_value(value).expect("the core knows this command")
}

fn run(ws: &mut Workspace, value: Value) {
    ws.apply(cmd(value));
}

fn issue(ws: &Workspace, number: u32) -> &model::Issue {
    ws.store
        .issues
        .iter()
        .find(|i| i.number == number)
        .unwrap_or_else(|| panic!("issue {} is in the sample workspace", number))
}

fn project<'a>(ws: &'a Workspace, name: &str) -> &'a model::Project {
    ws.store
        .project(name)
        .unwrap_or_else(|| panic!("project {} is in the sample workspace", name))
}

#[test]
fn update_issue_changes_the_fields_the_patch_names() {
    let mut w = ws();
    let today = model::today_days();
    run(
        &mut w,
        json!({
            "type": "UpdateIssue",
            "number": 2,
            "patch": {
                "title": "Draw the outline",
                "status": "Done",
                "priority": "Urgent",
                "assignee": null,
                "estimate": 5,
                "due": 21000,
                "labels": ["Bug"],
                "project": "Docs",
                "cycle": "Sprint 1",
                "milestone": "Beta"
            }
        }),
    );
    let i = issue(&w, 2);
    assert_eq!(i.title, "Draw the outline");
    assert_eq!(i.status, "Done");
    assert_eq!(i.priority, Priority::Urgent);
    assert_eq!(i.assignee, None, "null clears the assignee");
    assert_eq!(i.estimate, Some(5));
    assert_eq!(i.due, Some(21000));
    assert_eq!(i.labels, vec!["Bug".to_string()]);
    assert_eq!(i.project, "Docs");
    assert_eq!(i.cycle.as_deref(), Some("Sprint 1"));
    assert_eq!(i.milestone.as_deref(), Some("Beta"));
    assert_eq!(i.updated, today);
    assert_eq!(i.status_since, today, "entering a status starts its clock");
}

#[test]
fn update_issue_leaves_the_fields_the_patch_omits_alone() {
    let mut w = ws();
    let before = issue(&w, 2).clone();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "title": "Only the title" } }),
    );
    let after = issue(&w, 2);
    assert_eq!(after.title, "Only the title");
    assert_eq!(after.status, before.status);
    assert_eq!(after.priority, before.priority);
    assert_eq!(after.assignee, before.assignee);
    assert_eq!(after.labels, before.labels);
    assert_eq!(after.project, before.project);
    assert_eq!(after.due, before.due);
    assert_eq!(after.estimate, before.estimate);
    assert_eq!(
        after.status_since, before.status_since,
        "a status that did not change keeps its clock"
    );
}

#[test]
fn create_issue_takes_the_next_number_and_records_who_made_it() {
    let mut w = ws();
    let next = w.store.next_number;
    let me = w.store.me.clone();
    run(
        &mut w,
        json!({
            "type": "CreateIssue",
            "title": "A brand new issue",
            "description": "What it is for",
            "project": "Docs",
            "team": "Design",
            "status": "Todo",
            "priority": "High",
            "labels": ["Feature"],
            "parent": 1,
            "assignee": "Sam Rivera"
        }),
    );
    let made = issue(&w, next);
    assert_eq!(made.title, "A brand new issue");
    assert_eq!(made.description, "What it is for");
    assert_eq!(made.project, "Docs");
    assert_eq!(made.team, "Design");
    assert_eq!(made.status, "Todo");
    assert_eq!(made.priority, Priority::High);
    assert_eq!(made.labels, vec!["Feature".to_string()]);
    assert_eq!(made.parent, Some(1));
    assert_eq!(made.assignee.as_deref(), Some("Sam Rivera"));
    assert_eq!(made.creator, me, "the creator is whoever made it");
    assert_eq!(made.subscribers, vec![me.clone()]);
    assert_eq!(w.store.next_number, next + 1, "the number is never reused");
}

#[test]
fn delete_issue_takes_its_sub_issues_with_it() {
    let mut w = ws();
    // 1 is the parent of 2, 3, 4 and 22 in the sample workspace, and 2 is
    // starred: the star waits for a restore rather than being thrown away.
    run(
        &mut w,
        json!({ "type": "SetIssueFavourite", "number": 2, "favourite": true }),
    );
    run(&mut w, json!({ "type": "DeleteIssue", "number": 1 }));
    for gone in [1, 2, 3, 4, 22] {
        assert!(issue(&w, gone).deleted, "{} went with its parent", gone);
    }
    assert!(!issue(&w, 5).deleted, "other issues stay");
    assert_eq!(w.store.last_deleted, Some(1));
    assert!(
        w.store.favourites.contains(&2),
        "the star waits for the restore"
    );

    // and the whole tree comes back
    run(&mut w, json!({ "type": "RestoreIssue", "number": 1 }));
    for back in [1, 2, 3, 4, 22] {
        assert!(!issue(&w, back).deleted, "{} came back", back);
    }
    assert_eq!(w.store.last_deleted, None);
    assert!(
        issue(&w, 1)
            .events
            .iter()
            .any(|e| e.kind == model::IssueEventKind::Restored),
        "the restore is on the activity line"
    );
}

#[test]
fn an_edit_records_what_changed() {
    let mut w = ws();
    let today = model::today_days();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "status": "Done", "assignee": "Sam Rivera" } }),
    );
    let events = &issue(&w, 2).events;
    let status = events
        .iter()
        .find(|e| e.kind == model::IssueEventKind::Status)
        .expect("a status event");
    assert_eq!(status.from.as_deref(), Some("Todo"));
    assert_eq!(status.to.as_deref(), Some("Done"));
    assert_eq!(status.actor, w.store.me);
    assert_eq!(status.day, today);
    let assigned = events
        .iter()
        .find(|e| e.kind == model::IssueEventKind::Assigned)
        .expect("an assignment event");
    assert_eq!(assigned.to.as_deref(), Some("Sam Rivera"));
    // an edit that changes nothing adds nothing
    let before = events.len();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "status": "Done" } }),
    );
    assert_eq!(issue(&w, 2).events.len(), before);
}

#[test]
fn a_comment_notifies_subscribers_and_mentions() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribers", "number": 2, "subscribers": ["Avery Quinn", "Sam Rivera"] }),
    );
    let me = w.store.me.clone();
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 2, "body": "Have a look @jo" }),
    );
    // Sam follows the issue: one comment notification, addressed to Sam.
    // The sample workspace already holds one comment notification, so the
    // newest is the one this test made.
    let comment = w
        .store
        .notifications
        .iter()
        .rev()
        .find(|n| n.kind == model::NotificationKind::Comment)
        .expect("a comment notification");
    assert_eq!(comment.to, "Sam Rivera");
    assert_eq!(comment.actor, me);
    assert_eq!(comment.body, "Have a look @jo");
    // Jo was mentioned.
    let mention = w
        .store
        .notifications
        .iter()
        .find(|n| n.kind == model::NotificationKind::Mention)
        .expect("a mention notification");
    assert_eq!(mention.to, "Jo Okafor");
    // The author is never told about their own comment.
    assert!(
        w.store.notifications.iter().all(|n| n.to != me),
        "nothing addressed to the author"
    );
}

#[test]
fn assigning_and_changing_status_notify_the_right_people() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribers", "number": 2, "subscribers": ["Sam Rivera"] }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "assignee": "Jo Okafor" } }),
    );
    let assigned = w
        .store
        .notifications
        .iter()
        .find(|n| n.kind == model::NotificationKind::Assigned)
        .expect("an assignment notification");
    assert_eq!(assigned.to, "Jo Okafor");
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "status": "InReview" } }),
    );
    let status = w
        .store
        .notifications
        .iter()
        .find(|n| n.kind == model::NotificationKind::StatusChange)
        .expect("a status notification");
    assert_eq!(status.to, "Sam Rivera");
    assert_eq!(status.body, "from Todo to In Review");
}

#[test]
fn a_comment_can_carry_an_attachment() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "AddComment",
            "number": 2,
            "body": "The outline is attached",
            "attachment": { "name": "outline.svg", "size": 2048 }
        }),
    );
    let comment = issue(&w, 2).comments.last().expect("the comment");
    let attachment = comment.attachment.as_ref().expect("the attachment");
    assert_eq!(attachment.name, "outline.svg");
    assert_eq!(attachment.size, 2048);
}

#[test]
fn subscribers_are_set_as_a_list() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribers", "number": 2, "subscribers": ["Jo Okafor", "Avery Quinn"] }),
    );
    assert_eq!(
        issue(&w, 2).subscribers,
        vec!["Jo Okafor".to_string(), "Avery Quinn".to_string()]
    );
}

#[test]
fn a_parent_that_would_make_a_loop_is_refused() {
    let mut w = ws();
    // 1 is the parent of 2, so 2 cannot become 1's parent, and 1 cannot
    // become its own parent.
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 1, "patch": { "parent": 2 } }),
    );
    assert_eq!(
        issue(&w, 1).parent,
        None,
        "a descendant cannot become the parent"
    );
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 1, "patch": { "parent": 1 } }),
    );
    assert_eq!(
        issue(&w, 1).parent,
        None,
        "an issue cannot be its own parent"
    );
    // a parent that makes no loop is taken
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 3, "patch": { "parent": 5 } }),
    );
    assert_eq!(issue(&w, 3).parent, Some(5));
    // and one that is not there at all is not
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 4, "patch": { "parent": 9999 } }),
    );
    assert_eq!(
        issue(&w, 4).parent,
        Some(1),
        "a missing issue cannot become the parent"
    );
    // and the tree walks still answer
    assert_eq!(w.store.child_count(1), 3, "2, 4 and 22 still sit under 1");
    assert_eq!(w.store.child_count(5), 3, "6, 7 and 3 sit under 5");
}

#[test]
fn a_sub_issue_needs_a_parent_that_is_there() {
    let mut w = ws();
    let next = w.store.next_number;
    run(
        &mut w,
        json!({
            "type": "CreateIssue",
            "title": "Under nothing",
            "project": "Docs",
            "team": "Design",
            "status": "Todo",
            "priority": "None",
            "parent": 9999
        }),
    );
    assert_eq!(issue(&w, next).parent, None);
    run(
        &mut w,
        json!({
            "type": "CreateIssue",
            "title": "Under 5",
            "project": "Docs",
            "team": "Design",
            "status": "Todo",
            "priority": "None",
            "parent": 5
        }),
    );
    assert_eq!(issue(&w, next + 1).parent, Some(5));
}

#[test]
fn add_comment_appends_a_comment_by_the_current_person() {
    let mut w = ws();
    let today = model::today_days();
    let me = w.store.me.clone();
    let before = issue(&w, 3).comments.len();
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 3, "body": "Looks good to me" }),
    );
    let i = issue(&w, 3);
    assert_eq!(i.comments.len(), before + 1);
    let last = i.comments.last().unwrap();
    assert_eq!(last.author, me);
    assert_eq!(last.body, "Looks good to me");
    assert_eq!(last.day, today);
    assert_eq!(i.updated, today);
}

#[test]
fn set_issue_subscribed_adds_and_removes_the_current_person() {
    let mut w = ws();
    let me = w.store.me.clone();
    assert!(issue(&w, 2).subscribers.contains(&me));
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribed", "number": 2, "subscribed": false }),
    );
    assert!(!issue(&w, 2).subscribers.contains(&me));
    // twice, so a repeated subscribe cannot leave two copies behind
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribed", "number": 2, "subscribed": true }),
    );
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribed", "number": 2, "subscribed": true }),
    );
    assert_eq!(
        issue(&w, 2)
            .subscribers
            .iter()
            .filter(|s| **s == me)
            .count(),
        1
    );
}

#[test]
fn set_issue_favourite_stars_and_unstars() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetIssueFavourite", "number": 4, "favourite": true }),
    );
    assert_eq!(w.store.favourites, vec![4]);
    run(
        &mut w,
        json!({ "type": "SetIssueFavourite", "number": 4, "favourite": false }),
    );
    assert!(w.store.favourites.is_empty());
    // an issue that is not there cannot be starred
    run(
        &mut w,
        json!({ "type": "SetIssueFavourite", "number": 9999, "favourite": true }),
    );
    assert!(w.store.favourites.is_empty());
}

#[test]
fn update_project_changes_the_properties_the_patch_names() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "UpdateProject",
            "name": "Export pipeline",
            "patch": {
                "description": "Ship the export",
                "status": "Completed",
                "health": "AtRisk",
                "priority": "Urgent",
                "lead": null,
                "start": 20800,
                "target": null,
                "members": ["Sam Rivera"],
                "archived": true
            }
        }),
    );
    let p = project(&w, "Export pipeline");
    assert_eq!(p.description, "Ship the export");
    assert_eq!(p.status, "Completed");
    assert_eq!(p.health, Some(ProjectHealth::AtRisk));
    assert_eq!(p.priority, Priority::Urgent);
    assert_eq!(p.lead, None);
    assert_eq!(p.start, Some(20800));
    assert_eq!(p.target, None);
    assert_eq!(p.members, vec!["Sam Rivera".to_string()]);
    assert!(p.archived);
}

#[test]
fn update_project_renames_it_and_moves_what_belongs_to_it() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "project": "Docs" } }),
    );
    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "Docs work",
            "view": { "name": "Docs work", "filter_label": null, "filter_status": [], "project": "Docs", "mine": false }
        }),
    );
    w.store.milestones.push(model::Milestone {
        name: "Handbook draft".into(),
        project: "Docs".into(),
        target: None,
    });
    run(
        &mut w,
        json!({ "type": "UpdateProject", "name": "Docs", "patch": { "name": "Handbook" } }),
    );
    assert!(w.store.project("Docs").is_none());
    assert!(w.store.project("Handbook").is_some());
    assert_eq!(issue(&w, 2).project, "Handbook");
    let view = w
        .store
        .views
        .iter()
        .find(|v| v.name == "Docs work")
        .unwrap();
    assert_eq!(view.project.as_deref(), Some("Handbook"));
    let milestone = w
        .store
        .milestones
        .iter()
        .find(|m| m.name == "Handbook draft")
        .unwrap();
    assert_eq!(
        milestone.project, "Handbook",
        "a milestone follows its project"
    );
}

#[test]
fn add_project_update_appends_an_update() {
    let mut w = ws();
    let me = w.store.me.clone();
    let today = model::today_days();
    let before = project(&w, "Font preview").updates.len();
    run(
        &mut w,
        json!({
            "type": "AddProjectUpdate",
            "project": "Font preview",
            "body": "Preview is drawing at every size",
            "via": "Weekly"
        }),
    );
    let p = project(&w, "Font preview");
    assert_eq!(p.updates.len(), before + 1);
    let last = p.updates.last().unwrap();
    assert_eq!(last.author, me);
    assert_eq!(last.body, "Preview is drawing at every size");
    assert_eq!(last.day, today);
    assert_eq!(last.via.as_deref(), Some("Weekly"));
}

#[test]
fn add_project_resource_adds_one_and_refuses_a_repeat() {
    let mut w = ws();
    let before = project(&w, "Font preview").resources.len();
    run(
        &mut w,
        json!({
            "type": "AddProjectResource",
            "project": "Font preview",
            "label": "  Spec sheet  ",
            "url": "  https://example.com/board  "
        }),
    );
    let p = project(&w, "Font preview");
    assert_eq!(p.resources.len(), before + 1);
    let added = p.resources.last().unwrap();
    assert_eq!(added.label, "Spec sheet", "the label is trimmed");
    assert_eq!(added.url, "https://example.com/board");

    run(
        &mut w,
        json!({ "type": "AddProjectResource", "project": "Font preview", "label": "Spec sheet", "url": "" }),
    );
    assert_eq!(project(&w, "Font preview").resources.len(), before + 1);

    run(
        &mut w,
        json!({ "type": "AddProjectResource", "project": "Font preview", "label": "   ", "url": "" }),
    );
    assert_eq!(
        project(&w, "Font preview").resources.len(),
        before + 1,
        "an empty label adds nothing"
    );
}

#[test]
fn remove_project_resource_drops_it() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "AddProjectResource", "project": "Docs", "label": "Spec", "url": "https://example.com" }),
    );
    run(
        &mut w,
        json!({ "type": "RemoveProjectResource", "project": "Docs", "label": "Spec" }),
    );
    assert!(project(&w, "Docs").resources.is_empty());
}

#[test]
fn create_project_fills_in_its_details_and_keeps_keys_unique() {
    let mut w = ws();
    let me = w.store.me.clone();
    let today = model::today_days();
    run(
        &mut w,
        json!({
            "type": "CreateProject",
            "name": "Website refresh",
            "key": "WEB",
            "team": "Design",
            "description": "A new site",
            "lead": "Sam Rivera",
            "start": 20800,
            "target": 20900
        }),
    );
    let p = project(&w, "Website refresh");
    assert_eq!(p.key, "WEB");
    assert_eq!(p.team, "Design");
    assert_eq!(p.description, "A new site");
    assert_eq!(p.lead.as_deref(), Some("Sam Rivera"));
    assert_eq!(p.start, Some(20800));
    assert_eq!(p.target, Some(20900));
    assert_eq!(p.status, "Planned");
    assert!(!p.archived);
    assert_eq!(
        p.members,
        vec![me.clone()],
        "the person who made it is on it"
    );

    // a key already in use is made unique rather than reused
    run(
        &mut w,
        json!({ "type": "CreateProject", "name": "Second site", "key": "WEB", "team": "Design" }),
    );
    assert_eq!(project(&w, "Second site").key, "WE2");

    // and a name already in use is refused
    run(
        &mut w,
        json!({ "type": "CreateProject", "name": "Website refresh", "key": "XXX", "team": "Design" }),
    );
    assert_eq!(
        w.store
            .projects
            .iter()
            .filter(|p| p.name == "Website refresh")
            .count(),
        1
    );

    // a project made with nothing but a name still gets dates and a lead
    run(
        &mut w,
        json!({ "type": "CreateProject", "name": "Bare", "key": "", "team": "Design" }),
    );
    let bare = project(&w, "Bare");
    assert_eq!(bare.key, "BAR", "the key is taken from the name");
    assert_eq!(bare.lead.as_deref(), Some(me.as_str()));
    assert_eq!(bare.start, Some(today));
    assert_eq!(bare.target, Some(today + 30));
}

#[test]
fn delete_project_moves_its_issues_to_another_project() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "project": "Docs", "milestone": "Docs beta" } }),
    );
    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "Docs work",
            "view": { "name": "Docs work", "filter_label": null, "filter_status": [], "project": "Docs", "mine": false }
        }),
    );
    w.store.milestones.push(model::Milestone {
        name: "Docs beta".into(),
        project: "Docs".into(),
        target: None,
    });
    run(&mut w, json!({ "type": "DeleteProject", "name": "Docs" }));
    assert!(w.store.project("Docs").is_none());
    assert_ne!(issue(&w, 2).project, "Docs", "the issue is not orphaned");
    assert!(w.store.project(&issue(&w, 2).project).is_some());
    assert!(
        !w.store
            .views
            .iter()
            .any(|v| v.project.as_deref() == Some("Docs")),
        "a view pinned to a deleted project goes with it"
    );
    assert!(
        !w.store.milestones.iter().any(|m| m.project == "Docs"),
        "a milestone of a deleted project goes with it"
    );
    assert_eq!(
        issue(&w, 2).milestone,
        None,
        "an issue cannot name a milestone that is gone"
    );
}

#[test]
fn add_label_keeps_its_colour_description_and_group() {
    let mut w = ws();
    let today = model::today_days();
    run(
        &mut w,
        json!({
            "type": "AddLabel",
            "name": "Motion",
            "rgb": [10, 20, 30],
            "description": "Anything that moves",
            "group": "Craft"
        }),
    );
    let l = w.store.label("Motion").expect("the label is there");
    assert_eq!(l.rgb, (10, 20, 30));
    assert_eq!(l.description, "Anything that moves");
    assert_eq!(l.group.as_deref(), Some("Craft"));
    assert_eq!(l.created, today);

    run(
        &mut w,
        json!({ "type": "AddLabel", "name": "Motion", "rgb": [1, 2, 3] }),
    );
    assert_eq!(
        w.store.labels.iter().filter(|l| l.name == "Motion").count(),
        1,
        "a name already in use is refused"
    );
}

#[test]
fn update_label_renames_it_everywhere_it_is_used() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "Bugs",
            "view": { "name": "Bugs", "filter_label": "Bug", "filter_status": [], "project": null, "mine": false }
        }),
    );
    run(
        &mut w,
        json!({
            "type": "UpdateLabel",
            "name": "Bug",
            "patch": { "name": "Defect", "description": "Something broken", "group": "Craft", "rgb": [9, 8, 7] }
        }),
    );
    assert!(w.store.label("Bug").is_none());
    let l = w.store.label("Defect").expect("the label was renamed");
    assert_eq!(l.description, "Something broken");
    assert_eq!(l.group.as_deref(), Some("Craft"));
    assert_eq!(l.rgb, (9, 8, 7));
    assert!(
        w.store
            .issues
            .iter()
            .all(|i| !i.labels.iter().any(|n| n == "Bug")),
        "no issue still carries the old name"
    );
    assert!(
        w.store
            .issues
            .iter()
            .any(|i| i.labels.iter().any(|n| n == "Defect")),
        "the issues that carried it carry the new name"
    );
    let view = w.store.views.iter().find(|v| v.name == "Bugs").unwrap();
    assert_eq!(view.filter_label.as_deref(), Some("Defect"));
}

#[test]
fn add_label_group_creates_the_group_once() {
    let mut w = ws();
    run(&mut w, json!({ "type": "AddLabelGroup", "name": "Craft" }));
    run(&mut w, json!({ "type": "AddLabelGroup", "name": "Craft" }));
    run(&mut w, json!({ "type": "AddLabelGroup", "name": "   " }));
    assert_eq!(w.store.label_groups, vec!["Craft".to_string()]);
}

#[test]
fn remove_label_group_empties_the_labels_that_were_in_it() {
    let mut w = ws();
    run(&mut w, json!({ "type": "AddLabelGroup", "name": "Craft" }));
    run(
        &mut w,
        json!({ "type": "UpdateLabel", "name": "Design", "patch": { "group": "Craft" } }),
    );
    assert_eq!(
        w.store.label("Design").unwrap().group.as_deref(),
        Some("Craft")
    );
    run(
        &mut w,
        json!({ "type": "RemoveLabelGroup", "name": "Craft" }),
    );
    assert!(w.store.label_groups.is_empty());
    assert_eq!(w.store.label("Design").unwrap().group, None);
}

#[test]
fn delete_label_takes_it_off_issues_and_views() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "Bugs",
            "view": { "name": "Bugs", "filter_label": "Bug", "filter_status": [], "project": null, "mine": false }
        }),
    );
    assert!(w
        .store
        .issues
        .iter()
        .any(|i| i.labels.iter().any(|l| l == "Bug")));
    run(&mut w, json!({ "type": "DeleteLabel", "name": "Bug" }));
    assert!(w.store.label("Bug").is_none());
    assert!(w
        .store
        .issues
        .iter()
        .all(|i| !i.labels.iter().any(|l| l == "Bug")));
    let view = w.store.views.iter().find(|v| v.name == "Bugs").unwrap();
    assert_eq!(
        view.filter_label, None,
        "a view cannot filter on a label that is gone"
    );
}

#[test]
fn create_view_adds_it_and_refuses_a_repeat() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "  My bugs  ",
            "view": { "name": "ignored", "filter_label": "Bug", "filter_status": ["Todo"], "project": null, "mine": true }
        }),
    );
    assert_eq!(w.store.views.len(), 1);
    let v = &w.store.views[0];
    assert_eq!(v.name, "My bugs", "the name the window sent wins, trimmed");
    assert_eq!(v.filter_label.as_deref(), Some("Bug"));
    assert_eq!(v.filter_status, vec!["Todo".to_string()]);
    assert!(v.mine);

    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "My bugs",
            "view": { "name": "My bugs", "filter_label": null, "filter_status": [], "project": null, "mine": false }
        }),
    );
    assert_eq!(w.store.views.len(), 1, "a name already in use is refused");
}

#[test]
fn delete_view_removes_it() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "CreateView",
            "name": "My bugs",
            "view": { "name": "My bugs", "filter_label": null, "filter_status": [], "project": null, "mine": false }
        }),
    );
    run(&mut w, json!({ "type": "DeleteView", "name": "My bugs" }));
    assert!(w.store.views.is_empty());
}

#[test]
fn rename_view_renames_it_and_refuses_a_name_in_use() {
    let mut w = ws();
    for name in ["First", "Second"] {
        run(
            &mut w,
            json!({
                "type": "CreateView",
                "name": name,
                "view": { "name": name, "filter_label": null, "filter_status": [], "project": null, "mine": false }
            }),
        );
    }
    run(
        &mut w,
        json!({ "type": "RenameView", "name": "First", "new_name": "  Renamed  " }),
    );
    assert!(w.store.views.iter().any(|v| v.name == "Renamed"));
    run(
        &mut w,
        json!({ "type": "RenameView", "name": "Renamed", "new_name": "Second" }),
    );
    assert!(w.store.views.iter().any(|v| v.name == "Renamed"));
    run(
        &mut w,
        json!({ "type": "RenameView", "name": "Renamed", "new_name": "   " }),
    );
    assert!(w.store.views.iter().any(|v| v.name == "Renamed"));
}

#[test]
fn create_cycle_adds_it_once() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateCycle", "name": "Sprint 1", "start": 20800, "end": 20814 }),
    );
    let c = w.store.cycle("Sprint 1").expect("the cycle is there");
    assert_eq!(c.start, 20800);
    assert_eq!(c.end, 20814);
    assert!(!c.closed);
    run(
        &mut w,
        json!({ "type": "CreateCycle", "name": "Sprint 1", "start": 1, "end": 2 }),
    );
    assert_eq!(w.store.cycles.len(), 1);
    assert_eq!(w.store.cycle("Sprint 1").unwrap().start, 20800);
}

#[test]
fn delete_cycle_takes_it_off_the_issues_that_were_in_it() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateCycle", "name": "Sprint 1", "start": 20800, "end": 20814 }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "cycle": "Sprint 1" } }),
    );
    assert_eq!(issue(&w, 2).cycle.as_deref(), Some("Sprint 1"));
    run(&mut w, json!({ "type": "DeleteCycle", "name": "Sprint 1" }));
    assert!(w.store.cycles.is_empty());
    assert_eq!(issue(&w, 2).cycle, None);
}

#[test]
fn set_notification_read_marks_one_as_read() {
    let mut w = ws();
    w.store.notifications = vec![
        Notification {
            id: 1,
            kind: NotificationKind::Comment,
            issue: 2,
            actor: "Sam Rivera".into(),
            body: "A comment".into(),
            day: 20800,
            to: "Avery Quinn".into(),
            read: false,
            archived: false,

            snoozed_until: None,
        },
        Notification {
            id: 2,
            kind: NotificationKind::Mention,
            issue: 3,
            actor: "Jo Okafor".into(),
            body: "A mention".into(),
            day: 20801,
            to: "Avery Quinn".into(),
            read: false,
            archived: false,

            snoozed_until: None,
        },
    ];
    run(&mut w, json!({ "type": "SetNotificationRead", "id": 2 }));
    assert!(!w.store.notifications[0].read);
    assert!(w.store.notifications[1].read);
}

#[test]
fn mark_notifications_read_marks_them_all_and_stamps_the_inbox() {
    let mut w = ws();
    w.store.notifications = vec![
        Notification {
            id: 1,
            kind: NotificationKind::Assigned,
            issue: 2,
            actor: "Sam Rivera".into(),
            body: "Assigned to you".into(),
            day: 20800,
            to: "Avery Quinn".into(),
            read: false,
            archived: false,

            snoozed_until: None,
        },
        Notification {
            id: 2,
            kind: NotificationKind::StatusChange,
            issue: 3,
            actor: "Jo Okafor".into(),
            body: "Moved to In Review".into(),
            day: 20801,
            to: "Avery Quinn".into(),
            read: false,
            archived: false,

            snoozed_until: None,
        },
    ];
    run(&mut w, json!({ "type": "MarkNotificationsRead" }));
    assert!(w.store.notifications.iter().all(|n| n.read));
    assert_eq!(w.store.inbox_seen, model::today_days());
}

#[test]
fn set_ui_changes_the_window_and_not_the_workspace() {
    let mut w = ws();
    let issues = w.store.issues.len();
    run(
        &mut w,
        json!({
            "type": "SetUi",
            "patch": {
                "sidebarOpen": false,
                "railOpen": false,
                "viewsTab": "projects",
                "foldedSubIssues": [1, 2],
                "active": 0,
                "display": { "issues:Design:all": { "layout": "board", "group": "Priority" } }
            }
        }),
    );
    assert!(!w.ui.sidebar_open);
    assert!(!w.ui.rail_open);
    assert_eq!(w.ui.views_tab, "projects");
    assert_eq!(w.ui.folded_sub_issues, vec![1, 2]);
    let d =
        w.ui.display
            .get("issues:Design:all")
            .expect("the view's options");
    assert_eq!(d.layout.as_deref(), Some("board"));
    assert_eq!(d.group.as_deref(), Some("Priority"));
    assert_eq!(d.order, None, "only what was set is stored");
    assert_eq!(w.store.issues.len(), issues, "the workspace is untouched");

    // a patch that names one field leaves the rest alone
    run(
        &mut w,
        json!({ "type": "SetUi", "patch": { "railOpen": true } }),
    );
    assert!(w.ui.rail_open);
    assert!(!w.ui.sidebar_open);
    assert_eq!(w.ui.views_tab, "projects");
}

#[test]
fn a_command_the_core_does_not_know_is_refused() {
    let unknown = serde_json::from_value::<Command>(json!({ "type": "Teleport", "number": 1 }));
    assert!(
        unknown.is_err(),
        "an unknown command is an error, not a crash"
    );
    let missing = serde_json::from_value::<Command>(json!({ "type": "DeleteIssue" }));
    assert!(missing.is_err(), "so is one missing what it needs");
}

#[test]
fn a_cycle_written_by_the_window_reads_back_the_same() {
    // The cycle type is part of the store the window is sent, so the window's
    // own view of it has to survive a save.
    let mut w = ws();
    w.store.cycles.push(Cycle {
        name: "Sprint 2".into(),
        start: 20815,
        end: 20829,
        closed: true,
    });
    let text = serde_json::to_string(&w.store).unwrap();
    let back: model::Store = serde_json::from_str(&text).unwrap();
    assert_eq!(back.cycles[0].name, "Sprint 2");
    assert!(back.cycles[0].closed);
}

#[test]
fn update_issues_applies_one_patch_to_a_picked_set() {
    let mut w = ws();
    let today = model::today_days();
    run(
        &mut w,
        json!({
            "type": "UpdateIssues",
            "numbers": [2, 3, 4, 9999],
            "patch": { "status": "Done", "priority": "Urgent" }
        }),
    );
    for n in [2, 3, 4] {
        let i = issue(&w, n);
        assert_eq!(i.status, "Done", "{} took the status", n);
        assert_eq!(i.priority, Priority::Urgent, "{} took the priority", n);
        assert_eq!(i.status_since, today, "{} restarted its status clock", n);
    }
    assert!(
        w.store.issue_index(9999).is_none(),
        "a number that is not there is ignored"
    );
}

#[test]
fn update_issues_can_add_a_label_without_losing_the_others() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "UpdateIssues",
            "numbers": [2, 3],
            "patch": {},
            "labels_add": ["Testing"]
        }),
    );
    assert!(issue(&w, 2).labels.contains(&"Testing".to_string()));
    assert!(
        issue(&w, 2).labels.contains(&"Feature".to_string()),
        "its own label stays"
    );
    assert!(issue(&w, 3).labels.contains(&"Testing".to_string()));
    assert!(issue(&w, 3).labels.contains(&"Bug".to_string()));
    // and the same label twice does not pile up
    run(
        &mut w,
        json!({ "type": "UpdateIssues", "numbers": [2], "patch": {}, "labels_add": ["Testing"] }),
    );
    assert_eq!(
        issue(&w, 2)
            .labels
            .iter()
            .filter(|l| *l == "Testing")
            .count(),
        1
    );
}

#[test]
fn a_bulk_parent_is_judged_for_each_issue_separately() {
    let mut w = ws();
    // 1 is the parent of 2, so 2 refuses 1 as its parent while 4 accepts it.
    run(
        &mut w,
        json!({ "type": "UpdateIssues", "numbers": [2, 4], "patch": { "parent": 1 } }),
    );
    assert_eq!(
        issue(&w, 2).parent,
        Some(1),
        "2 keeps its parent: 1 is already its parent"
    );
    assert_eq!(issue(&w, 4).parent, Some(1), "4 takes the parent 1");
    // and a parent that would loop for one issue is still taken by the other
    run(
        &mut w,
        json!({ "type": "UpdateIssues", "numbers": [1, 5], "patch": { "parent": 2 } }),
    );
    assert_eq!(
        issue(&w, 1).parent,
        None,
        "1 cannot sit under its own sub-issue"
    );
    assert_eq!(issue(&w, 5).parent, Some(2), "5 takes it");
}

#[test]
fn a_mention_ends_at_a_word_boundary() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribers", "number": 2, "subscribers": [] }),
    );
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 2, "body": "mail x@johnson.com about it" }),
    );
    assert!(
        !w.store
            .notifications
            .iter()
            .any(|n| n.kind == model::NotificationKind::Mention),
        "x@johnson.com is not a mention of jo"
    );
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 2, "body": "@jo can you look?" }),
    );
    assert!(w
        .store
        .notifications
        .iter()
        .any(|n| n.kind == model::NotificationKind::Mention && n.to == "Jo Okafor"));
    // a full name works too
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 2, "body": "@Sam Rivera please review" }),
    );
    assert!(
        w.store
            .notifications
            .iter()
            .filter(|n| n.kind == model::NotificationKind::Mention && n.to == "Sam Rivera")
            .count()
            >= 1
    );
}

#[test]
fn only_a_new_description_mention_notifies() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "description": "Ask @jo first" } }),
    );
    let first = w
        .store
        .notifications
        .iter()
        .filter(|n| n.kind == model::NotificationKind::Mention)
        .count();
    assert_eq!(first, 1, "the first mention is news");
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "description": "Ask @jo first, then ship" } }),
    );
    let second = w
        .store
        .notifications
        .iter()
        .filter(|n| n.kind == model::NotificationKind::Mention)
        .count();
    assert_eq!(
        second, first,
        "editing around an existing mention is not news"
    );
}

#[test]
fn a_bulk_edit_records_events_and_tells_subscribers() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetIssueSubscribers", "number": 2, "subscribers": ["Sam Rivera"] }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateIssues", "numbers": [2, 3], "patch": { "status": "Done" } }),
    );
    for n in [2, 3] {
        assert!(
            issue(&w, n)
                .events
                .iter()
                .any(|e| e.kind == model::IssueEventKind::Status && e.to.as_deref() == Some("Done")),
            "{} recorded the change",
            n
        );
    }
    assert!(
        w.store
            .notifications
            .iter()
            .any(|n| n.kind == model::NotificationKind::StatusChange && n.to == "Sam Rivera"),
        "the subscriber was told"
    );
}

#[test]
fn a_deleted_issue_cannot_be_starred() {
    let mut w = ws();
    run(&mut w, json!({ "type": "DeleteIssue", "number": 3 }));
    run(
        &mut w,
        json!({ "type": "SetIssueFavourite", "number": 3, "favourite": true }),
    );
    assert!(!w.store.favourites.contains(&3));
}

#[test]
fn a_team_is_added_once_and_keeps_its_key_unique() {
    let mut w = ws();
    let before = w.store.teams.len();
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "Platform", "key": "PLT" }),
    );
    assert_eq!(w.store.teams.len(), before + 1);
    let team = w.store.teams.last().expect("the new team");
    assert_eq!(team.name, "Platform");
    assert_eq!(team.key, "PLT");
    // the same name or key is refused
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "Platform", "key": "XXX" }),
    );
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "Other", "key": "PLT" }),
    );
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "   ", "key": "ZZZ" }),
    );
    assert_eq!(w.store.teams.len(), before + 1);
}

#[test]
fn a_team_needs_a_name_and_a_key() {
    let mut w = ws();
    let before = w.store.teams.len();
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "  ", "key": "AAA" }),
    );
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "Blank key", "key": "  " }),
    );
    assert_eq!(
        w.store.teams.len(),
        before,
        "a blank name or key adds nothing"
    );
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "  Spaced  ", "key": " spc " }),
    );
    let team = w.store.teams.last().expect("the trimmed team");
    assert_eq!(team.name, "Spaced");
    assert_eq!(team.key, "SPC");
    assert_eq!(team.rgb, (124, 108, 255), "the default colour");
}

#[test]
fn a_relation_is_written_on_both_issues() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "AddRelation", "number": 2, "kind": "Blocks", "other": 5 }),
    );
    assert!(issue(&w, 2)
        .relations
        .iter()
        .any(|r| r.kind == model::RelationKind::Blocks && r.other == 5));
    assert!(issue(&w, 5)
        .relations
        .iter()
        .any(|r| r.kind == model::RelationKind::BlockedBy && r.other == 2));
    // adding it twice changes nothing
    run(
        &mut w,
        json!({ "type": "AddRelation", "number": 2, "kind": "Blocks", "other": 5 }),
    );
    assert_eq!(
        issue(&w, 2)
            .relations
            .iter()
            .filter(|r| r.other == 5)
            .count(),
        1
    );
    // and removing it clears both sides
    run(
        &mut w,
        json!({ "type": "RemoveRelation", "number": 2, "kind": "Blocks", "other": 5 }),
    );
    assert!(!issue(&w, 2).relations.iter().any(|r| r.other == 5));
    assert!(!issue(&w, 5).relations.iter().any(|r| r.other == 2));
}

#[test]
fn a_relation_needs_two_real_issues() {
    let mut w = ws();
    let before = issue(&w, 2).relations.len();
    run(
        &mut w,
        json!({ "type": "AddRelation", "number": 2, "kind": "Related", "other": 2 }),
    );
    assert_eq!(
        issue(&w, 2).relations.len(),
        before,
        "an issue cannot relate to itself"
    );
    run(
        &mut w,
        json!({ "type": "AddRelation", "number": 2, "kind": "Related", "other": 9999 }),
    );
    assert_eq!(
        issue(&w, 2).relations.len(),
        before,
        "the other issue has to exist"
    );
}

#[test]
fn a_duplicate_is_closed_when_it_is_marked_as_one() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "AddRelation", "number": 3, "kind": "DuplicateOf", "other": 2 }),
    );
    assert_eq!(issue(&w, 3).status, "Duplicate");
    assert!(issue(&w, 3)
        .relations
        .iter()
        .any(|r| r.kind == model::RelationKind::DuplicateOf && r.other == 2));
    assert!(
        issue(&w, 3).events.iter().any(
            |e| e.kind == model::IssueEventKind::Status && e.to.as_deref() == Some("Duplicate")
        ),
        "closing it is on the activity line"
    );
}

#[test]
fn a_link_is_added_once_and_removed_by_label() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "AddIssueLink",
            "number": 2,
            "link": { "kind": "PullRequest", "label": "  #42  ", "url": "  https://example.com/pr/42  ", "state": "Open" }
        }),
    );
    let link = issue(&w, 2).links.last().expect("the link");
    assert_eq!(link.label, "#42");
    assert_eq!(link.url, "https://example.com/pr/42");
    assert_eq!(link.kind, model::LinkKind::PullRequest);
    assert_eq!(link.state, Some(model::LinkState::Open));
    run(
        &mut w,
        json!({ "type": "AddIssueLink", "number": 2, "link": { "kind": "Url", "label": "#42", "url": "https://example.com/other" } }),
    );
    assert_eq!(
        issue(&w, 2)
            .links
            .iter()
            .filter(|l| l.label == "#42")
            .count(),
        1,
        "a label already used is refused"
    );
    run(
        &mut w,
        json!({ "type": "RemoveIssueLink", "number": 2, "label": "#42" }),
    );
    assert!(!issue(&w, 2).links.iter().any(|l| l.label == "#42"));
}

#[test]
fn a_milestone_can_be_created_changed_and_deleted() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateMilestone", "project": "Font preview", "name": "  Launch  ", "target": 20900 }),
    );
    let m = w
        .store
        .milestones
        .iter()
        .find(|m| m.name == "Launch")
        .expect("the milestone");
    assert_eq!(m.project, "Font preview");
    assert_eq!(m.target, Some(20900));
    // a duplicate name in the same project is refused
    run(
        &mut w,
        json!({ "type": "CreateMilestone", "project": "Font preview", "name": "Launch", "target": 1 }),
    );
    assert_eq!(
        w.store
            .milestones
            .iter()
            .filter(|m| m.name == "Launch")
            .count(),
        1
    );
    // changing the target re-dates it
    run(
        &mut w,
        json!({ "type": "UpdateMilestone", "project": "Font preview", "name": "Launch", "target": 21000 }),
    );
    assert_eq!(
        w.store
            .milestones
            .iter()
            .find(|m| m.name == "Launch")
            .unwrap()
            .target,
        Some(21000)
    );
    // an issue in it loses the name when it is deleted
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "milestone": "Launch" } }),
    );
    run(
        &mut w,
        json!({ "type": "DeleteMilestone", "project": "Font preview", "name": "Launch" }),
    );
    assert!(!w.store.milestones.iter().any(|m| m.name == "Launch"));
    assert_eq!(issue(&w, 2).milestone, None);
}

#[test]
fn a_merged_pull_request_closes_the_issue() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "status": "Todo" } }),
    );
    run(
        &mut w,
        json!({ "type": "AddIssueLink", "number": 2, "link": { "kind": "PullRequest", "label": "#9", "url": "https://example.com/pr/9", "state": "Merged" } }),
    );
    assert_eq!(issue(&w, 2).status, "Done");
    assert!(issue(&w, 2)
        .events
        .iter()
        .any(|e| e.kind == model::IssueEventKind::Status && e.to.as_deref() == Some("Done")));

    // An issue that was already canceled is left where it is.
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 3, "patch": { "status": "Canceled" } }),
    );
    run(
        &mut w,
        json!({ "type": "AddIssueLink", "number": 3, "link": { "kind": "PullRequest", "label": "#10", "url": "https://example.com/pr/10", "state": "Merged" } }),
    );
    assert_eq!(issue(&w, 3).status, "Canceled");
}

#[test]
fn a_views_filters_can_be_saved_back_and_copied() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateView", "name": "Mine", "view": { "name": "Mine", "filter_label": null, "filter_status": ["Todo"], "project": null, "mine": true } }),
    );
    // Saving new filters back keeps the name and replaces the rest.
    run(
        &mut w,
        json!({
            "type": "UpdateView",
            "name": "Mine",
            "view": {
                "name": "ignored",
                "filter_label": "Bug",
                "filter_status": ["InProgress"],
                "project": "Docs",
                "mine": false,
                "filter_assignee": "Sam Rivera",
                "filter_text": "glyph"
            }
        }),
    );
    let view = w
        .store
        .views
        .iter()
        .find(|v| v.name == "Mine")
        .expect("the view");
    assert_eq!(view.name, "Mine");
    assert_eq!(view.filter_label.as_deref(), Some("Bug"));
    assert_eq!(view.filter_status, vec!["InProgress".to_string()]);
    assert_eq!(view.project.as_deref(), Some("Docs"));
    assert_eq!(view.filter_assignee.as_deref(), Some("Sam Rivera"));
    assert_eq!(view.filter_text, "glyph");

    // A copy takes a name of its own, then counts up.
    run(&mut w, json!({ "type": "DuplicateView", "name": "Mine" }));
    assert!(w.store.views.iter().any(|v| v.name == "Copy of Mine"));
    run(&mut w, json!({ "type": "DuplicateView", "name": "Mine" }));
    assert!(w.store.views.iter().any(|v| v.name == "Copy of Mine 2"));
}

#[test]
fn projects_and_views_can_be_starred() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetProjectFavourite", "name": "Font preview", "favourite": true }),
    );
    run(
        &mut w,
        json!({ "type": "SetViewFavourite", "name": "Mine", "favourite": true }),
    );
    assert!(w
        .store
        .favourite_projects
        .iter()
        .any(|p| p == "Font preview"));
    assert!(w.store.favourite_views.iter().any(|v| v == "Mine"));
    // Starring twice leaves one entry; unstarring removes it.
    run(
        &mut w,
        json!({ "type": "SetProjectFavourite", "name": "Font preview", "favourite": true }),
    );
    assert_eq!(
        w.store
            .favourite_projects
            .iter()
            .filter(|p| *p == "Font preview")
            .count(),
        1
    );
    run(
        &mut w,
        json!({ "type": "SetProjectFavourite", "name": "Font preview", "favourite": false }),
    );
    assert!(!w
        .store
        .favourite_projects
        .iter()
        .any(|p| p == "Font preview"));
}

#[test]
fn a_cycle_can_be_closed_and_reopened() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateCycle", "name": "Sprint 9", "start": 20800, "end": 20814 }),
    );
    run(
        &mut w,
        json!({ "type": "CloseCycle", "name": "Sprint 9", "closed": true }),
    );
    assert!(
        w.store
            .cycles
            .iter()
            .find(|c| c.name == "Sprint 9")
            .unwrap()
            .closed
    );
    run(
        &mut w,
        json!({ "type": "CloseCycle", "name": "Sprint 9", "closed": false }),
    );
    assert!(
        !w.store
            .cycles
            .iter()
            .find(|c| c.name == "Sprint 9")
            .unwrap()
            .closed
    );
}

#[test]
fn the_window_keeps_filters_and_default_views() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "SetUi",
            "patch": {
                "filters": {
                    "issues:Design:all": { "statuses": ["Todo", "InProgress"], "label": "Bug", "assignee": "Sam Rivera", "project": "Docs", "text": "glyph" }
                },
                "defaultView": { "issues": "Mine" }
            }
        }),
    );
    let f = w.ui.filters.get("issues:Design:all").expect("the filter");
    assert_eq!(f.statuses, vec![Status::Todo, Status::InProgress]);
    assert_eq!(f.label.as_deref(), Some("Bug"));
    assert_eq!(f.assignee.as_deref(), Some("Sam Rivera"));
    assert_eq!(f.project.as_deref(), Some("Docs"));
    assert_eq!(f.text, "glyph");
    assert_eq!(
        w.ui.default_view.get("issues").map(String::as_str),
        Some("Mine")
    );
}

#[test]
fn a_renamed_view_keeps_its_star_default_and_filters() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateView", "name": "Mine", "view": { "name": "Mine", "filter_label": null, "filter_status": [], "project": null, "mine": false } }),
    );
    run(
        &mut w,
        json!({ "type": "SetViewFavourite", "name": "Mine", "favourite": true }),
    );
    run(
        &mut w,
        json!({
            "type": "SetUi",
            "patch": {
                "defaultView": { "issues": "Mine" },
                "filters": { "view:Mine": { "text": "glyph" } }
            }
        }),
    );
    run(
        &mut w,
        json!({ "type": "RenameView", "name": "Mine", "new_name": "Ours" }),
    );
    assert!(w.store.favourite_views.iter().any(|v| v == "Ours"));
    assert!(!w.store.favourite_views.iter().any(|v| v == "Mine"));
    assert_eq!(
        w.ui.default_view.get("issues").map(String::as_str),
        Some("Ours")
    );
    assert!(w.ui.filters.contains_key("view:Ours"));
    assert!(!w.ui.filters.contains_key("view:Mine"));

    run(&mut w, json!({ "type": "DeleteView", "name": "Ours" }));
    assert!(!w.store.favourite_views.iter().any(|v| v == "Ours"));
    assert!(!w.ui.default_view.contains_key("issues"));
    assert!(!w.ui.filters.contains_key("view:Ours"));
}

#[test]
fn a_projects_star_follows_its_rename_and_goes_with_its_delete() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "SetProjectFavourite", "name": "Font preview", "favourite": true }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateProject", "name": "Font preview", "patch": { "name": "Font studio" } }),
    );
    assert!(w
        .store
        .favourite_projects
        .iter()
        .any(|p| p == "Font studio"));
    run(
        &mut w,
        json!({ "type": "DeleteProject", "name": "Font studio" }),
    );
    assert!(!w
        .store
        .favourite_projects
        .iter()
        .any(|p| p == "Font studio"));
}

#[test]
fn a_document_is_created_edited_pinned_linked_and_deleted() {
    let mut w = ws();
    let before = w.store.documents.len();
    run(
        &mut w,
        json!({ "type": "CreateDocument", "title": "  Release notes  ", "body": "What changed.", "team": "Design" }),
    );
    assert_eq!(w.store.documents.len(), before + 1);
    let doc = w.store.documents.last().expect("the document");
    assert_eq!(doc.title, "Release notes");
    assert_eq!(doc.body, "What changed.");
    assert_eq!(doc.team.as_deref(), Some("Design"));
    let id = doc.id;

    run(
        &mut w,
        json!({ "type": "UpdateDocument", "id": id, "patch": { "title": "Release notes 1.2", "pinned": true } }),
    );
    let doc = w.store.document(id).expect("still there");
    assert_eq!(doc.title, "Release notes 1.2");
    assert!(doc.pinned);

    run(
        &mut w,
        json!({ "type": "LinkDocument", "document": id, "number": 2 }),
    );
    assert!(w.store.document(id).unwrap().issues.contains(&2));
    let link = issue(&w, 2)
        .links
        .iter()
        .find(|l| l.url == format!("hoopoe://document/{id}"))
        .expect("the document link on the issue");
    assert_eq!(link.kind, model::LinkKind::Document);
    assert_eq!(link.label, "Release notes 1.2");

    run(
        &mut w,
        json!({ "type": "UnlinkDocument", "document": id, "number": 2 }),
    );
    assert!(!w.store.document(id).unwrap().issues.contains(&2));
    assert!(!issue(&w, 2)
        .links
        .iter()
        .any(|l| l.url == format!("hoopoe://document/{id}")));

    run(
        &mut w,
        json!({ "type": "LinkDocument", "document": id, "number": 2 }),
    );
    run(&mut w, json!({ "type": "DeleteDocument", "id": id }));
    assert!(w.store.document(id).is_none());
    assert!(!issue(&w, 2)
        .links
        .iter()
        .any(|l| l.url == format!("hoopoe://document/{id}")));
}

#[test]
fn the_workspace_name_and_description_can_be_edited() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateWorkspace", "name": "  Hoopoe Studio  ", "description": "Type tools." }),
    );
    assert_eq!(w.store.workspace, "Hoopoe Studio");
    assert_eq!(w.store.workspace_description, "Type tools.");
    // An empty name is refused rather than blanking the workspace.
    run(
        &mut w,
        json!({ "type": "UpdateWorkspace", "name": "   ", "description": "" }),
    );
    assert_eq!(w.store.workspace, "Hoopoe Studio");
}

#[test]
fn members_can_be_added_and_removed_but_not_the_current_person() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "AddMember", "name": "Rae Lin", "handle": "rae" }),
    );
    let m = w
        .store
        .members
        .iter()
        .find(|m| m.name == "Rae Lin")
        .expect("the member");
    assert_eq!(m.initials, "RL");
    assert_eq!(m.handle, "rae");
    // A second member with the same name is refused.
    let before = w.store.members.len();
    run(
        &mut w,
        json!({ "type": "AddMember", "name": "Rae Lin", "handle": "" }),
    );
    assert_eq!(w.store.members.len(), before);

    // Assign an issue to the new member, then remove them.
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "assignee": "Rae Lin" } }),
    );
    run(&mut w, json!({ "type": "RemoveMember", "name": "Rae Lin" }));
    assert!(!w.store.members.iter().any(|m| m.name == "Rae Lin"));
    assert_eq!(issue(&w, 2).assignee, None);
    assert!(!issue(&w, 2).subscribers.iter().any(|s| s == "Rae Lin"));

    // The person using the app stays.
    let me = w.store.me.clone();
    run(&mut w, json!({ "type": "RemoveMember", "name": me }));
    assert!(w.store.members.iter().any(|m| m.name == w.store.me));
}

#[test]
fn deleting_a_team_moves_its_issues_and_projects() {
    let mut w = ws();
    let home = w.store.teams[0].name.clone();
    run(
        &mut w,
        json!({ "type": "CreateTeam", "name": "Ops", "key": "OPS" }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "team": "Ops" } }),
    );
    assert_eq!(issue(&w, 2).team, "Ops");
    run(&mut w, json!({ "type": "DeleteTeam", "name": "Ops" }));
    assert!(!w.store.teams.iter().any(|t| t.name == "Ops"));
    assert_eq!(
        issue(&w, 2).team,
        home,
        "the issue moves to a team that exists"
    );
    // The last team cannot be deleted, or nothing would hold the issues.
    run(&mut w, json!({ "type": "DeleteTeam", "name": home }));
    assert!(w.store.teams.iter().any(|t| t.name == home));
}

#[test]
fn a_draft_keeps_closed_composer_text_until_it_is_discarded() {
    let mut w = ws();
    let before = w.store.drafts.len();
    run(
        &mut w,
        json!({ "type": "SaveDraft", "title": "  Unfinished  ", "description": "Some text", "project": "Docs", "team": "Design" }),
    );
    assert_eq!(w.store.drafts.len(), before + 1);
    let draft = w.store.drafts.last().expect("the draft");
    assert_eq!(draft.title, "Unfinished");
    assert_eq!(draft.description, "Some text");
    let id = draft.id;
    // An empty draft is not worth keeping.
    run(
        &mut w,
        json!({ "type": "SaveDraft", "title": "  ", "description": "   " }),
    );
    assert_eq!(w.store.drafts.len(), before + 1);
    run(&mut w, json!({ "type": "DeleteDraft", "id": id }));
    assert_eq!(w.store.drafts.len(), before);
}

#[test]
fn an_issue_can_start_in_triage_and_leave_it() {
    let mut w = ws();
    run(
        &mut w,
        json!({
            "type": "CreateIssue", "title": "From a support mail", "description": "", "project": "Docs",
            "team": "Design", "status": "Todo", "priority": "None", "labels": [], "parent": null,
            "assignee": null, "triage": true
        }),
    );
    let n = w.store.next_number - 1;
    assert!(issue(&w, n).triage);
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": n, "patch": { "triage": false } }),
    );
    assert!(!issue(&w, n).triage);
}

#[test]
fn templates_are_saved_edited_and_deleted() {
    let mut w = ws();
    let before = w.store.templates.len();
    run(
        &mut w,
        json!({
            "type": "SaveTemplate", "name": "  Crash report  ", "title": "Crash: ",
            "description": "Steps", "status": "Todo", "priority": "High", "labels": ["Bug"]
        }),
    );
    assert_eq!(w.store.templates.len(), before + 1);
    let t = w.store.templates.last().expect("the template");
    assert_eq!(t.name, "Crash report");
    assert_eq!(t.status, Some(Status::Todo));
    assert_eq!(t.priority, Some(Priority::High));
    let id = t.id;

    // Saving with an id updates it in place.
    run(
        &mut w,
        json!({ "type": "SaveTemplate", "id": id, "name": "Crash report", "description": "New steps" }),
    );
    assert_eq!(w.store.templates.len(), before + 1);
    let updated = w.store.template(id).expect("still there");
    assert_eq!(updated.description, "New steps");
    // A partial update leaves the rest of the template alone.
    assert_eq!(updated.status, Some(Status::Todo));
    assert_eq!(updated.priority, Some(Priority::High));
    // A second template cannot take the same name.
    run(
        &mut w,
        json!({ "type": "SaveTemplate", "name": "Bug report" }),
    );
    assert_eq!(w.store.templates.len(), before + 1);

    run(&mut w, json!({ "type": "DeleteTemplate", "id": id }));
    assert_eq!(w.store.templates.len(), before);
}

#[test]
fn project_statuses_can_be_added_renamed_and_removed() {
    let mut w = ws();
    let before = w.store.project_statuses.len();
    run(
        &mut w,
        json!({ "type": "AddProjectStatus", "group": "InProgress", "name": "Blocked", "rgb": [1, 2, 3] }),
    );
    assert_eq!(w.store.project_statuses.len(), before + 1);
    assert_eq!(w.store.project_status("Blocked").unwrap().rgb, (1, 2, 3));

    // Put a project in it, then rename it: the project follows.
    let project = w.store.projects[0].name.clone();
    run(
        &mut w,
        json!({ "type": "UpdateProject", "name": project, "patch": { "status": "Blocked" } }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateProjectStatus", "name": "Blocked", "patch": { "name": "On hold" } }),
    );
    assert!(w.store.project_status("On hold").is_some());
    assert_eq!(project_status_of(&w, &project), "On hold");

    // Removing it moves the project to another status in the same group.
    run(
        &mut w,
        json!({ "type": "DeleteProjectStatus", "name": "On hold" }),
    );
    assert!(w.store.project_status("On hold").is_none());
    assert_eq!(project_status_of(&w, &project), "In Progress");
    assert_eq!(w.store.project_statuses.len(), before);

    // A group keeps at least one status.
    run(
        &mut w,
        json!({ "type": "DeleteProjectStatus", "name": "In Progress" }),
    );
    assert!(w.store.project_status("In Progress").is_some());
}

fn project_status_of(w: &hoopoe::commands::Workspace, name: &str) -> String {
    w.store
        .projects
        .iter()
        .find(|p| p.name == name)
        .map(|p| p.status.clone())
        .unwrap_or_default()
}

#[test]
fn features_and_setup_progress_are_kept() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateFeatures", "initiatives_enabled": true, "initiative_update_schedule": "Monthly" }),
    );
    assert!(w.store.initiatives_enabled);
    assert_eq!(w.store.initiative_update_schedule, "Monthly");
    run(
        &mut w,
        json!({ "type": "SetSetupDone", "id": "triage", "done": true }),
    );
    assert!(w.store.setup_done.iter().any(|s| s == "triage"));
    run(
        &mut w,
        json!({ "type": "SetSetupDone", "id": "triage", "done": false }),
    );
    assert!(!w.store.setup_done.iter().any(|s| s == "triage"));
}

#[test]
fn a_comment_is_edited_and_deleted_by_its_author() {
    let mut w = ws();
    let number = w.store.issues[0].number;
    let me = w.store.me.clone();
    run(
        &mut w,
        json!({ "type": "AddComment", "number": number, "body": "First draft" }),
    );
    let before = issue(&w, number).comments.len();
    assert!(before >= 1);
    let index = (before - 1) as u32;

    run(
        &mut w,
        json!({ "type": "EditComment", "number": number, "index": index, "body": "Second draft" }),
    );
    assert_eq!(
        issue(&w, number).comments[index as usize].body,
        "Second draft"
    );
    assert_eq!(issue(&w, number).comments[index as usize].author, me);

    run(
        &mut w,
        json!({ "type": "DeleteComment", "number": number, "index": index }),
    );
    assert_eq!(issue(&w, number).comments.len(), before - 1);
}

#[test]
fn another_authors_comment_is_left_alone() {
    let mut w = ws();
    let number = w.store.issues[0].number;
    w.store.issues[0].comments.push(model::Comment {
        author: "Someone Else".into(),
        body: "Theirs".into(),
        day: 20000,
        seq: 0,
        attachment: None,
        reactions: Vec::new(),
    });
    let index = (issue(&w, number).comments.len() - 1) as u32;
    run(
        &mut w,
        json!({ "type": "EditComment", "number": number, "index": index, "body": "Rewritten" }),
    );
    assert_eq!(issue(&w, number).comments[index as usize].body, "Theirs");
    run(
        &mut w,
        json!({ "type": "DeleteComment", "number": number, "index": index }),
    );
    assert_eq!(
        issue(&w, number).comments[index as usize].body,
        "Theirs",
        "someone else's comment is not deleted"
    );
}

#[test]
fn comments_and_events_carry_the_order_they_happened_in() {
    // On one day a comment, then a status change: the activity thread can only
    // put them in that order if their sequence numbers say so.
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 2, "body": "First" }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "status": "InProgress" } }),
    );
    let i = issue(&w, 2);
    let comment = i.comments.last().expect("the comment was added");
    let status = i
        .events
        .iter()
        .rfind(|e| e.kind == model::IssueEventKind::Status)
        .expect("the status change was recorded");
    assert!(comment.seq > 0, "a new comment gets a sequence number");
    assert!(
        status.seq > comment.seq,
        "the later status change sorts after the comment"
    );
    assert_eq!(comment.day, status.day, "both happened on the same day");
}

#[test]
fn notifications_are_archived_one_at_a_time_and_in_bulk() {
    let mut w = ws();
    let me = w.store.me.clone();
    w.store.notifications = vec![
        Notification {
            id: 1,
            kind: NotificationKind::Comment,
            issue: w.store.issues[0].number,
            actor: "Avery Quinn".into(),
            body: "Read one".into(),
            day: 20000,
            to: me.clone(),
            read: true,
            archived: false,

            snoozed_until: None,
        },
        Notification {
            id: 2,
            kind: NotificationKind::Comment,
            issue: w.store.issues[0].number,
            actor: "Avery Quinn".into(),
            body: "Unread one".into(),
            day: 20000,
            to: me.clone(),
            read: false,
            archived: false,

            snoozed_until: None,
        },
    ];

    run(
        &mut w,
        json!({ "type": "ArchiveNotification", "id": 1, "archived": true }),
    );
    assert!(
        w.store
            .notifications
            .iter()
            .find(|n| n.id == 1)
            .unwrap()
            .archived
    );
    assert!(
        !w.store
            .notifications
            .iter()
            .find(|n| n.id == 2)
            .unwrap()
            .archived
    );

    run(&mut w, json!({ "type": "ArchiveReadNotifications" }));
    assert!(
        w.store
            .notifications
            .iter()
            .find(|n| n.id == 1)
            .unwrap()
            .archived
    );
    assert!(
        !w.store
            .notifications
            .iter()
            .find(|n| n.id == 2)
            .unwrap()
            .archived,
        "an unread notification is not archived in bulk"
    );
}

#[test]
fn a_reaction_is_toggled_on_and_off() {
    let mut w = ws();
    let number = w.store.issues[0].number;
    run(
        &mut w,
        json!({ "type": "AddComment", "number": number, "body": "Nice" }),
    );
    let index = (issue(&w, number).comments.len() - 1) as u32;

    run(
        &mut w,
        json!({ "type": "ToggleReaction", "number": number, "index": index, "emoji": "👍" }),
    );
    let comment = &issue(&w, number).comments[index as usize];
    assert_eq!(comment.reactions.len(), 1);
    assert_eq!(comment.reactions[0].emoji, "👍");
    assert_eq!(comment.reactions[0].people.len(), 1);

    run(
        &mut w,
        json!({ "type": "ToggleReaction", "number": number, "index": index, "emoji": "👍" }),
    );
    assert!(
        issue(&w, number).comments[index as usize]
            .reactions
            .is_empty(),
        "toggling the same emoji removes it"
    );
}

#[test]
fn a_team_keeps_its_estimate_scale() {
    let mut w = ws();
    let name = w.store.teams[0].name.clone();
    assert_eq!(w.store.teams[0].estimate_scale, "fibonacci");
    run(
        &mut w,
        json!({ "type": "UpdateTeam", "name": name, "estimate_scale": "tshirt" }),
    );
    assert_eq!(w.store.teams[0].estimate_scale, "tshirt");
    // An unknown scale is ignored, leaving the team as it was.
    run(
        &mut w,
        json!({ "type": "UpdateTeam", "name": name, "estimate_scale": "bogus" }),
    );
    assert_eq!(w.store.teams[0].estimate_scale, "tshirt");
    assert_eq!(model::estimate_scale_values("tshirt"), vec![1, 2, 3, 4, 5]);
    assert_eq!(model::estimate_label("tshirt", 2), "S");
}

#[test]
fn project_labels_are_kept_apart_from_issue_labels() {
    let mut w = ws();
    run(&mut w, json!({ "type": "AddProjectLabel", "name": "Q4" }));
    assert!(w.store.project_labels.iter().any(|l| l.name == "Q4"));
    assert!(
        !w.store.labels.iter().any(|l| l.name == "Q4"),
        "a project label does not appear in the issue label set"
    );

    let project = w.store.projects[0].name.clone();
    run(
        &mut w,
        json!({ "type": "UpdateProject", "name": project, "patch": { "labels": ["Q4"] } }),
    );
    assert_eq!(w.store.projects[0].labels, vec!["Q4".to_string()]);

    run(
        &mut w,
        json!({ "type": "DeleteProjectLabel", "name": "Q4" }),
    );
    assert!(w.store.project_labels.is_empty());
    assert!(
        w.store.projects[0].labels.is_empty(),
        "deleting a label takes it off every project"
    );
}

#[test]
fn custom_emoji_are_added_and_removed() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "AddCustomEmoji", "name": "ship-it", "glyph": "🚢" }),
    );
    assert!(w
        .store
        .custom_emojis
        .iter()
        .any(|e| e.name == "ship-it" && e.glyph == "🚢"));
    // A duplicate name is ignored.
    run(
        &mut w,
        json!({ "type": "AddCustomEmoji", "name": "ship-it", "glyph": "🙂" }),
    );
    assert_eq!(w.store.custom_emojis.len(), 1);
    run(
        &mut w,
        json!({ "type": "DeleteCustomEmoji", "name": "ship-it" }),
    );
    assert!(w.store.custom_emojis.is_empty());
}

#[test]
fn a_due_reminder_becomes_one_notification() {
    use hoopoe::model::today_days;
    let mut w = ws();
    let number = w.store.issues[0].number;

    // Due tomorrow: setting it does not fire anything yet.
    run(
        &mut w,
        json!({ "type": "SetReminder", "number": number, "day": today_days() + 1 }),
    );
    assert_eq!(issue(&w, number).remind, Some(today_days() + 1));
    let before = w.store.notifications.len();

    // Due today: opening the workspace (which normalises) fires it once.
    run(
        &mut w,
        json!({ "type": "SetReminder", "number": number, "day": today_days() }),
    );
    let me = w.store.me.clone();
    hoopoe::commands::normalise_store(&mut w.store);
    assert_eq!(
        w.store.notifications.len(),
        before + 1,
        "one notification was added"
    );
    assert!(
        w.store
            .notifications
            .iter()
            .any(|n| n.kind == model::NotificationKind::Reminder && n.to == me),
        "the reminder notification is addressed to me"
    );
    assert_eq!(
        issue(&w, number).remind,
        None,
        "the reminder clears so it does not fire twice"
    );

    // A second normalise does not add another.
    let after = w.store.notifications.len();
    hoopoe::commands::normalise_store(&mut w.store);
    assert_eq!(w.store.notifications.len(), after);
}

#[test]
fn workflow_states_seed_default_and_follow_a_rename() {
    let mut w = ws();
    hoopoe::commands::normalise_store(&mut w.store);
    assert_eq!(
        w.store.workflow_states.len(),
        7,
        "the built-in seven seed the set"
    );
    assert!(w
        .store
        .workflow_states
        .iter()
        .any(|s| s.name == "Todo" && s.default));

    let number = w.store.issues[0].number;
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": number, "patch": { "status": "InProgress" } }),
    );
    assert_eq!(
        issue(&w, number).status,
        "In Progress",
        "the enum spelling stores the label"
    );

    run(
        &mut w,
        json!({ "type": "AddWorkflowState", "group": "Started", "name": "QA" }),
    );
    assert!(w.store.workflow_states.iter().any(|s| s.name == "QA"));
    run(
        &mut w,
        json!({ "type": "UpdateWorkflowState", "name": "QA", "patch": { "name": "Quality" } }),
    );
    // An issue in QA follows the rename.
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": number, "patch": { "status": "Quality" } }),
    );
    run(
        &mut w,
        json!({ "type": "UpdateWorkflowState", "name": "Quality", "patch": { "name": "Verifying" } }),
    );
    assert_eq!(issue(&w, number).status, "Verifying");

    // Deleting a state moves its issues to another in the group.
    run(
        &mut w,
        json!({ "type": "DeleteWorkflowState", "name": "Verifying" }),
    );
    assert!(!w
        .store
        .workflow_states
        .iter()
        .any(|s| s.name == "Verifying"));
    assert_ne!(issue(&w, number).status, "Verifying");
}

#[test]
fn the_default_workflow_state_switches_and_delete_refuses_the_last() {
    let mut w = ws();
    hoopoe::commands::normalise_store(&mut w.store);
    run(
        &mut w,
        json!({ "type": "UpdateWorkflowState", "name": "Backlog", "patch": { "default": true } }),
    );
    assert!(w
        .store
        .workflow_states
        .iter()
        .any(|s| s.name == "Backlog" && s.default));
    assert!(!w
        .store
        .workflow_states
        .iter()
        .any(|s| s.name == "Todo" && s.default));

    // A group with a single state cannot lose its last member.
    let started: Vec<String> = w
        .store
        .workflow_states
        .iter()
        .filter(|s| s.group == model::StatusGroup::Started)
        .map(|s| s.name.clone())
        .collect();
    for name in &started {
        run(
            &mut w,
            json!({ "type": "DeleteWorkflowState", "name": name }),
        );
    }
    assert!(
        w.store
            .workflow_states
            .iter()
            .any(|s| s.group == model::StatusGroup::Started),
        "the last state in a group is kept"
    );
}

#[test]
fn initiatives_group_projects_and_survive_deletion() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateInitiative", "name": "Ship v1", "description": "First release" }),
    );
    assert!(w.store.initiatives.iter().any(|i| i.name == "Ship v1"));
    let p1 = w.store.projects[0].name.clone();
    let p2 = w.store.projects[1].name.clone();
    run(
        &mut w,
        json!({ "type": "AddProjectToInitiative", "initiative": "Ship v1", "project": p1 }),
    );
    run(
        &mut w,
        json!({ "type": "AddProjectToInitiative", "initiative": "Ship v1", "project": p2 }),
    );
    let ini = w
        .store
        .initiatives
        .iter()
        .find(|i| i.name == "Ship v1")
        .unwrap();
    assert_eq!(ini.projects.len(), 2);
    assert_eq!(
        w.store
            .projects
            .iter()
            .find(|p| p.name == p1)
            .unwrap()
            .initiative
            .as_deref(),
        Some("Ship v1")
    );

    // A rename moves the projects with it.
    run(
        &mut w,
        json!({ "type": "UpdateInitiative", "name": "Ship v1", "patch": { "name": "Ship v2" } }),
    );
    assert_eq!(
        w.store
            .projects
            .iter()
            .find(|p| p.name == p1)
            .unwrap()
            .initiative
            .as_deref(),
        Some("Ship v2")
    );

    // Deleting the initiative keeps its projects, which just leave it.
    run(
        &mut w,
        json!({ "type": "DeleteInitiative", "name": "Ship v2" }),
    );
    assert!(!w.store.initiatives.iter().any(|i| i.name == "Ship v2"));
    assert_eq!(
        w.store
            .projects
            .iter()
            .find(|p| p.name == p1)
            .unwrap()
            .initiative,
        None
    );
}

#[test]
fn an_issue_filed_with_a_file_keeps_it_as_a_comment() {
    let mut w = ws();
    let number = w.store.next_number;
    run(
        &mut w,
        json!({
            "type": "CreateIssue", "title": "With a file", "project": "Docs", "team": "Design",
            "status": "Todo", "priority": "None",
            "attachment": { "name": "spec.pdf", "size": 12 }
        }),
    );
    let comments = &issue(&w, number).comments;
    assert_eq!(comments.len(), 1);
    assert_eq!(comments[0].attachment.as_ref().unwrap().name, "spec.pdf");
}

#[test]
fn a_comment_brings_back_a_snoozed_triage_issue() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "UpdateIssue", "number": 2, "patch": { "triage": true, "snoozed_until": 99999 } }),
    );
    assert_eq!(issue(&w, 2).snoozed_until, Some(99999));
    run(
        &mut w,
        json!({ "type": "AddComment", "number": 2, "body": "more detail", "attachment": null }),
    );
    assert_eq!(issue(&w, 2).snoozed_until, None);
}

#[test]
fn dragging_sets_the_order_and_a_notification_can_be_snoozed() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "ReorderIssues", "numbers": [3, 2] }),
    );
    assert_eq!(issue(&w, 3).sort_order, Some(0));
    assert_eq!(issue(&w, 2).sort_order, Some(1));
    let id = w.store.notifications.first().map(|n| n.id);
    if let Some(id) = id {
        run(
            &mut w,
            json!({ "type": "SnoozeNotification", "id": id, "until": 5 }),
        );
        let n = w.store.notifications.iter().find(|n| n.id == id).unwrap();
        assert_eq!(n.snoozed_until, Some(5));
    }
}

#[test]
fn a_document_keeps_comments_and_earlier_versions() {
    let mut w = ws();
    run(
        &mut w,
        json!({ "type": "CreateDocument", "title": "Notes", "body": "one", "team": null }),
    );
    let id = w.store.documents.last().unwrap().id;
    run(
        &mut w,
        json!({ "type": "UpdateDocument", "id": id, "patch": { "body": "two" } }),
    );
    run(
        &mut w,
        json!({ "type": "AddDocumentComment", "id": id, "body": "why?", "quote": "two" }),
    );
    run(
        &mut w,
        json!({ "type": "ResolveDocumentComment", "id": id, "index": 0, "resolved": true }),
    );
    run(
        &mut w,
        json!({ "type": "RestoreDocumentVersion", "id": id, "index": 0 }),
    );
    let d = w.store.documents.iter().find(|d| d.id == id).unwrap();
    assert_eq!(d.body, "one");
    assert_eq!(d.versions.len(), 2);
    assert!(d.comments[0].resolved);
}
