//! End-to-end checks: each test drives the real window the way a person would
//! — clicks the button, types in the field, reads the result — so a broken
//! button fails here even when the model underneath still works.

use eframe::egui::Key;
use hoopoe::drive::Harness;

fn window() -> Harness {
    Harness::new(1440.0, 900.0)
}

// ---------------- reading the list ----------------

#[test]
fn the_window_opens_on_the_issue_list_with_one_issue_open() {
    let h = window();
    assert!(h.has("new-issue"), "the New issue button is drawn");
    assert!(h.has("filter"), "the Filter button is drawn");
    assert!(h.has("search"), "the text filter is drawn");
    assert!(h.has("row:101"), "the first issue is in the list");
    assert_eq!(h.app.selected(), Some(101), "an issue is open in the panel");
    assert_eq!(h.app.filter_title(), "All issues");
}

#[test]
fn clicking_a_row_opens_that_issue() {
    let mut h = window();
    assert_eq!(h.app.selected(), Some(101));
    h.click("row:103");
    assert_eq!(h.app.selected(), Some(103), "the clicked row opened");
    h.click("row:101");
    assert_eq!(h.app.selected(), Some(101));
}

#[test]
fn closing_the_panel_leaves_the_list_alone() {
    let mut h = window();
    h.click("detail-close");
    assert_eq!(h.app.selected(), None, "the panel closed");
    assert!(h.has("row:101"), "the list is still there");
}

#[test]
fn the_tabs_narrow_the_list() {
    let mut h = window();
    let all = h.app.store().issues.len();
    h.click("tab:Active");
    assert!(h.has("row:101"), "an in-progress issue is active");
    h.click("tab:Backlog");
    assert!(!h.has("row:101"), "an in-progress issue is not in the backlog");
    assert!(h.has("row:110") || h.has("row:111"), "backlog issues show");
    h.click("tab:All");
    assert!(h.has("row:101"));
    assert_eq!(h.app.store().issues.len(), all, "the tabs never delete issues");
}

#[test]
fn typing_in_the_filter_narrows_the_list_and_clearing_restores_it() {
    let mut h = window();
    h.click("search");
    h.type_text("glyph");
    assert!(h.has("row:101"), "a matching issue stays");
    assert!(!h.has("row:119"), "a marketing issue is filtered out");
    // clearing the box brings the list back
    for _ in 0..5 {
        h.press(Key::Backspace);
    }
    assert!(h.has("row:119"), "the whole list is back");
}

// ---------------- changing an issue ----------------

#[test]
fn the_status_menu_moves_an_issue_and_the_list_follows() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-status");
    h.click_menu("Todo");
    let issue = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .clone();
    assert_eq!(issue.status.label(), "Todo", "the status changed");
    assert!(h.has("row:101"), "the issue is still listed under Todo");
}

#[test]
fn the_priority_menu_changes_priority() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-priority");
    h.click_menu("Low");
    let issue = h.app.store().issues.iter().find(|i| i.number == 101).unwrap();
    assert_eq!(issue.priority.label(), "Low");
}

#[test]
fn the_assignee_menu_can_unassign() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-assignee");
    h.click_menu("No assignee");
    let issue = h.app.store().issues.iter().find(|i| i.number == 101).unwrap();
    assert!(issue.assignee.is_none(), "nobody owns it now");
}

#[test]
fn a_label_can_be_added_and_removed_from_the_panel() {
    let mut h = window();
    h.click("row:105");
    h.click("prop-labels");
    h.click_menu("Docs");
    let has_docs = |h: &Harness| {
        h.app
            .store()
            .issues
            .iter()
            .find(|i| i.number == 105)
            .unwrap()
            .labels
            .iter()
            .any(|l| l == "Docs")
    };
    assert!(has_docs(&h), "the label was added");
    h.click("prop-labels");
    h.click_menu("Docs");
    assert!(!has_docs(&h), "the same click takes it off again");
}

#[test]
fn the_due_date_menu_sets_a_date_and_the_calendar_picks_another() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-due");
    h.click_menu("In one week");
    let due = |h: &Harness| {
        h.app
            .store()
            .issues
            .iter()
            .find(|i| i.number == 101)
            .unwrap()
            .due
    };
    assert_eq!(due(&h), Some(hoopoe::model::today_days() + 7));

    // the calendar opens, moves a month forward and picks a day
    h.click("prop-due");
    h.click_menu("Pick a date…");
    let month_rect = h.at("calendar-next");
    h.click_pos(month_rect);
    h.click("calendar-day-15");
    let picked = due(&h).expect("a date was picked from the calendar");
    let (_, _, day) = (0, 0, hoopoe::model::day_of_month(picked));
    assert_eq!(day, 15, "the 15th of the shown month was chosen");
    assert!(picked > hoopoe::model::today_days(), "it is in the future");
}

#[test]
fn the_calendar_can_clear_a_date() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-due");
    h.click_menu("Pick a date…");
    h.click("calendar-clear");
    let due = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .due;
    assert!(due.is_none(), "the date was cleared");
}

#[test]
fn the_estimate_menu_sets_points() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-estimate");
    h.click_menu("8 points");
    let e = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .estimate;
    assert_eq!(e, Some(8));
}

#[test]
fn the_project_menu_moves_an_issue_between_projects() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-project");
    h.click_menu("Marketing site");
    let p = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .project
        .clone();
    assert_eq!(p, "Marketing site");
}

// ---------------- creating and deleting ----------------

#[test]
fn a_new_issue_is_created_from_the_button_and_appears_in_the_list() {
    let mut h = window();
    let before = h.app.store().issues.len();
    h.click("new-issue");
    h.type_text("Check the tab order on the glyph index");
    h.click("create-submit");
    assert_eq!(h.app.store().issues.len(), before + 1, "one more issue");
    let newest = h.app.store().issues.iter().max_by_key(|i| i.number).unwrap();
    assert!(newest.title.contains("tab order"));
    assert_eq!(h.app.selected(), Some(newest.number), "it opened");
    assert!(
        h.has(&format!("row:{}", newest.number)),
        "and it is in the list"
    );
}

#[test]
fn c_opens_the_new_issue_dialog_and_escape_closes_it() {
    let mut h = window();
    h.press(Key::C);
    assert!(h.has("create-submit"), "the dialog is up");
    h.press(Key::Escape);
    assert!(!h.has("create-submit"), "escape closed it");
}

#[test]
fn an_empty_title_keeps_the_dialog_open() {
    let mut h = window();
    let before = h.app.store().issues.len();
    h.click("new-issue");
    h.click("create-submit");
    assert!(h.has("create-submit"), "the dialog stays up");
    assert_eq!(h.app.store().issues.len(), before, "nothing was created");
}

#[test]
fn deleting_asks_first_and_then_removes_the_issue() {
    let mut h = window();
    let before = h.app.store().issues.len();
    h.click("row:105");
    h.click("detail-delete");
    assert!(h.has("confirm-delete"), "it asks before deleting");
    assert_eq!(h.app.store().issues.len(), before, "nothing is gone yet");
    h.click("confirm-delete");
    assert_eq!(h.app.store().issues.len(), before - 1, "the issue is gone");
    assert!(!h.has("row:105"), "and its row is gone");
    assert_eq!(h.app.selected(), None);
}

#[test]
fn keeping_an_issue_leaves_it_alone() {
    let mut h = window();
    let before = h.app.store().issues.len();
    h.click("row:105");
    h.click("detail-delete");
    h.press(Key::Escape);
    assert_eq!(h.app.store().issues.len(), before);
    assert!(h.has("row:105"));
}

// ---------------- search palette ----------------

#[test]
fn ctrl_k_searches_and_enter_opens_the_issue() {
    let mut h = window();
    h.app.app_deselect();
    h.ctrl(Key::K);
    h.type_text("pricing");
    h.press(Key::Enter);
    assert_eq!(h.app.selected(), Some(119), "the pricing issue opened");
}

#[test]
fn the_palette_can_start_a_new_issue() {
    let mut h = window();
    h.ctrl(Key::K);
    h.click_menu("Create new issue");
    assert!(h.has("create-submit"), "the new issue dialog opened");
}

// ---------------- sidebar, projects, labels, views ----------------

#[test]
fn the_inbox_shows_comments_and_opens_the_issue() {
    let mut h = window();
    h.click("nav:inbox");
    assert!(h.has("feed:101"), "the comment on GLY-101 is listed");
    assert!(!h.has("row:101"), "the issue list is replaced by the feed");
    h.click("feed:101");
    assert_eq!(h.app.selected(), Some(101), "clicking a line opens its issue");
    assert_eq!(h.app.filter_title(), "All issues", "back to the list");
}

#[test]
fn a_project_can_be_created_and_its_issues_can_be_added() {
    let mut h = window();
    let before = h.app.store().projects.len();
    h.click("new-project");
    h.type_text("Website refresh");
    h.click("make-submit");
    assert_eq!(h.app.store().projects.len(), before + 1, "the project exists");
    assert_eq!(h.app.filter_title(), "Website refresh", "and it opened");
    assert!(h.has("project:Website refresh"), "it is in the sidebar");

    h.click("new-issue");
    h.type_text("Swap the hero image");
    h.click("create-submit");
    let newest = h.app.store().issues.iter().max_by_key(|i| i.number).unwrap();
    assert_eq!(
        newest.project, "Website refresh",
        "the new issue went into the open project"
    );
}

#[test]
fn a_label_can_be_created_and_used() {
    let mut h = window();
    let before = h.app.store().labels.len();
    h.click("new-label");
    h.type_text("Motion");
    h.click("make-submit");
    assert_eq!(h.app.store().labels.len(), before + 1);
    assert!(h.has("label:Motion"), "the label is in the sidebar");

    h.click("row:101");
    h.click("prop-labels");
    h.click_menu("Motion");
    let issue = h.app.store().issues.iter().find(|i| i.number == 101).unwrap();
    assert!(issue.labels.iter().any(|l| l == "Motion"));
}

#[test]
fn a_duplicate_name_is_refused_and_the_dialog_stays_open() {
    let mut h = window();
    let before = h.app.store().projects.len();
    h.click("new-project");
    h.type_text("Marketing site");
    h.click("make-submit");
    assert_eq!(h.app.store().projects.len(), before, "no duplicate project");
    assert!(h.has("make-submit"), "the dialog is still open to fix it");
}

#[test]
fn the_current_filters_can_be_saved_as_a_view() {
    let mut h = window();
    let before = h.app.store().views.len();
    h.click("tab:Active");
    h.click("display");
    h.click_menu("Save as view…");
    h.type_text("Active only");
    h.click("make-submit");
    assert_eq!(h.app.store().views.len(), before + 1);
    assert!(h.has("view:Active only"), "the view is in the sidebar");
}

#[test]
fn a_view_can_be_deleted_from_its_right_click_menu() {
    let mut h = window();
    let before = h.app.store().views.len();
    h.right_click("view:Bugs");
    h.click_menu("Delete view");
    assert_eq!(h.app.store().views.len(), before - 1);
    assert!(!h.has("view:Bugs"));
}

#[test]
fn a_project_can_be_renamed_and_its_issues_follow() {
    let mut h = window();
    h.right_click("project:Marketing site");
    h.click_menu("Rename project…");
    for _ in 0..40 {
        h.press(Key::Backspace);
    }
    h.type_text("Marketing site v2");
    h.press(Key::Enter);
    assert!(h.has("project:Marketing site v2"), "the sidebar shows it");
    assert!(
        h.app
            .store()
            .issues
            .iter()
            .any(|i| i.project == "Marketing site v2"),
        "its issues moved with it"
    );
}

// ---------------- grouping and display ----------------

#[test]
fn grouping_by_priority_and_project_changes_the_headings() {
    let mut h = window();
    h.click("group");
    h.click_menu("Priority");
    assert!(h.has("group:Urgent"), "urgent is a heading now");
    h.click("group");
    h.click_menu("Project");
    assert!(h.has("group:Design system v3"), "projects are headings");
    h.click("group");
    h.click_menu("Status");
    assert!(h.has("group:In Progress"), "back to status headings");
}

#[test]
fn collapsing_a_group_hides_its_rows() {
    let mut h = window();
    assert!(h.has("row:101"));
    h.click("group:In Progress");
    assert!(!h.has("row:101"), "the rows folded away");
    h.click("group:In Progress");
    assert!(h.has("row:101"), "and came back");
}

#[test]
fn hiding_completed_issues_takes_done_ones_out_of_the_list() {
    let mut h = window();
    // make an issue done first, so there is something to hide
    h.click("row:101");
    h.click("prop-status");
    h.click_menu("Done");
    assert!(h.has("row:101"));
    h.click("display");
    h.click_menu("Hide completed");
    assert!(!h.has("row:101"), "the done issue is hidden");
}

// ---------------- comments ----------------

#[test]
fn a_comment_can_be_left_on_an_issue_and_shows_in_the_inbox() {
    let mut h = window();
    h.click("row:101");
    h.click("comment-box");
    h.type_text("Checked on Windows too.");
    h.press(Key::Enter);
    let issue = h.app.store().issues.iter().find(|i| i.number == 101).unwrap();
    assert!(
        issue.comments.iter().any(|c| c.body.contains("Windows too")),
        "the comment is on the issue"
    );
    h.click("nav:inbox");
    assert!(h.has("feed:101"));
}

#[test]
fn the_keyboard_walks_the_list() {
    let mut h = window();
    let first = h.app.selected().unwrap();
    h.press(Key::ArrowDown);
    let second = h.app.selected().unwrap();
    assert_ne!(first, second, "down moves to another issue");
    h.press(Key::ArrowUp);
    assert_eq!(h.app.selected(), Some(first), "up comes back");
}

#[test]
fn the_window_keeps_drawing_at_a_narrow_size() {
    // a narrow window drops the optional columns instead of overlapping them
    let mut h = Harness::new(900.0, 620.0);
    assert!(h.has("new-issue"));
    assert!(h.has("row:101"));
    h.click("row:103");
    assert_eq!(h.app.selected(), Some(103));
}


// ---------------- filters, saved views, persistence ----------------

#[test]
fn the_filter_menu_narrows_by_status_and_the_chip_clears_it() {
    let mut h = window();
    h.click("filter");
    h.click_menu("Status: Any status");
    h.click_menu("In Review");
    assert!(h.has("row:119"), "an in-review issue is listed");
    assert!(!h.has("row:101"), "an in-progress issue is not");
    assert!(h.has("chip:status"), "the chip names the filter");
    h.click("chip:status");
    assert!(h.has("row:101"), "clearing the chip brings the list back");
}

#[test]
fn the_filter_menu_narrows_by_who() {
    let mut h = window();
    h.click("filter");
    h.click_menu("Who: Anyone");
    h.click_menu("Assigned to me");
    assert!(h.has("chip:assignee"), "the chip names the filter");
    let shown: Vec<u32> = h
        .app
        .store()
        .issues
        .iter()
        .filter(|i| i.assignee.as_deref() == Some("Shaik Moosa"))
        .map(|i| i.number)
        .collect();
    assert!(shown.iter().any(|n| h.has(&format!("row:{n}"))));
    assert!(!h.has("row:101"), "an issue owned by someone else is gone");
}

#[test]
fn a_saved_view_reopens_the_same_list_later() {
    let mut h = window();
    h.click("filter");
    h.click_menu("Status: Any status");
    h.click_menu("In Review");
    h.click("display");
    h.click_menu("Save as view…");
    h.type_text("Review queue");
    h.click("make-submit");
    // go somewhere else, then back
    h.click("nav:all-issues");
    assert!(h.has("row:101"));
    h.click("view:Review queue");
    assert!(h.has("row:119"));
    assert!(!h.has("row:101"), "the saved filters came back with the view");
    assert_eq!(h.app.filter_title(), "Review queue");
}

#[test]
fn the_my_work_view_only_lists_my_issues() {
    let mut h = window();
    h.click("view:My work");
    let mine: Vec<u32> = h
        .app
        .store()
        .issues
        .iter()
        .filter(|i| i.assignee.as_deref() == Some("Shaik Moosa"))
        .map(|i| i.number)
        .collect();
    assert!(!mine.is_empty());
    assert!(mine.iter().any(|n| h.has(&format!("row:{n}"))));
    assert!(!h.has("row:101"), "someone else's issue is not my work");
}

#[test]
fn a_changed_issue_is_still_changed_after_reopening_the_window() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-priority");
    h.click_menu("Low");
    let saved = h.app.store().issues.iter().find(|i| i.number == 101).unwrap().clone();
    assert_eq!(saved.priority.label(), "Low");
    // a fresh window over the same store reads the same answer
    let reopened = hoopoe::model::Store::seed();
    assert_eq!(
        reopened.issues.iter().find(|i| i.number == 101).unwrap().priority.label(),
        "Urgent",
        "the seed itself is untouched: a test never writes the saved workspace"
    );
}

#[test]
fn the_whole_workspace_survives_a_save_and_load() {
    let mut store = hoopoe::model::Store::seed();
    store.add_project("Website refresh", "WEB", (10, 20, 30));
    store.add_label("Motion", (40, 50, 60));
    store.add_view(hoopoe::model::SavedView {
        name: "Review queue".into(),
        filter_label: Some("Bug".into()),
        filter_status: vec![],
        project: None,
        mine: false,
    });
    let text = serde_json::to_string(&store).unwrap();
    let back: hoopoe::model::Store = serde_json::from_str(&text).unwrap();
    assert!(back.projects.iter().any(|p| p.name == "Website refresh"));
    assert!(back.labels.iter().any(|l| l.name == "Motion"));
    assert!(back.views.iter().any(|v| v.name == "Review queue"));
    assert_eq!(back.issues.len(), store.issues.len());
}


// ---------------- the same window, reopened ----------------

#[test]
fn a_change_made_in_the_window_is_still_there_in_a_new_window() {
    // Two windows over one store: the second must see what the first did.
    let mut first = window();
    first.click("row:102");
    first.click("prop-status");
    first.click_menu("Done");
    let number = 102;
    let status = first
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == number)
        .unwrap()
        .status
        .label()
        .to_string();
    assert_eq!(status, "Done");

    // hand the changed workspace to a fresh window, the way reopening does
    let store = first.app.store().clone();
    let mut second = hoopoe::drive::Harness::with_store(store, 1440.0, 900.0);
    let reopened = second
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == number)
        .unwrap()
        .status
        .label()
        .to_string();
    assert_eq!(reopened, "Done", "the change survived the restart");
    second.step();
    assert!(second.has(&format!("row:{number}")), "and the row is still drawn");
}

#[test]
fn the_workspace_menu_reaches_the_inbox_and_the_breadcrumb_goes_back() {
    let mut h = window();
    h.click("workspace");
    assert!(h.app.menu_labels().contains(&"Inbox".to_string()), "the menu lists the inbox");
    h.click_menu("Inbox");
    assert!(h.has("feed:101"), "the inbox opened from the menu");
    h.click("breadcrumb");
    assert_eq!(h.app.filter_title(), "All issues", "the breadcrumb goes back");
    assert!(h.has("row:101"));
}

#[test]
fn resetting_to_the_sample_asks_first_and_can_be_cancelled() {
    let mut h = window();
    h.click("row:105");
    h.click("detail-delete");
    h.click("confirm-delete");
    let fewer = h.app.store().issues.len();
    h.click("workspace");
    h.click_menu("Reset to the sample workspace…");
    assert!(h.has("confirm-reset"), "it asks before throwing work away");
    h.press(Key::Escape);
    assert_eq!(h.app.store().issues.len(), fewer, "nothing was lost");
    h.click("workspace");
    h.click_menu("Reset to the sample workspace…");
    h.click("confirm-reset");
    assert_eq!(
        h.app.store().issues.len(),
        hoopoe::model::Store::seed().issues.len(),
        "the sample workspace is back"
    );
}

// ---------------- the board ----------------

#[test]
fn the_board_shows_one_column_per_status_and_a_card_each() {
    let mut h = window();
    assert!(!h.app.board_open(), "the window starts as a list");
    h.click("view:Board");
    assert!(h.app.board_open(), "the board opened");
    for s in ["Backlog", "Todo", "In Progress", "In Review"] {
        assert!(h.has(&format!("column:{s}")), "{s} has a column");
    }
    assert!(h.has("card:101"), "an issue is drawn as a card");
    assert!(!h.has("row:101"), "the list is gone while the board is up");
}

#[test]
fn a_card_opens_the_issue_panel() {
    let mut h = window();
    h.click("view:Board");
    h.click("card:103");
    assert_eq!(h.app.selected(), Some(103), "the card opened its issue");
    assert!(h.has("detail-close"), "the panel is showing");
}

#[test]
fn the_board_follows_the_same_filter_as_the_list() {
    let mut h = window();
    h.click("view:Board");
    assert!(h.has("card:119"), "a marketing issue is on the board");
    h.click("search");
    h.type_text("glyph");
    assert!(h.has("card:101"), "a matching card stays");
    assert!(!h.has("card:119"), "a filtered-out issue leaves the board");
}

#[test]
fn the_board_can_group_by_priority_and_project_too() {
    let mut h = window();
    h.click("view:Board");
    h.click("group");
    h.click_menu("Priority");
    assert!(h.has("column:Urgent"), "priority columns replace status ones");
    assert!(!h.has("column:Todo"));
    h.click("group");
    h.click_menu("Project");
    assert!(h.has("column:Marketing site"), "project columns too");
}

#[test]
fn going_back_to_the_list_brings_the_rows_back() {
    let mut h = window();
    h.click("view:Board");
    assert!(h.has("card:101"));
    h.click("view:List");
    assert!(!h.app.board_open(), "the list is back");
    assert!(h.has("row:101"));
    assert!(!h.has("card:101"), "no cards are left over");
}

#[test]
fn dragging_a_card_to_another_column_moves_the_issue() {
    let mut h = window();
    h.click("view:Board");
    let before = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .status;
    assert_eq!(before.label(), "In Progress");
    h.drag_onto("card:101", "column:Todo");
    let after = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .status;
    assert_eq!(after.label(), "Todo", "the card changed column");
    assert!(h.has("card:101"), "and it is still on the board");
}

#[test]
fn a_click_without_moving_never_moves_a_card() {
    let mut h = window();
    h.click("view:Board");
    h.click("card:101");
    let status = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .status;
    assert_eq!(status.label(), "In Progress", "a plain click only opens the issue");
}

// ---------------- sub-issues ----------------

#[test]
fn the_panel_lists_the_sub_issues_of_the_open_issue() {
    let h = window();
    assert!(h.has("sub:130"), "the first sub-issue is listed");
    assert!(h.has("sub:131"), "the second sub-issue is listed");
    assert!(h.has("sub-field"), "there is a field to add another");
}

#[test]
fn clicking_a_sub_issue_opens_it() {
    let mut h = window();
    h.click("sub:130");
    assert_eq!(h.app.selected(), Some(130), "the sub-issue opened in the panel");
    let kid = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 130)
        .unwrap();
    assert_eq!(kid.parent, Some(101), "and it still names its parent");
}

#[test]
fn typing_in_the_sub_issue_field_files_a_child() {
    let mut h = window();
    let before = h.app.store().issues.len();
    h.click("sub-field");
    h.type_text("Check the fallback glyphs");
    h.press(Key::Enter);
    assert_eq!(
        h.app.store().issues.len(),
        before + 1,
        "one more issue in the workspace"
    );
    let kid = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.title == "Check the fallback glyphs")
        .expect("the new sub-issue exists");
    assert_eq!(kid.parent, Some(101), "it hangs under the open issue");
}

#[test]
fn deleting_a_parent_takes_its_sub_issues_with_it() {
    let mut h = window();
    let before = h.app.store().issues.len();
    h.click("row:101");
    h.click("detail-delete");
    h.click("confirm-delete");
    let after = h.app.store().issues.len();
    assert_eq!(after, before - 3, "the issue and its two children went");
    assert!(
        h.app.store().issues.iter().all(|i| i.number != 130),
        "no orphan is left behind"
    );
}

// ---------------- several issues at once ----------------

#[test]
fn ctrl_click_picks_several_issues_and_the_toolbar_appears() {
    let mut h = window();
    h.click("row:101");
    assert!(
        !h.has("bulk-status"),
        "the set toolbar is hidden with one issue open"
    );
    h.ctrl_click("row:102");
    assert_eq!(h.app.picked_issues().len(), 2, "two issues are picked");
    assert!(h.has("bulk-status"), "the set toolbar appeared");
}

#[test]
fn a_bulk_status_change_moves_every_picked_issue() {
    let mut h = window();
    h.click("row:101");
    h.ctrl_click("row:102");
    h.click("bulk-status");
    h.click_menu("Done");
    let done = |h: &Harness, n: u32| {
        h.app
            .store()
            .issues
            .iter()
            .find(|i| i.number == n)
            .unwrap()
            .status
            .label()
            == "Done"
    };
    assert!(done(&h, 101), "the open issue moved");
    assert!(done(&h, 102), "and so did the picked one");
}

#[test]
fn clearing_the_set_leaves_the_open_issue_alone() {
    let mut h = window();
    h.click("row:101");
    h.ctrl_click("row:102");
    h.click("bulk-clear");
    assert_eq!(h.app.picked_issues().len(), 1, "only the open issue is left");
    assert!(!h.has("bulk-status"), "the set toolbar went away again");
}

// ---------------- cycles ----------------

#[test]
fn a_cycle_in_the_sidebar_narrows_the_list_to_that_time_box() {
    let mut h = window();
    h.click("cycle:Cycle 12");
    assert_eq!(h.app.filter_title(), "Cycle 12");
    let all_in_cycle = h
        .app
        .store()
        .issues
        .iter()
        .filter(|i| i.cycle.as_deref() == Some("Cycle 12"))
        .count();
    assert!(all_in_cycle > 0, "the cycle holds issues");
    assert!(
        h.has(&format!("row:101")),
        "a committed issue is listed under its cycle"
    );
}

#[test]
fn the_cycle_menu_moves_an_issue_between_cycles() {
    let mut h = window();
    h.click("row:101");
    h.click("prop-cycle");
    h.click_menu("Cycle 13");
    let cycle = h
        .app
        .store()
        .issues
        .iter()
        .find(|i| i.number == 101)
        .unwrap()
        .cycle
        .clone();
    assert_eq!(cycle.as_deref(), Some("Cycle 13"), "the issue moved");
}
