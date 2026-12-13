use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use eframe::egui::{
    self, pos2, vec2, Align, Align2, Color32, CornerRadius, FontId, Id, Layout, Rect, RichText,
    Sense, Stroke, Ui,
};

use crate::icons;
use crate::model::{self, Issue, Priority, Status, Store};
use crate::png;
use crate::theme::*;

/// Colours offered when creating a project or a label, in a fixed order so the
/// same swatch always means the same thing.
pub const SWATCHES: [(u8, u8, u8); 8] = [
    (124, 107, 245),
    (38, 181, 206),
    (76, 183, 130),
    (242, 153, 74),
    (235, 87, 87),
    (226, 178, 3),
    (94, 106, 210),
    (168, 110, 235),
];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Scope {
    All,
    Active,
    Backlog,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum GroupBy {
    Status,
    Priority,
    Project,
    None,
}

/// How the issue list is drawn: one row per issue, or one column per group.
#[derive(Clone, Copy, PartialEq, Eq)]
enum View {
    List,
    Board,
}

/// What dropping a card on a board column changes. The board groups by the
/// same thing the list does, so a drop means a different field depending on
/// what the list is grouped by.
#[derive(Clone, PartialEq)]
enum BoardTarget {
    Status(Status),
    Priority(Priority),
    Project(String),
}

#[derive(Clone, Default)]
struct Filter {
    project: Option<String>,
    label: Option<String>,
    assignee: Option<String>,
    statuses: Vec<Status>,
    /// A cycle narrows the list to what was committed to that time box.
    cycle: Option<String>,
    title: String,
    empty_note: Option<String>,
    /// The inbox is a feed of comments, not a filtered list of issues.
    inbox: bool,
}

/// A month grid for choosing any due date.
struct DuePicker {
    number: u32,
    year: i32,
    month: u32,
    pos: egui::Pos2,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Target {
    Status(u32),
    Priority(u32),
    Assignee(u32),
    Project(u32),
    Labels(u32),
    Due(u32),
    Estimate(u32),
    Cycle(u32),
    /// Bulk menus act on every issue in the multi selection.
    BulkStatus,
    BulkPriority,
    BulkAssignee,
    BulkCycle,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum MenuKind {
    GroupBy,
    Display,
    FilterLabel,
    FilterStatus,
    FilterAssignee,
    FilterCycle,
    Workspace,
}

struct Menu {
    pos: egui::Pos2,
    target: Option<Target>,
    kind: Option<MenuKind>,
}

/// The small "type a name" dialog, used for projects, labels and saved views.
#[derive(Clone, Copy, PartialEq, Eq)]
enum MakeKind {
    Project,
    Label,
    View,
    Cycle,
}

#[derive(Clone)]
struct Make {
    kind: MakeKind,
    name: String,
    extra: String,
    swatch: usize,
    focus: bool,
}

/// What a rename dialog is renaming.
#[derive(Clone, Copy, PartialEq, Eq)]
enum RenameKind {
    Project,
    Label,
}

#[derive(Clone)]
struct Rename {
    kind: RenameKind,
    /// The current name, kept while the person types a new one.
    old: String,
    text: String,
}

struct NewIssue {
    title: String,
    description: String,
    project: usize,
    /// Set when the dialog is making a sub-issue rather than a top level one.
    parent: Option<u32>,
    status: Status,
    priority: Priority,
    assignee: Option<String>,
    labels: Vec<String>,
    focus: bool,
}

struct Shot {
    path: Option<PathBuf>,
    frames: u32,
    requested: bool,
    written: bool,
}

pub struct Hoopoe {
    store: Store,
    scope: Scope,
    group: GroupBy,
    /// The same issues, drawn as a list or as a board.
    view: View,
    /// The issue in the air while a card is dragged between columns.
    drag: Option<u32>,
    /// Where each board column was painted this frame, for drop targets.
    board_cols: Vec<(BoardTarget, Rect)>,
    filter: Filter,
    selected: Option<u32>,
    /// Extra issues picked with Ctrl or Shift, so a few can be changed at once.
    multi: Vec<u32>,
    /// The last row clicked, so Shift can pick a run of rows from it.
    anchor: Option<u32>,
    /// The draft in the detail panel's "add a sub-issue" field.
    sub_draft: String,
    search: String,
    search_focus: bool,
    /// The draft in the detail panel's comment box. Kept apart from `search`
    /// so typing a comment never filters the list behind it.
    comment: String,
    collapsed: HashSet<String>,
    /// Parents whose sub-issues are folded away in the list.
    collapsed_kids: HashSet<u32>,
    show_completed: bool,
    create: Option<NewIssue>,
    make: Option<Make>,
    palette: Option<String>,
    palette_focus: bool,
    palette_index: usize,
    menu: Option<Menu>,
    /// A rename dialog for a project or a label, with the text being typed.
    renaming: Option<Rename>,
    /// A small calendar for picking any due date.
    due_picker: Option<DuePicker>,
    /// An issue waiting for the person to confirm deleting it.
    confirm_delete: Option<u32>,
    /// True while the app asks whether to go back to the sample workspace.
    confirm_reset: bool,
    menu_opened_frame: u64,
    create_opened_frame: u64,
    make_opened_frame: u64,
    palette_opened_frame: u64,
    frame: u64,
    sidebar_open: bool,
    dirty: bool,
    last_saved: i64,
    shot: Shot,
    toast: Option<(String, f64)>,
    /// Set when selection changed programmatically, so the row scrolls into view.
    scroll_to_selected: bool,
    /// Where each named control was drawn this frame, for the end-to-end
    /// tests: they click the real coordinates the app painted.
    hits: HashMap<String, Rect>,
    /// The entries a menu painted this frame, by their visible words.
    menu_rects: Vec<(String, Rect)>,
    /// When set, the app is being driven by the tests: it must not write the
    /// person's saved workspace.
    offline: bool,
}

impl Hoopoe {
    /// Builds an app around a known store, for tests.
    fn for_test(store: Store) -> Self {
        let selected = store.issues.first().map(|i| i.number);
        let app = Self {
            store,
            scope: Scope::All,
            group: GroupBy::Status,
            view: View::List,
            drag: None,
            board_cols: Vec::new(),
            filter: Filter {
                title: "All issues".into(),
                ..Default::default()
            },
            selected,
            multi: Vec::new(),
            anchor: None,
            sub_draft: String::new(),
            search: String::new(),
            search_focus: false,
            comment: String::new(),
            collapsed: HashSet::new(),
            collapsed_kids: HashSet::new(),
            show_completed: true,
            create: None,
            make: None,
            palette: None,
            palette_focus: false,
            palette_index: 0,
            menu: None,
            renaming: None,
            due_picker: None,
            confirm_delete: None,
            confirm_reset: false,
            menu_opened_frame: 0,
            create_opened_frame: 0,
            make_opened_frame: 0,
            palette_opened_frame: 0,
            frame: 0,
            sidebar_open: true,
            dirty: false,
            last_saved: 0,
            shot: Shot {
                path: None,
                frames: 0,
                requested: false,
                written: false,
            },
            toast: None,
            scroll_to_selected: false,
            hits: HashMap::new(),
            menu_rects: Vec::new(),
            offline: true,
        };
        app
    }

    /// Builds an app with no saved workspace behind it, so a test can drive the
    /// real window without touching the person's own issues.
    pub fn seeded_offline() -> Self {
        Self::for_store(Store::seed())
    }

    /// Builds an app over a given workspace, offline: nothing is written to
    /// disk, which is what a test and a picture run both want.
    pub fn for_store(store: Store) -> Self {
        let mut app = Self::for_test(store);
        app.offline = true;
        app
    }

    /// Records where a named control was painted, so the end-to-end tests can
    /// click the same spot a person would.
    fn remember(&mut self, name: &str, rect: Rect) {
        self.hits.insert(name.to_string(), rect);
    }

    /// Where a named control was last painted.
    pub fn hit(&self, name: &str) -> Option<Rect> {
        self.hits.get(name).copied()
    }

    /// The names of every control painted in the last frame.
    pub fn hit_names(&self) -> Vec<String> {
        let mut v: Vec<String> = self.hits.keys().cloned().collect();
        v.sort();
        v
    }

    pub fn menu_labels(&self) -> Vec<String> {
        self.menu_rects.iter().map(|(l, _)| l.clone()).collect()
    }

    pub fn palette_text(&self) -> Option<String> {
        self.palette.clone()
    }

    /// The screen rectangle a menu entry was painted in, so a test can click the
    /// words a person reads.
    pub fn menu_rect(&self, text: &str) -> Option<Rect> {
        self.menu_rects
            .iter()
            .find(|(label, _)| label == text)
            .map(|(_, r)| *r)
    }

    /// Marks the app as driven by the tests, so it never writes the saved
    /// workspace while a test runs.
    pub fn begin_offline(&mut self) {
        self.offline = true;
    }

    /// The issue the detail panel is showing.
    pub fn selected(&self) -> Option<u32> {
        self.selected
    }

    /// Closes the detail panel, so a test can start from the bare list.
    pub fn app_deselect(&mut self) {
        self.selected = None;
    }

    pub fn store(&self) -> &Store {
        &self.store
    }

    /// The issues picked with Ctrl or Shift as well as the open one.
    pub fn picked_issues(&self) -> Vec<u32> {
        self.picked()
    }

    /// The draft in the sub-issue field, so a test can see it took the text.
    pub fn sub_draft(&self) -> &str {
        &self.sub_draft
    }

    pub fn filter_title(&self) -> &str {
        &self.filter.title
    }

    /// True while the board is the view on screen.
    pub fn board_open(&self) -> bool {
        self.view == View::Board
    }

    pub fn new(shot_path: Option<PathBuf>, shooting: bool) -> Self {
        // A --screenshot run must be repeatable and must never touch the
        // person's own workspace: it always starts from the sample workspace
        // and never writes over the saved one.
        let (store, first_run) = if shooting {
            (Store::seed(), false)
        } else {
            match model::load() {
                Some(s) => (s, false),
                None => (Store::seed(), true),
            }
        };
        if first_run {
            // Keep the starting workspace on disk so edits have something to
            // build on, and so a reopened app looks the same.
            model::save(&store);
        }
        let selected = store.issues.first().map(|i| i.number);
        let mut app = Self {
            store,
            scope: Scope::All,
            group: GroupBy::Status,
            view: View::List,
            drag: None,
            board_cols: Vec::new(),
            filter: Filter {
                title: "All issues".into(),
                ..Default::default()
            },
            selected,
            multi: Vec::new(),
            anchor: selected,
            sub_draft: String::new(),
            search: String::new(),
            search_focus: false,
            comment: String::new(),
            collapsed: HashSet::new(),
            collapsed_kids: HashSet::new(),
            show_completed: true,
            create: None,
            make: None,
            palette: None,
            palette_focus: false,
            palette_index: 0,
            menu: None,
            renaming: None,
            due_picker: None,
            confirm_delete: None,
            confirm_reset: false,
            menu_opened_frame: 0,
            create_opened_frame: 0,
            make_opened_frame: 0,
            palette_opened_frame: 0,
            frame: 0,
            sidebar_open: true,
            dirty: false,
            last_saved: 0,
            shot: Shot {
                path: shot_path,
                frames: 0,
                requested: false,
                written: false,
            },
            toast: None,
            scroll_to_selected: false,
            hits: HashMap::new(),
            menu_rects: Vec::new(),
            offline: shooting,
        };
        if shooting {
            // Screenshots should show the list with an issue open, which is how
            // the app looks in normal use.
            app.group = GroupBy::Status;
        }
        // Optional: a state to pose for a screenshot, used when checking the
        // menus and dialogs look right.
        if let Ok(pose) = std::env::var("HOOPOE_POSE") {
            match pose.as_str() {
                "menu" => {
                    app.menu = Some(Menu {
                        pos: egui::pos2(1200.0, 330.0),
                        target: Some(Target::Status(101)),
                        kind: None,
                    });
                }
                "group" => {
                    app.menu = Some(Menu {
                        pos: egui::pos2(1100.0, 190.0),
                        target: None,
                        kind: Some(MenuKind::GroupBy),
                    });
                }
                "create" => {
                    app.create_opened_frame = u64::MAX;
                    app.create = Some(NewIssue {
                        title: "Audit the metrics table".into(),
                        description: String::new(),
                        project: 0,
                        parent: None,
                        status: Status::Todo,
                        priority: Priority::Medium,
                        assignee: Some(app.store.me.clone()),
                        labels: Vec::new(),
                        focus: false,
                    });
                }
                "make" => {
                    app.make_opened_frame = u64::MAX;
                    app.make = Some(Make {
                        kind: MakeKind::Project,
                        name: "Website refresh".into(),
                        extra: "WEB".into(),
                        swatch: 1,
                        focus: false,
                    });
                }
                "palette" => {
                    app.palette_opened_frame = u64::MAX;
                    app.palette = Some("glyph".into());
                    app.palette_focus = false;
                }
                "board" => {
                    app.group = GroupBy::Status;
                    app.view = View::Board;
                }
                "inbox" => {
                    app.filter = Filter {
                        title: "Inbox".into(),
                        inbox: true,
                        ..Default::default()
                    };
                }
                "workspace" => {
                    app.menu_opened_frame = u64::MAX;
                    app.menu = Some(Menu {
                        pos: egui::pos2(24.0, 54.0),
                        target: None,
                        kind: Some(MenuKind::Workspace),
                    });
                }
                "reset" => {
                    app.confirm_reset = true;
                }
                "calendar" => {
                    let (y, m) = model::year_month(model::today_days());
                    app.due_picker = Some(DuePicker {
                        number: 101,
                        year: y,
                        month: m,
                        pos: egui::pos2(1240.0, 250.0),
                    });
                }
                _ => {}
            }
        }
        app
    }

    /// Moves the selection one row through the visible list.
    fn step_selection(&mut self, delta: i32) {
        let list = self.visible();
        if list.is_empty() {
            return;
        }
        let len = list.len();
        let next = match self.selected.and_then(|n| list.iter().position(|i| i.number == n)) {
            Some(i) if delta > 0 => (i + 1).min(len - 1),
            Some(i) => i.saturating_sub(1),
            None if delta > 0 => 0,
            None => len - 1,
        };
        self.selected = Some(list[next].number);
    }

    fn mark_dirty(&mut self) {
        self.dirty = true;
        self.last_saved = self.store.issues.len() as i64;
    }

    // ---------------- filtering ----------------

    fn matches(&self, issue: &Issue) -> bool {
        if self.filter.inbox {
            return false;
        }
        if !self.show_completed && matches!(issue.status, Status::Done | Status::Canceled) {
            return false;
        }
        match self.scope {
            Scope::All => {}
            Scope::Active => {
                if !matches!(issue.status, Status::InProgress | Status::InReview | Status::Todo) {
                    return false;
                }
            }
            Scope::Backlog => {
                if !matches!(issue.status, Status::Backlog) {
                    return false;
                }
            }
        }
        if let Some(p) = &self.filter.project {
            if &issue.project != p {
                return false;
            }
        }
        if let Some(l) = &self.filter.label {
            if !issue.labels.iter().any(|x| x == l) {
                return false;
            }
        }
        if let Some(a) = &self.filter.assignee {
            if issue.assignee.as_deref() != Some(a.as_str()) {
                return false;
            }
        }
        if !self.filter.statuses.is_empty() && !self.filter.statuses.contains(&issue.status) {
            return false;
        }
        if let Some(c) = &self.filter.cycle {
            if issue.cycle.as_deref() != Some(c.as_str()) {
                return false;
            }
        }
        let q = self.search.trim().to_lowercase();
        if !q.is_empty() {
            let key = issue.key(&self.prefix_for(&issue.project));
            let hay = format!(
                "{} {} {} {} {}",
                key,
                issue.title,
                issue.description,
                issue.labels.join(" "),
                issue.assignee.clone().unwrap_or_default()
            )
            .to_lowercase();
            if !hay.contains(&q) {
                return false;
            }
        }
        true
    }

    /// How deep an issue sits: zero for a top level issue, one for a
    /// sub-issue, two for a sub-sub-issue.
    fn depth_of(&self, issue: &Issue) -> usize {
        let mut depth = 0;
        let mut cur = issue.parent;
        while let Some(n) = cur {
            depth += 1;
            if depth > 8 {
                break;
            }
            cur = self
                .store
                .issues
                .iter()
                .find(|i| i.number == n)
                .and_then(|i| i.parent);
        }
        depth
    }

    fn prefix_for(&self, project: &str) -> String {
        self.store
            .project(project)
            .map(|p| p.key.clone())
            .unwrap_or_else(|| "ISS".into())
    }

    /// The number a row should show: unread comments since the inbox was last
    /// opened.
    fn unread_count(&self) -> usize {
        self.store
            .activity()
            .iter()
            .filter(|a| a.day > self.store.inbox_seen && a.author != self.store.me)
            .count()
    }

    fn open_inbox(&mut self) {
        self.filter = Filter {
            title: "Inbox".into(),
            inbox: true,
            ..Default::default()
        };
        self.scope = Scope::All;
        self.selected = None;
        self.store.inbox_seen = model::today_days();
        self.dirty = true;
    }

    /// Applies a saved view: its label, its statuses, its project and whether
    /// it is limited to the current person.
    fn open_view(&mut self, name: &str) {
        let Some(view) = self.store.views.iter().find(|v| v.name == name).cloned() else {
            return;
        };
        self.filter = Filter {
            title: view.name.clone(),
            label: view.filter_label.clone(),
            statuses: view.filter_status.clone(),
            project: view.project.clone(),
            assignee: if view.mine {
                Some(self.store.me.clone())
            } else {
                None
            },
            ..Default::default()
        };
        self.scope = Scope::All;
        self.selected = None;
    }

    /// Saves the filters currently in force as a named view, so the person can
    /// come back to the same list.
    fn save_current_view(&mut self, name: &str) -> bool {
        let name = name.trim().to_string();
        if name.is_empty() {
            return false;
        }
        let mine = self.filter.assignee.as_deref() == Some(self.store.me.as_str());
        let view = model::SavedView {
            name: name.clone(),
            filter_label: self.filter.label.clone(),
            filter_status: self.filter.statuses.clone(),
            project: self.filter.project.clone(),
            mine,
        };
        if !self.store.add_view(view) {
            return false;
        }
        self.filter.title = name;
        self.dirty = true;
        true
    }

    fn visible(&self) -> Vec<Issue> {
        let mut list: Vec<Issue> = self
            .store
            .issues
            .iter()
            .filter(|i| self.matches(i))
            .cloned()
            .collect();
        match self.group {
            GroupBy::Status => list.sort_by_key(|i| (i.status.order(), i.priority.order())),
            GroupBy::Priority => list.sort_by_key(|i| (i.priority.order(), i.status.order())),
            GroupBy::Project => list.sort_by(|a, b| a.project.cmp(&b.project).then(a.status.order().cmp(&b.status.order()))),
            GroupBy::None => list.sort_by_key(|i| std::cmp::Reverse(i.updated)),
        }
        list
    }

    fn groups(&self, list: &[Issue]) -> Vec<(String, Option<Status>, Vec<Issue>)> {
        // A folded parent hides the issues under it, the way a nested list
        // folds: the run is hidden at any depth, not only the direct children.
        let hidden = |issue: &Issue| {
            let mut cur = issue.parent;
            let mut guard = 0;
            while let Some(n) = cur {
                if self.collapsed_kids.contains(&n) {
                    return true;
                }
                cur = self.store.issues.iter().find(|i| i.number == n).and_then(|i| i.parent);
                guard += 1;
                if guard > 8 {
                    break;
                }
            }
            false
        };
        let mut out: Vec<(String, Option<Status>, Vec<Issue>)> = Vec::new();
        match self.group {
            GroupBy::Status => {
                let mut ordered = Status::ALL;
                ordered.sort_by_key(|s| s.order());
                for s in ordered {
                    let items: Vec<Issue> = list
                        .iter()
                        .filter(|i| i.status == s && !hidden(i))
                        .cloned()
                        .collect();
                    out.push((s.label().to_string(), Some(s), items));
                }
            }
            GroupBy::Priority => {
                for p in Priority::ALL {
                    let items: Vec<Issue> = list
                        .iter()
                        .filter(|i| i.priority == p && !hidden(i))
                        .cloned()
                        .collect();
                    out.push((p.label().to_string(), None, items));
                }
            }
            GroupBy::Project => {
                for p in &self.store.projects {
                    let items: Vec<Issue> = list
                        .iter()
                        .filter(|i| i.project == p.name && !hidden(i))
                        .cloned()
                        .collect();
                    out.push((p.name.clone(), None, items));
                }
            }
            GroupBy::None => out.push((
                "All issues".into(),
                None,
                list.iter().filter(|i| !hidden(i)).cloned().collect(),
            )),
        }
        out
    }

    // ---------------- mutations ----------------

    fn create_issue(&mut self) {
        let Some(draft) = self.create.take() else { return };
        let title = draft.title.trim().to_string();
        if title.is_empty() {
            self.create = Some(draft);
            return;
        }
        let number = self.store.take_number();
        let project = self.store.projects[draft.project.min(self.store.projects.len() - 1)]
            .name
            .clone();
        let today = model::today_days();
        let issue = Issue {
            number,
            title,
            description: draft.description.trim().to_string(),
            status: draft.status,
            priority: draft.priority,
            assignee: draft.assignee,
            labels: draft.labels,
            project,
            due: None,
            estimate: None,
            created: today,
            updated: today,
            comments: Vec::new(),
            parent: draft.parent,
            cycle: None,
        };
        self.store.issues.insert(0, issue);
        self.selected = Some(number);
        self.scroll_to_selected = true;
        self.scope = Scope::All;
        self.filter = Filter { title: "All issues".into(), ..Default::default() };
        self.mark_dirty();
        self.toast = Some(("Issue created".into(), 0.0));
    }

    fn open_new_issue(&mut self) {
        self.create_opened_frame = self.frame;
        // A new issue lands in the project the list is showing, when it is
        // showing one; otherwise in the first project.
        let project = self
            .filter
            .project
            .as_ref()
            .and_then(|name| self.store.projects.iter().position(|p| &p.name == name))
            .unwrap_or(0);
        self.create = Some(NewIssue {
            title: String::new(),
            description: String::new(),
            project,
            parent: None,
            status: Status::Todo,
            priority: Priority::None,
            assignee: Some(self.store.me.clone()),
            labels: Vec::new(),
            focus: true,
        });
    }

    fn open_make(&mut self, kind: MakeKind) {
        self.make_opened_frame = self.frame;
        let swatch = match kind {
            MakeKind::Project => self.store.projects.len() % SWATCHES.len(),
            MakeKind::Label => self.store.labels.len() % SWATCHES.len(),
            MakeKind::View => 0,
            MakeKind::Cycle => 0,
        };
        self.make = Some(Make {
            kind,
            name: String::new(),
            extra: String::new(),
            swatch,
            focus: true,
        });
    }

    /// Commits the small name dialog. Returns true when something was created.
    fn commit_make(&mut self) -> bool {
        let Some(draft) = self.make.clone() else {
            return false;
        };
        let rgb = SWATCHES[draft.swatch.min(SWATCHES.len() - 1)];
        match draft.kind {
            MakeKind::Project => {
                if self.store.add_project(&draft.name, &draft.extra, rgb) {
                    let name = draft.name.trim().to_string();
                    self.make = None;
                    self.filter = Filter {
                        title: name.clone(),
                        project: Some(name),
                        ..Default::default()
                    };
                    self.scope = Scope::All;
                    self.selected = None;
                    self.dirty = true;
                    self.toast = Some(("Project created".into(), 0.0));
                    true
                } else {
                    false
                }
            }
            MakeKind::Label => {
                if self.store.add_label(&draft.name, rgb) {
                    self.make = None;
                    self.dirty = true;
                    self.toast = Some(("Label created".into(), 0.0));
                    true
                } else {
                    false
                }
            }
            MakeKind::View => {
                if self.save_current_view(&draft.name) {
                    self.make = None;
                    self.dirty = true;
                    self.toast = Some(("View saved".into(), 0.0));
                    true
                } else {
                    false
                }
            }
            MakeKind::Cycle => {
                let today = model::today_days();
                if self.store.add_cycle(&draft.name, today, today + 13) {
                    let name = draft.name.trim().to_string();
                    self.make = None;
                    self.filter = Filter {
                        title: name.clone(),
                        cycle: Some(name),
                        ..Default::default()
                    };
                    self.scope = Scope::All;
                    self.selected = None;
                    self.dirty = true;
                    self.toast = Some(("Cycle started".into(), 0.0));
                    true
                } else {
                    false
                }
            }
        }
    }

    /// Deletes the issue the person confirmed, and clears the selection.
    fn delete_issue(&mut self, number: u32) {
        let gone = self.store.remove_issue_tree(number);
        if gone > 0 {
            if self.selected == Some(number) {
                self.selected = None;
            }
            self.multi.retain(|n| self.store.issue_index(*n).is_some());
            self.dirty = true;
            let note = if gone > 1 {
                format!("Issue and {} sub-issues deleted", gone - 1)
            } else {
                "Issue deleted".into()
            };
            self.toast = Some((note, 0.0));
        }
        self.confirm_delete = None;
    }

    // ---------------- ui: top bar ----------------

    fn top_bar(&mut self, ui: &mut Ui) {
        let h = 40.0;
        let rect = Rect::from_min_size(ui.min_rect().min, vec2(ui.available_width(), h));
        let p = ui.painter();
        p.rect_filled(rect, CornerRadius::ZERO, Color32::from_rgb(11, 12, 14));
        p.line_segment(
            [pos2(rect.min.x, rect.max.y - 0.5), pos2(rect.max.x, rect.max.y - 0.5)],
            Stroke::new(1.0_f32, BORDER_SOFT),
        );

        let mut child = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(rect.shrink2(vec2(12.0, 0.0)))
                .layout(Layout::left_to_right(Align::Center)),
        );
        child.set_height(h);

        // workspace mark
        let (mark_rect, _) = child.allocate_exact_size(vec2(18.0, 18.0), Sense::hover());
        child.painter().rect_filled(
            mark_rect,
            CornerRadius::same(4),
            Color32::from_rgb(104, 92, 226),
        );
        child.painter().text(
            mark_rect.center(),
            Align2::CENTER_CENTER,
            "K",
            FontId::proportional(11.0),
            Color32::WHITE,
        );
        child.add_space(6.0);

        let ws = child.add(
            egui::Label::new(RichText::new(self.store.workspace.clone()).size(12.5).color(TEXT))
                .selectable(false)
                .sense(Sense::click()),
        );
        let ws = ws.interact(Sense::click());
        self.remember("workspace", ws.rect);
        icons::chevron(&mut child, false, 12.0);
        if ws.hovered() {
            child.painter().rect_filled(
                Rect::from_center_size(ws.rect.center(), ws.rect.size() + vec2(8.0, 4.0)),
                CornerRadius::same(4),
                BG_HOVER,
            );
        }
        if ws.clicked() {
            self.menu_opened_frame = self.frame;
            self.menu = Some(Menu {
                pos: pos2(ws.rect.min.x, ws.rect.max.y + 6.0),
                target: None,
                kind: Some(MenuKind::Workspace),
            });
        }

        child.add_space(7.0);
        let sep = Rect::from_center_size(
            pos2(child.cursor().min.x, rect.center().y),
            vec2(1.0, 14.0),
        );
        child.painter().rect_filled(sep, CornerRadius::ZERO, BORDER);
        child.add_space(9.0);

        // breadcrumb: the project being shown, or the view's own name
        let crumb_color = TEXT_DIM;
        let crumb = self
            .filter
            .project
            .clone()
            .or_else(|| {
                // a label or a view names itself in the second position
                if self.filter.title != "All issues" {
                    Some(self.filter.title.clone())
                } else {
                    self.store.projects.first().map(|p| p.name.clone())
                }
            })
            .unwrap_or_else(|| "Workspace".into());
        let c1 = child.add(
            egui::Label::new(RichText::new(crumb).size(12.5).color(crumb_color))
                .selectable(false)
                .sense(Sense::click()),
        );
        if c1.hovered() {
            child.painter().rect_filled(
                Rect::from_center_size(c1.rect.center(), c1.rect.size() + vec2(8.0, 4.0)),
                CornerRadius::same(4),
                BG_HOVER,
            );
        }
        let c1 = c1.interact(Sense::click());
        self.remember("breadcrumb", c1.rect);
        if c1.clicked() {
            self.filter = Filter {
                title: "All issues".into(),
                ..Default::default()
            };
            self.scope = Scope::All;
        }
        child.add_space(3.0);
        icons::chevron(&mut child, false, 12.0);
        child.add_space(3.0);
        child.add(
            egui::Label::new(RichText::new("Issues").size(12.5).color(TEXT)).selectable(false),
        );

        // right side
        let right_w = 300.0;
        let right_rect = Rect::from_min_max(
            pos2(rect.max.x - right_w, rect.min.y),
            pos2(rect.max.x - 10.0, rect.max.y),
        );
        let mut right = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(right_rect)
                .layout(Layout::right_to_left(Align::Center)),
        );
        right.set_height(h);

        let me = self.store.me.clone();
        let (initials, color) = self
            .store
            .member(&me)
            .map(|m| (m.initials.clone(), m.color()))
            .unwrap_or(("SM".into(), ACCENT));
        icons::avatar(&mut right, &me, &initials, color, 22.0);
        right.add_space(6.0);
        if self.icon_button(&mut right, IconKind::Search, "Search  (Ctrl K)").clicked() {
            self.palette = Some(String::new());
            self.palette_focus = true;
        }
        if self.icon_button(&mut right, IconKind::Filter, "Display options").clicked() {
            let r = right.min_rect();
            self.menu_opened_frame = self.frame;
                    self.menu = Some(Menu {
                pos: pos2(r.max.x - 200.0, r.max.y + 4.0),
                target: None,
                kind: Some(MenuKind::Display),
            });
        }
    }

    // ---------------- ui: sidebar ----------------

    fn sidebar(&mut self, ui: &mut Ui) {
        // The list of sections can be taller than a short window, so it
        // scrolls; the footer keeps its own strip at the bottom.
        let bottom_h = 34.0;
        let body_h = (ui.available_height() - bottom_h).max(80.0);
        egui::ScrollArea::vertical()
            .max_height(body_h)
            .auto_shrink([false, false])
            .show(ui, |ui| {
        ui.add_space(10.0);
        ui.horizontal(|ui| {
            ui.add_space(14.0);
            ui.add(
                egui::Label::new(RichText::new("Workspace").size(11.0).color(TEXT_FAINT))
                    .selectable(false),
            );
        });
        ui.add_space(4.0);

        let nav = [
            ("All issues", IconKind::List),
            ("My issues", IconKind::User),
            ("Inbox", IconKind::Inbox),
        ];
        for (label, icon) in nav {
            let active = self.filter.title == label;
            let badge = if label == "Inbox" {
                self.unread_count()
            } else {
                0
            };
            let count = if label == "Inbox" {
                Some(badge)
            } else {
                None
            };
            let resp = self.sidebar_row(ui, icon, label, count, active, 0.0);
            self.remember(&format!("nav:{}", label.to_lowercase().replace(' ', "-")), resp.rect);
            if resp.clicked() {
                match label {
                    "All issues" => {
                        self.filter = Filter { title: "All issues".into(), ..Default::default() };
                        self.scope = Scope::All;
                        self.selected = None;
                    }
                    "My issues" => {
                        let me = self.store.me.clone();
                        self.filter = Filter {
                            title: "My issues".into(),
                            assignee: Some(me),
                            ..Default::default()
                        };
                        self.scope = Scope::All;
                        self.selected = None;
                    }
                    _ => self.open_inbox(),
                }
            }
        }

        ui.add_space(14.0);
        ui.horizontal(|ui| {
            ui.add_space(14.0);
            ui.add(
                egui::Label::new(RichText::new("Projects").size(11.0).color(TEXT_FAINT))
                    .selectable(false),
            );
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(12.0);
                let r = self.small_plus(ui);
                self.remember("new-project", r.rect);
                if r.clicked() {
                    self.open_make(MakeKind::Project);
                }
            });
        });
        ui.add_space(2.0);

        let projects = self.store.projects.clone();
        for project in &projects {
            let active = self.filter.project.as_deref() == Some(project.name.as_str());
            let count = self.store.issues.iter().filter(|i| i.project == project.name).count();
            let resp = self.sidebar_row(
                ui,
                IconKind::Project(project.color()),
                &project.name,
                Some(count),
                active,
                0.0,
            );
            let key = format!("project:{}", project.name);
            self.remember(&key, resp.rect);
            if resp.clicked() {
                self.filter = Filter {
                    title: project.name.clone(),
                    project: Some(project.name.clone()),
                    ..Default::default()
                };
                self.scope = Scope::All;
                self.selected = None;
            }
            resp.context_menu(|ui| {
                menu_header(ui, &project.name);
                if menu_item(ui, "New issue here", false, None).clicked() {
                    self.open_new_issue();
                    if let Some(draft) = self.create.as_mut() {
                        if let Some(i) = self
                            .store
                            .projects
                            .iter()
                            .position(|p| p.name == project.name)
                        {
                            draft.project = i;
                        }
                    }
                    ui.close_menu();
                }
                if menu_item(ui, "Rename project…", false, None).clicked() {
                    self.renaming = Some(Rename {
                        kind: RenameKind::Project,
                        old: project.name.clone(),
                        text: project.name.clone(),
                    });
                    ui.close_menu();
                }
                if menu_item(ui, "Delete project", false, None).clicked() {
                    let fallback = self
                        .store
                        .projects
                        .iter()
                        .find(|p| p.name != project.name)
                        .map(|p| p.name.clone())
                        .unwrap_or_default();
                    if !fallback.is_empty()
                        && self.store.remove_project(&project.name, &fallback)
                    {
                        if self.filter.project.as_deref() == Some(project.name.as_str()) {
                            self.filter = Filter {
                                title: "All issues".into(),
                                ..Default::default()
                            };
                        }
                        self.dirty = true;
                        self.toast = Some(("Project deleted".into(), 0.0));
                    }
                    ui.close_menu();
                }
            });
        }

        ui.add_space(14.0);
        ui.horizontal(|ui| {
            ui.add_space(14.0);
            ui.add(
                egui::Label::new(RichText::new("Views").size(11.0).color(TEXT_FAINT))
                    .selectable(false),
            );
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(12.0);
                let r = self.small_plus(ui);
                self.remember("new-view", r.rect);
                if r.clicked() {
                    self.open_make(MakeKind::View);
                }
            });
        });
        ui.add_space(2.0);
        let views = self.store.views.clone();
        for view in &views {
            let active = self.filter.title == view.name;
            let me = self.store.me.clone();
            let count = self
                .store
                .issues
                .iter()
                .filter(|i| {
                    if view.mine && i.assignee.as_deref() != Some(me.as_str()) {
                        return false;
                    }
                    if let Some(p) = &view.project {
                        if &i.project != p {
                            return false;
                        }
                    }
                    match (&view.filter_label, view.filter_status.is_empty()) {
                        (Some(l), true) => i.labels.contains(l),
                        (Some(l), false) => {
                            i.labels.contains(l) && view.filter_status.contains(&i.status)
                        }
                        (None, false) => view.filter_status.contains(&i.status),
                        (None, true) => true,
                    }
                })
                .count();
            let resp = self.sidebar_row(ui, IconKind::View, &view.name, Some(count), active, 8.0);
            self.remember(&format!("view:{}", view.name), resp.rect);
            if resp.clicked() {
                self.open_view(&view.name);
            }
            resp.context_menu(|ui| {
                menu_header(ui, &view.name);
                if menu_item(ui, "Open view", false, None).clicked() {
                    self.open_view(&view.name);
                    ui.close_menu();
                }
                if menu_item(ui, "Delete view", false, None).clicked() {
                    if self.store.remove_view(&view.name) {
                        if self.filter.title == view.name {
                            self.filter = Filter {
                                title: "All issues".into(),
                                ..Default::default()
                            };
                        }
                        self.dirty = true;
                        self.toast = Some(("View deleted".into(), 0.0));
                    }
                    ui.close_menu();
                }
            });
        }

        ui.add_space(14.0);
        ui.horizontal(|ui| {
            ui.add_space(14.0);
            ui.add(
                egui::Label::new(RichText::new("Cycles").size(11.0).color(TEXT_FAINT))
                    .selectable(false),
            );
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(12.0);
                let r = self.small_plus(ui);
                self.remember("new-cycle", r.rect);
                if r.clicked() {
                    self.open_make(MakeKind::Cycle);
                }
            });
        });
        ui.add_space(2.0);
        let cycles = self.store.cycles.clone();
        for cycle in &cycles {
            let active = self.filter.cycle.as_deref() == Some(cycle.name.as_str());
            let count = self
                .store
                .issues
                .iter()
                .filter(|i| i.cycle.as_deref() == Some(cycle.name.as_str()))
                .count();
            let resp = self.sidebar_row(
                ui,
                IconKind::Cycle(cycle.closed),
                &cycle.name,
                Some(count),
                active,
                8.0,
            );
            self.remember(&format!("cycle:{}", cycle.name), resp.rect);
            let resp = resp.on_hover_text(format!(
                "{} – {} · {}",
                model::format_day(cycle.start),
                model::format_day(cycle.end),
                cycle.status_label()
            ));
            if resp.clicked() {
                self.filter = Filter {
                    title: cycle.name.clone(),
                    cycle: Some(cycle.name.clone()),
                    ..Default::default()
                };
                self.scope = Scope::All;
                self.selected = None;
            }
            resp.context_menu(|ui| {
                menu_header(ui, &cycle.name);
                ui.add(
                    egui::Label::new(
                        RichText::new(format!(
                            "{} – {} · {}",
                            model::format_day(cycle.start),
                            model::format_day(cycle.end),
                            cycle.status_label()
                        ))
                        .size(10.5)
                        .color(TEXT_FAINT),
                    )
                    .selectable(false),
                );
                ui.add_space(3.0);
                if menu_item(ui, "Open cycle", false, None).clicked() {
                    self.filter = Filter {
                        title: cycle.name.clone(),
                        cycle: Some(cycle.name.clone()),
                        ..Default::default()
                    };
                    self.scope = Scope::All;
                    self.selected = None;
                    ui.close_menu();
                }
                if menu_item(ui, "Delete cycle", false, None).clicked() {
                    if self.store.remove_cycle(&cycle.name) {
                        if self.filter.cycle.as_deref() == Some(cycle.name.as_str()) {
                            self.filter = Filter {
                                title: "All issues".into(),
                                ..Default::default()
                            };
                        }
                        self.dirty = true;
                        self.toast = Some(("Cycle deleted".into(), 0.0));
                    }
                    ui.close_menu();
                }
            });
        }

        ui.add_space(14.0);
        ui.horizontal(|ui| {
            ui.add_space(14.0);
            ui.add(
                egui::Label::new(RichText::new("Labels").size(11.0).color(TEXT_FAINT))
                    .selectable(false),
            );
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(12.0);
                let r = self.small_plus(ui);
                self.remember("new-label", r.rect);
                if r.clicked() {
                    self.open_make(MakeKind::Label);
                }
            });
        });
        ui.add_space(2.0);
        let labels = self.store.labels.clone();
        for label in &labels {
            let active = self.filter.label.as_deref() == Some(label.name.as_str());
            let count = self
                .store
                .issues
                .iter()
                .filter(|i| i.labels.contains(&label.name))
                .count();
            let resp = self.sidebar_row(
                ui,
                IconKind::Dot(label.color()),
                &label.name,
                Some(count),
                active,
                8.0,
            );
            self.remember(&format!("label:{}", label.name), resp.rect);
            if resp.clicked() {
                self.filter = Filter {
                    title: label.name.clone(),
                    label: Some(label.name.clone()),
                    ..Default::default()
                };
                self.scope = Scope::All;
                self.selected = None;
            }
            resp.context_menu(|ui| {
                menu_header(ui, &label.name);
                if menu_item(ui, "Rename label…", false, None).clicked() {
                    self.renaming = Some(Rename {
                        kind: RenameKind::Label,
                        old: label.name.clone(),
                        text: label.name.clone(),
                    });
                    ui.close_menu();
                }
                if menu_item(ui, "Delete label", false, None).clicked() {
                    if self.store.remove_label(&label.name) {
                        if self.filter.label.as_deref() == Some(label.name.as_str()) {
                            self.filter = Filter {
                                title: "All issues".into(),
                                ..Default::default()
                            };
                        }
                        self.dirty = true;
                        self.toast = Some(("Label deleted".into(), 0.0));
                    }
                    ui.close_menu();
                }
            });
        }

        // bottom
        });
        let bottom = Rect::from_min_size(
            pos2(ui.min_rect().min.x, ui.max_rect().max.y - bottom_h),
            vec2(ui.max_rect().width(), 34.0),
        );
        ui.painter().line_segment(
            [bottom.min, pos2(bottom.max.x, bottom.min.y)],
            Stroke::new(1.0_f32, BORDER_SOFT),
        );
        let mut b = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(bottom.shrink2(vec2(12.0, 0.0)))
                .layout(Layout::left_to_right(Align::Center)),
        );
        b.add(
            egui::Label::new(RichText::new("Hoopoe 1.0").size(11.5).color(TEXT_FAINT))
                .selectable(false),
        );
        b.with_layout(Layout::right_to_left(Align::Center), |ui| {
            ui.add(
                egui::Label::new(RichText::new("Local").size(11.5).color(TEXT_FAINT))
                    .selectable(false),
            );
        });
    }

    fn sidebar_row(
        &mut self,
        ui: &mut Ui,
        icon: IconKind,
        label: &str,
        count: Option<usize>,
        active: bool,
        indent: f32,
    ) -> egui::Response {
        let height = 27.0;
        let width = ui.available_width();
        let (rect, resp) = ui.allocate_exact_size(vec2(width, height), Sense::click());
        let p = ui.painter();
        let inner = rect.shrink2(vec2(8.0 + indent, 0.0));
        if active {
            p.rect_filled(inner, CornerRadius::same(4), BG_SELECTED);
        } else if resp.hovered() {
            p.rect_filled(inner, CornerRadius::same(4), BG_HOVER);
        }

        let icon_rect = Rect::from_center_size(
            pos2(inner.min.x + 13.0, inner.center().y),
            vec2(15.0, 15.0),
        );
        let mut icon_ui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(icon_rect)
                .layout(Layout::left_to_right(Align::Center)),
        );
        draw_icon(&mut icon_ui, icon);

        let text_color = if active { TEXT } else { TEXT_DIM };
        let text_x = icon_rect.max.x + 8.0;
        ui.painter().text(
            pos2(text_x, inner.center().y),
            Align2::LEFT_CENTER,
            label,
            FontId::proportional(12.5),
            text_color,
        );
        if let Some(c) = count {
            ui.painter().text(
                pos2(inner.max.x - 8.0, inner.center().y),
                Align2::RIGHT_CENTER,
                c.to_string(),
                FontId::proportional(11.0),
                TEXT_FAINT,
            );
        }
        resp
    }

    fn small_plus(&mut self, ui: &mut Ui) -> egui::Response {
        let (rect, resp) = ui.allocate_exact_size(vec2(16.0, 16.0), Sense::click());
        let p = ui.painter();
        if resp.hovered() {
            p.rect_filled(rect, CornerRadius::same(4), BG_HOVER);
        }
        let c = rect.center();
        let col = if resp.hovered() { TEXT } else { TEXT_FAINT };
        p.line_segment([pos2(c.x - 4.0, c.y), pos2(c.x + 4.0, c.y)], Stroke::new(1.2_f32, col));
        p.line_segment([pos2(c.x, c.y - 4.0), pos2(c.x, c.y + 4.0)], Stroke::new(1.2_f32, col));
        resp
    }

    /// Applies a click on a row: a plain click opens it and clears the set,
    /// Ctrl toggles one in the set, Shift takes the run from the last click.
    fn row_clicked(&mut self, hit: RowHit) {
        let order: Vec<u32> = self.visible().iter().map(|i| i.number).collect();
        if hit.shift {
            let from = self.anchor.unwrap_or(hit.number);
            let (a, b) = match (order.iter().position(|n| *n == from), order.iter().position(|n| *n == hit.number)) {
                (Some(a), Some(b)) => (a.min(b), a.max(b)),
                _ => (0, 0),
            };
            self.multi.clear();
            for n in &order[a..=b.min(order.len().saturating_sub(1))] {
                if Some(*n) != self.selected {
                    self.multi.push(*n);
                }
            }
            if !order.is_empty() {
                self.selected = Some(order[a]);
            }
        } else if hit.toggle {
            if self.selected == Some(hit.number) {
                // Taking the open one out of the set: the next picked row
                // becomes the one shown.
                self.selected = self.multi.first().copied();
                self.multi.retain(|n| Some(*n) != self.selected);
            } else if let Some(pos) = self.multi.iter().position(|n| *n == hit.number) {
                self.multi.remove(pos);
            } else {
                if let Some(sel) = self.selected {
                    if !self.multi.contains(&sel) {
                        self.multi.push(sel);
                    }
                }
                self.multi.retain(|n| *n != hit.number);
                self.selected = Some(hit.number);
            }
            self.anchor = Some(hit.number);
        } else {
            self.selected = Some(hit.number);
            self.multi.clear();
            self.anchor = Some(hit.number);
        }
        self.scroll_to_selected = false;
    }

    /// The bar that appears while several issues are picked.
    fn selection_bar(&mut self, ui: &mut Ui, picked: usize) {
        ui.horizontal(|ui| {
            ui.add_space(16.0);
            ui.add(
                egui::Label::new(
                    RichText::new(format!("{} selected", picked)).size(12.0).color(TEXT),
                )
                .selectable(false),
            );
            ui.add_space(8.0);
            let anchor = ui.min_rect();
            let mut wanted: Option<Target> = None;
            let mut clear = false;
            let r = self.button(ui, "Status", false);
            self.remember("bulk-status", r.rect);
            if r.clicked() {
                wanted = Some(Target::BulkStatus);
            }
            let r = self.button(ui, "Priority", false);
            self.remember("bulk-priority", r.rect);
            if r.clicked() {
                wanted = Some(Target::BulkPriority);
            }
            let r = self.button(ui, "Assignee", false);
            self.remember("bulk-assignee", r.rect);
            if r.clicked() {
                wanted = Some(Target::BulkAssignee);
            }
            let r = self.button(ui, "Cycle", false);
            self.remember("bulk-cycle", r.rect);
            if r.clicked() {
                wanted = Some(Target::BulkCycle);
            }
            let r = self.button(ui, "Clear", false);
            self.remember("bulk-clear", r.rect);
            if r.clicked() {
                clear = true;
            }
            if clear {
                self.multi.clear();
            }
            if let Some(target) = wanted {
                self.menu_opened_frame = self.frame;
                self.menu = Some(Menu {
                    pos: pos2(anchor.min.x, anchor.max.y + 4.0),
                    target: Some(target),
                    kind: None,
                });
            }

        });
    }

    // ---------------- ui: buttons ----------------

    fn button(&mut self, ui: &mut Ui, text: &str, primary: bool) -> egui::Response {
        let font = FontId::proportional(12.0);
        let galley = ui.painter().layout_no_wrap(text.to_owned(), font, TEXT);
        let pad = vec2(9.0, 4.0);
        let (rect, resp) = ui.allocate_exact_size(galley.size() + pad * 2.0, Sense::click());
        let p = ui.painter();
        let bg = if primary {
            if resp.hovered() {
                ACCENT_HOVER
            } else {
                ACCENT
            }
        } else if resp.hovered() {
            BG_HOVER
        } else {
            BG_INPUT
        };
        p.rect_filled(rect, CornerRadius::same(5), bg);
        if !primary {
            p.rect_stroke(
                rect,
                CornerRadius::same(5),
                Stroke::new(1.0_f32, BORDER),
                egui::StrokeKind::Inside,
            );
        }
        let fg = if primary { Color32::WHITE } else { TEXT_DIM };
        let fg = if resp.hovered() && !primary { TEXT } else { fg };
        p.galley(rect.min + pad, galley, fg);
        resp
    }

    fn icon_button(&mut self, ui: &mut Ui, kind: IconKind, tip: &str) -> egui::Response {
        let (rect, resp) = ui.allocate_exact_size(vec2(28.0, 26.0), Sense::click());
        let p = ui.painter();
        if resp.hovered() {
            p.rect_filled(rect, CornerRadius::same(6), BG_HOVER);
        }
        let mut icon_ui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(Rect::from_center_size(rect.center(), vec2(16.0, 16.0)))
                .layout(Layout::left_to_right(Align::Center)),
        );
        draw_icon(&mut icon_ui, kind);
        resp.on_hover_text(tip)
    }

    // ---------------- ui: issues list ----------------

    fn issues_view(&mut self, ui: &mut Ui) {
        let list = self.visible();

        // header
        ui.add_space(12.0);
        ui.horizontal(|ui| {
            ui.add_space(16.0);
            let title = self.filter.title.clone();
            ui.add(
                egui::Label::new(RichText::new(title).size(15.0).color(TEXT)).selectable(false),
            );
            ui.add_space(3.0);
            let n = if self.filter.inbox {
                self.store.activity().len()
            } else {
                list.len()
            };
            icons::pill(
                ui,
                &n.to_string(),
                TEXT_DIM,
                Color32::from_rgb(22, 23, 27),
            );
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(18.0);
                let r = self.button(ui, "New issue", true);
                self.remember("new-issue", r.rect);
                if r.clicked() {
                    self.open_new_issue();
                }
                ui.add_space(2.0);
                let r = self.button(ui, "Display", false);
                self.remember("display", r.rect);
                if r.clicked() {
                    let r = ui.min_rect();
                    self.menu_opened_frame = self.frame;
                    self.menu = Some(Menu {
                        pos: pos2(r.max.x - 190.0, r.max.y + 6.0),
                        target: None,
                        kind: Some(MenuKind::Display),
                    });
                }
                ui.add_space(2.0);
                let r = self.button(ui, "Filter", false);
                self.remember("filter", r.rect);
                if r.clicked() {
                    let r = ui.min_rect();
                    self.menu_opened_frame = self.frame;
                    self.menu = Some(Menu {
                        pos: pos2(r.max.x - 190.0, r.max.y + 6.0),
                        target: None,
                        kind: Some(MenuKind::FilterLabel),
                    });
                }
            });
        });

        ui.add_space(10.0);
        ui.horizontal(|ui| {
            ui.add_space(18.0);
            let tabs = [
                ("All", Scope::All),
                ("Active", Scope::Active),
                ("Backlog", Scope::Backlog),
            ];
            for (label, scope) in tabs {
                let selected = self.scope == scope;
                let font = FontId::proportional(12.0);
                let galley = ui.painter().layout_no_wrap(label.to_owned(), font, TEXT);
                let pad = vec2(8.0, 3.0);
                let (rect, resp) = ui.allocate_exact_size(galley.size() + pad * 2.0, Sense::click());
                self.remember(&format!("tab:{label}"), rect);
                let p = ui.painter();
                if selected {
                    p.rect_filled(rect, CornerRadius::same(4), BG_SELECTED);
                } else if resp.hovered() {
                    p.rect_filled(rect, CornerRadius::same(4), BG_HOVER);
                }
                let color = if selected { TEXT } else { TEXT_DIM };
                p.galley(rect.min + pad, galley, color);
                if resp.clicked() {
                    self.scope = scope;
                }
            }

            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(18.0);
                let r = self.button(ui, "Group", false);
                self.remember("group", r.rect);
                if r.clicked() {
                    let r = ui.min_rect();
                    self.menu_opened_frame = self.frame;
                    self.menu = Some(Menu {
                        pos: pos2(r.max.x - 190.0, r.max.y + 6.0),
                        target: None,
                        kind: Some(MenuKind::GroupBy),
                    });
                }
                ui.add_space(6.0);
                // One switch with two halves, so "List" and "Board" read as a
                // single control rather than two stray labels.
                {
                    let font = FontId::proportional(12.0);
                    let pad = vec2(9.0, 4.0);
                    let p = ui.painter();
                    let g_list = p.layout_no_wrap("List".to_owned(), font.clone(), TEXT);
                    let g_board = p.layout_no_wrap("Board".to_owned(), font.clone(), TEXT);
                    let seg = |g: &std::sync::Arc<egui::Galley>| g.size() + pad * 2.0;
                    let (w_list, w_board) = (seg(&g_list), seg(&g_board));
                    let total = vec2(w_list.x + w_board.x + 2.0, w_list.y.max(w_board.y) + 2.0);
                    let (rect, _) = ui.allocate_exact_size(total, Sense::hover());
                    let p = ui.painter();
                    p.rect_filled(rect, CornerRadius::same(6), BG_INPUT);
                    p.rect_stroke(
                        rect,
                        CornerRadius::same(6),
                        Stroke::new(1.0_f32, BORDER),
                        egui::StrokeKind::Inside,
                    );
                    let list_rect = Rect::from_min_size(rect.min + vec2(1.0, 1.0), w_list);
                    let board_rect = Rect::from_min_size(
                        pos2(list_rect.max.x, rect.min.y + 1.0),
                        w_board,
                    );
                    for (label, v, r, g) in [
                        ("List", View::List, list_rect, g_list),
                        ("Board", View::Board, board_rect, g_board),
                    ] {
                        let resp = ui.interact(r, Id::new(("viewswitch", label)), Sense::click());
                        self.remember(&format!("view:{label}"), r);
                        let p = ui.painter();
                        if self.view == v {
                            p.rect_filled(
                                r.shrink(1.0),
                                CornerRadius::same(5),
                                Color32::from_rgb(38, 39, 46),
                            );
                        } else if resp.hovered() {
                            p.rect_filled(r.shrink(1.0), CornerRadius::same(5), BG_HOVER);
                        }
                        let color = if self.view == v { TEXT } else { TEXT_DIM };
                        p.galley(r.min + pad, g, color);
                        if resp.clicked() {
                            self.view = v;
                        }
                    }
                }
                // search
                ui.add_space(4.0);
                let w = 190.0;
                let (rect, _) = ui.allocate_exact_size(vec2(w, 24.0), Sense::hover());
                self.remember("search", rect);
                ui.painter().rect_filled(rect, CornerRadius::same(6), BG_INPUT);
                ui.painter().rect_stroke(
                    rect,
                    CornerRadius::same(6),
                    Stroke::new(1.0_f32, BORDER),
                    egui::StrokeKind::Inside,
                );
                // The icon gets its own 14 px column, and the text starts after
                // it: drawing both from the same left edge put the caret on top
                // of the placeholder's first letter.
                let icon_rect = Rect::from_min_size(
                    pos2(rect.min.x + 7.0, rect.center().y - 7.0),
                    vec2(14.0, 14.0),
                );
                let mut icon_ui = ui.new_child(
                    egui::UiBuilder::new()
                        .max_rect(icon_rect)
                        .layout(Layout::left_to_right(Align::Center)),
                );
                draw_icon(&mut icon_ui, IconKind::Search);
                let text_rect = Rect::from_min_max(
                    pos2(icon_rect.max.x + 5.0, rect.min.y + 3.0),
                    pos2(rect.max.x - 6.0, rect.max.y - 3.0),
                );
                let mut inner = ui.new_child(
                    egui::UiBuilder::new()
                        .max_rect(text_rect)
                        .layout(Layout::left_to_right(Align::Center)),
                );
                let te = egui::TextEdit::singleline(&mut self.search)
                    .hint_text("Filter by text")
                    .frame(false)
                    .desired_width(text_rect.width())
                    .text_color(TEXT);
                let resp = inner.add(te);
                if self.search_focus {
                    resp.request_focus();
                    self.search_focus = false;
                }
            });
        });

        // With a set of issues picked, the toolbar becomes the set's toolbar:
        // one row that can change them all at once.
        let picked = self.picked();
        if picked.len() > 1 && !self.filter.inbox {
            ui.add_space(6.0);
            self.selection_bar(ui, picked.len());
            ui.add_space(2.0);
        }

        // What the current list is filtered to, one removable chip each.
        if self.has_filters() && !self.filter.inbox {
            ui.add_space(8.0);
            ui.horizontal_wrapped(|ui| {
                ui.add_space(18.0);
                let mut clear: Option<&str> = None;
                if let Some(p) = self.filter.project.clone() {
                    if let Some(r) = self.filter_chip(ui, "project", &p) {
                        if r.clicked() {
                            clear = Some("project");
                        }
                    }
                }
                if let Some(l) = self.filter.label.clone() {
                    if let Some(r) = self.filter_chip(ui, "label", &l) {
                        if r.clicked() {
                            clear = Some("label");
                        }
                    }
                }
                if let Some(a) = self.filter.assignee.clone() {
                    let shown = if a == self.store.me { "Assigned to me" } else { &a };
                    let shown = shown.to_string();
                    if let Some(r) = self.filter_chip(ui, "assignee", &shown) {
                        if r.clicked() {
                            clear = Some("assignee");
                        }
                    }
                }
                if let Some(c) = self.filter.cycle.clone() {
                    if let Some(r) = self.filter_chip(ui, "cycle", &c) {
                        if r.clicked() {
                            clear = Some("cycle");
                        }
                    }
                }
                for s in self.filter.statuses.clone() {
                    if let Some(r) = self.filter_chip(ui, "status", s.label()) {
                        if r.clicked() {
                            clear = Some("status");
                        }
                    }
                }
                if let Some(k) = clear {
                    match k {
                        "project" => self.filter.project = None,
                        "label" => self.filter.label = None,
                        "assignee" => self.filter.assignee = None,
                        "status" => self.filter.statuses.clear(),
                        "cycle" => self.filter.cycle = None,
                        _ => {}
                    }
                }
            });
        }

        ui.add_space(10.0);

        if self.filter.inbox {
            self.inbox_feed(ui);
            return;
        }

        if self.view == View::Board {
            self.board_view(ui);
            return;
        }

        // Column header, aligned to the same metrics as every row. The rows
        // live in a scroll area that reserves room for its bar, so the width is
        // fixed here once and handed to the rows: header and rows then share
        // exactly the same column tracks instead of each guessing.
        let inner_w = (ui.available_width() - 16.0).max(200.0);
        let cols = Columns::for_width(inner_w);
        let header_top = ui.cursor().min.y;
        ui.add_space(22.0);
        let hx = ui.min_rect().min.x + 6.0;
        let hcy = header_top + 10.0;
        let p = ui.painter();
        let hfont = FontId::proportional(10.5);
        p.text(
            pos2(hx + cols.key_x, hcy),
            Align2::LEFT_CENTER,
            "Issue",
            hfont.clone(),
            TEXT_FAINT,
        );
        if cols.labels_w > 0.0 {
            p.text(
                pos2(hx + cols.labels_x, hcy),
                Align2::LEFT_CENTER,
                "Labels",
                hfont.clone(),
                TEXT_FAINT,
            );
        }
        p.text(
            pos2(hx + cols.status_cx, hcy),
            Align2::CENTER_CENTER,
            "Status",
            hfont.clone(),
            TEXT_FAINT,
        );
        if cols.due_w > 0.0 {
            p.text(
                pos2(hx + cols.due_x + cols.due_w, hcy),
                Align2::RIGHT_CENTER,
                "Due",
                hfont.clone(),
                TEXT_FAINT,
            );
        }
        // The avatar column gets a name like every other column, so the header
        // row does not look unfinished above the circles.
        p.text(
            pos2(hx + cols.avatar_cx, hcy),
            Align2::CENTER_CENTER,
            "Who",
            hfont,
            TEXT_FAINT,
        );
        p.line_segment(
            [
                pos2(hx, header_top + 20.0),
                pos2(hx + inner_w, header_top + 20.0),
            ],
            Stroke::new(1.0_f32, BORDER_SOFT),
        );

        if let Some(note) = self.filter.empty_note.clone() {
            self.empty_state(ui, &note);
            return;
        }

        let groups: Vec<(String, Option<Status>, Vec<Issue>)> = self
            .groups(&list)
            .into_iter()
            .filter(|(_, _, items)| !items.is_empty())
            .collect();
        let mut clicked: Option<RowHit> = None;

        egui::ScrollArea::vertical()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                // Pin the content width so a row never disagrees with the
                // header about where a column starts.
                ui.set_width(inner_w);
                ui.add_space(2.0);
                if groups.is_empty() {
                    ui.add_space(40.0);
                    ui.vertical_centered(|ui| {
                        ui.add(
                            egui::Label::new(
                                RichText::new("No issues match this view").size(13.0).color(TEXT_DIM),
                            )
                            .selectable(false),
                        );
                        ui.add_space(6.0);
                        if ui
                            .add(
                                egui::Label::new(
                                    RichText::new("Clear filters").size(12.5).color(ACCENT),
                                )
                                .selectable(false)
                                .sense(Sense::click()),
                            )
                            .clicked()
                        {
                            self.search.clear();
                            self.filter = Filter { title: "All issues".into(), ..Default::default() };
                        }
                    });
                    return;
                }
                for (name, status, items) in &groups {
                    let key = format!("{}-{}", name, status.map(|s| s.label()).unwrap_or(""));
                    let open = !self.collapsed.contains(&key);
                    // Every group header carries the same 8 px of air above it,
                    // so the groups read as one rhythm from top to bottom.
                    ui.add_space(8.0);
                    let head_h = 24.0;
                    let (hrect, hresp) =
                        ui.allocate_exact_size(vec2(ui.available_width() - 36.0, head_h), Sense::click());
                    self.remember(&format!("group:{}", name), hrect);
                    let p = ui.painter();
                    let hx = hrect.min.x + 6.0;
                    if hresp.hovered() {
                        p.rect_filled(
                            Rect::from_min_max(pos2(hx - 8.0, hrect.min.y), pos2(hrect.max.x + 18.0, hrect.max.y)),
                            CornerRadius::same(4),
                            BG_HOVER,
                        );
                    }
                    let mut hui = ui.new_child(
                        egui::UiBuilder::new()
                            .max_rect(Rect::from_min_size(
                                pos2(hx, hrect.min.y),
                                vec2(hrect.width() - 20.0, head_h),
                            ))
                            .layout(Layout::left_to_right(Align::Center)),
                    );
                    icons::chevron(&mut hui, open, 13.0);
                    if let Some(s) = status {
                        icons::status_ring(&mut hui, *s, 14.0);
                        hui.add_space(2.0);
                        hui.add(
                            egui::Label::new(
                                RichText::new(s.label()).size(12.0).color(TEXT),
                            )
                            .selectable(false),
                        );
                    } else if self.group == GroupBy::Project {
                        let color = self
                            .store
                            .project(name)
                            .map(|p| p.color())
                            .unwrap_or(ACCENT);
                        icons::project_glyph(&mut hui, color, 12.0);
                        hui.add_space(2.0);
                        hui.add(
                            egui::Label::new(RichText::new(name.clone()).size(12.0).color(TEXT))
                                .selectable(false),
                        );
                    } else {
                        hui.add(
                            egui::Label::new(RichText::new(name.clone()).size(12.0).color(TEXT))
                                .selectable(false),
                        );
                    }
                    hui.add_space(4.0);
                    hui.add(
                        egui::Label::new(
                            RichText::new(items.len().to_string())
                                .size(11.5)
                                .color(TEXT_FAINT),
                        )
                        .selectable(false),
                    );
                    if hresp.clicked() {
                        if open {
                            self.collapsed.insert(key.clone());
                        } else {
                            self.collapsed.remove(&key);
                        }
                    }

                    if !open {
                        continue;
                    }
                    for issue in items {
                        if let Some(hit) = self.issue_row(ui, issue, &cols) {
                            clicked = Some(hit);
                        }
                    }
                }
                ui.add_space(8.0);
            });

        if let Some(hit) = clicked {
            self.row_clicked(hit);
        }
        // only the first frame after a programmatic selection scrolls
        self.scroll_to_selected = false;
    }

    // ---------------- ui: board ----------------

    /// The same filtered issues, drawn as one column per group with a card per
    /// issue. Dragging a card onto another column changes the field that column
    /// stands for, which is the whole point of a board.
    fn board_view(&mut self, ui: &mut Ui) {
        let list = self.visible();
        let groups = self.groups(&list);
        self.board_cols.clear();

        let pointer = ui.ctx().input(|i| i.pointer.interact_pos());
        let released = ui.ctx().input(|i| i.pointer.any_released());
        let mut open_card: Option<u32> = None;

        let col_w = 272.0;
        let body_h = (ui.available_height() - 14.0).max(160.0);

        egui::ScrollArea::horizontal()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                ui.horizontal_top(|ui| {
                    ui.add_space(18.0);
                    for (name, status, items) in &groups {
                        let target = match self.group {
                            GroupBy::Status => status.map(BoardTarget::Status),
                            GroupBy::Priority => Priority::ALL
                                .iter()
                                .find(|p| p.label() == name.as_str())
                                .map(|p| BoardTarget::Priority(*p)),
                            GroupBy::Project => Some(BoardTarget::Project(name.clone())),
                            GroupBy::None => None,
                        };

                        let (col_rect, _) = ui.allocate_exact_size(
                            vec2(col_w, body_h),
                            Sense::hover(),
                        );
                        self.remember(&format!("column:{}", name), col_rect);
                        if let Some(t) = &target {
                            self.board_cols.push((t.clone(), col_rect));
                        }
                        let hovered = pointer
                            .map(|p| col_rect.contains(p))
                            .unwrap_or(false)
                            && self.drag.is_some();
                        let p = ui.painter();
                        // column well
                        p.rect_filled(
                            col_rect,
                            CornerRadius::same(8),
                            if hovered {
                                Color32::from_rgb(24, 24, 29)
                            } else {
                                Color32::from_rgb(15, 15, 18)
                            },
                        );
                        if hovered {
                            p.rect_stroke(
                                col_rect,
                                CornerRadius::same(8),
                                Stroke::new(1.0_f32, ACCENT.gamma_multiply(0.8)),
                                egui::StrokeKind::Inside,
                            );
                        }

                        // column header: status ring or dot, name, count
                        let mut hx = col_rect.min.x + 12.0;
                        let hy = col_rect.min.y + 20.0;
                        if let Some(s) = status {
                            icons::paint_status(p, pos2(hx + 7.0, hy), 15.0, *s);
                            hx += 20.0;
                        } else if self.group == GroupBy::Project {
                            let color = self
                                .store
                                .project(name)
                                .map(|x| x.color())
                                .unwrap_or(ACCENT);
                            p.rect_filled(
                                Rect::from_center_size(pos2(hx + 6.0, hy), vec2(11.0, 11.0)),
                                CornerRadius::same(3),
                                color,
                            );
                            hx += 20.0;
                        }
                        let label = icons::fit_text(
                            p,
                            name,
                            FontId::proportional(12.5),
                            TEXT,
                            col_w - (hx - col_rect.min.x) - 46.0,
                        );
                        p.galley(pos2(hx, hy - label.size().y / 2.0), label, TEXT);
                        let count = items.len().to_string();
                        p.text(
                            pos2(col_rect.max.x - 12.0, hy),
                            Align2::RIGHT_CENTER,
                            count,
                            FontId::proportional(11.5),
                            TEXT_FAINT,
                        );

                        let mut y = col_rect.min.y + 36.0;
                        let card_w = col_w - 16.0;
                        let card_x = col_rect.min.x + 8.0;

                        if items.is_empty() {
                            p.text(
                                pos2(card_x + 4.0, y + 10.0),
                                Align2::LEFT_TOP,
                                "Nothing here",
                                FontId::proportional(11.5),
                                TEXT_FAINT,
                            );
                        }

                        for issue in items {
                            let ghost = self.drag == Some(issue.number);
                            let title_font = FontId::proportional(12.5);
                            let galley = p.layout(
                                issue.title.clone(),
                                title_font.clone(),
                                if matches!(issue.status, Status::Done | Status::Canceled) {
                                    TEXT_FAINT
                                } else {
                                    TEXT
                                },
                                card_w - 24.0,
                            );
                            let card_h = 44.0 + galley.size().y;
                            let card_rect =
                                Rect::from_min_size(pos2(card_x, y), vec2(card_w, card_h));
                            if card_rect.max.y > col_rect.max.y - 8.0 {
                                break;
                            }

                            let resp = ui.interact(
                                card_rect,
                                Id::new(("card", issue.number)),
                                Sense::click_and_drag(),
                            );
                            self.remember(&format!("card:{}", issue.number), card_rect);

                            let selected = self.selected == Some(issue.number);
                            let p = ui.painter();
                            if ghost {
                                p.rect_filled(
                                    card_rect,
                                    CornerRadius::same(7),
                                    Color32::from_rgb(20, 20, 24),
                                );
                            } else {
                                p.rect_filled(
                                    card_rect,
                                    CornerRadius::same(7),
                                    if selected {
                                        Color32::from_rgb(26, 26, 32)
                                    } else if resp.hovered() {
                                        Color32::from_rgb(21, 21, 26)
                                    } else {
                                        Color32::from_rgb(18, 18, 22)
                                    },
                                );
                                p.rect_stroke(
                                    card_rect,
                                    CornerRadius::same(7),
                                    Stroke::new(
                                        1.0_f32,
                                        if selected { BORDER } else { BORDER_SOFT },
                                    ),
                                    egui::StrokeKind::Inside,
                                );
                            }

                            // key + priority on the top line
                            let key = issue.key(&self.prefix_for(&issue.project));
                            p.text(
                                pos2(card_rect.min.x + 12.0, card_rect.min.y + 14.0),
                                Align2::LEFT_CENTER,
                                key,
                                FontId::proportional(10.5),
                                TEXT_FAINT,
                            );
                            icons::paint_priority(
                                p,
                                pos2(card_rect.max.x - 18.0, card_rect.min.y + 14.0),
                                13.0,
                                issue.priority,
                            );

                            // wrapped title
                            p.galley(
                                pos2(card_rect.min.x + 12.0, card_rect.min.y + 24.0),
                                galley,
                                TEXT,
                            );

                            // labels, then who, on the bottom line
                            let mut lx = card_rect.min.x + 12.0;
                            let ly = card_rect.max.y - 14.0;
                            for lname in issue.labels.iter().take(2) {
                                if let Some(l) = self.store.label(lname) {
                                    let w = icons::paint_chip(
                                        p,
                                        pos2(lx, ly - 8.0),
                                        &l.name,
                                        l.color(),
                                    );
                                    lx += w + 5.0;
                                }
                            }
                            if let Some(m) = issue
                                .assignee
                                .as_deref()
                                .and_then(|n| self.store.member(n))
                            {
                                let (initials, color) = (m.initials.clone(), m.color());
                                icons::paint_avatar(
                                    p,
                                    pos2(card_rect.max.x - 18.0, ly),
                                    18.0,
                                    &initials,
                                    color,
                                );
                            }

                            if resp.drag_started() {
                                self.drag = Some(issue.number);
                            }
                            if resp.clicked() {
                                open_card = Some(issue.number);
                            }

                            y += card_h + 8.0;
                        }
                    }
                    ui.add_space(18.0);
                });
            });

        // the card in the air follows the pointer
        if let (Some(num), Some(pos)) = (self.drag, pointer) {
            let title = self
                .store
                .issue_index(num)
                .map(|i| self.store.issues[i].title.clone())
                .unwrap_or_default();
            let painter = ui.ctx().layer_painter(egui::LayerId::new(
                egui::Order::Tooltip,
                Id::new("drag_ghost"),
            ));
            let galley = painter.layout(
                title,
                FontId::proportional(12.5),
                TEXT,
                240.0,
            );
            let rect = Rect::from_min_size(
                pos2(pos.x + 12.0, pos.y - 10.0),
                vec2(264.0, 34.0 + galley.size().y),
            );
            painter.rect_filled(rect, CornerRadius::same(7), Color32::from_rgb(30, 30, 36));
            painter.rect_stroke(
                rect,
                CornerRadius::same(7),
                Stroke::new(1.0_f32, ACCENT),
                egui::StrokeKind::Inside,
            );
            painter.galley(pos2(rect.min.x + 12.0, rect.min.y + 12.0), galley, TEXT);
        }

        if released {
            if let (Some(num), Some(pos)) = (self.drag, pointer) {
                let target = self
                    .board_cols
                    .iter()
                    .find(|(_, r)| r.contains(pos))
                    .map(|(t, _)| t.clone());
                if let Some(target) = target {
                    self.move_card(num, target);
                }
            }
            self.drag = None;
        }

        if let Some(n) = open_card {
            self.selected = Some(n);
        }
    }

    /// Applies a drop: the card takes on whatever the column stands for.
    fn move_card(&mut self, number: u32, target: BoardTarget) {
        let Some(idx) = self.store.issue_index(number) else {
            return;
        };
        let mut changed = false;
        match target {
            BoardTarget::Status(s) => {
                if self.store.issues[idx].status != s {
                    self.store.issues[idx].status = s;
                    changed = true;
                }
            }
            BoardTarget::Priority(p) => {
                if self.store.issues[idx].priority != p {
                    self.store.issues[idx].priority = p;
                    changed = true;
                }
            }
            BoardTarget::Project(name) => {
                if self.store.issues[idx].project != name {
                    self.store.issues[idx].project = name;
                    changed = true;
                }
            }
        }
        if changed {
            self.store.issues[idx].updated = model::today_days();
            self.selected = Some(number);
            self.mark_dirty();
            self.toast = Some(("Moved".into(), 0.0));
        }
    }

    /// True when the current list is narrowed by anything the person can clear.
    fn has_filters(&self) -> bool {
        self.filter.project.is_some()
            || self.filter.label.is_some()
            || self.filter.assignee.is_some()
            || !self.filter.statuses.is_empty()
    }

    /// A small removable chip naming one active filter.
    fn filter_chip(&mut self, ui: &mut Ui, kind: &str, text: &str) -> Option<egui::Response> {
        let font = FontId::proportional(11.5);
        let galley = ui.painter().layout_no_wrap(text.to_owned(), font, TEXT_DIM);
        let pad = vec2(8.0, 3.0);
        let (rect, resp) =
            ui.allocate_exact_size(galley.size() + pad * 2.0 + vec2(14.0, 0.0), Sense::click());
        self.remember(&format!("chip:{kind}"), rect);
        let p = ui.painter();
        p.rect_filled(rect, CornerRadius::same(10), Color32::from_rgb(24, 24, 28));
        p.rect_stroke(
            rect,
            CornerRadius::same(10),
            Stroke::new(1.0_f32, BORDER),
            egui::StrokeKind::Inside,
        );
        p.galley(rect.min + pad, galley, TEXT_DIM);
        let c = pos2(rect.max.x - 9.0, rect.center().y);
        let col = if resp.hovered() { TEXT } else { TEXT_FAINT };
        p.line_segment([pos2(c.x - 3.0, c.y - 3.0), pos2(c.x + 3.0, c.y + 3.0)], Stroke::new(1.1_f32, col));
        p.line_segment([pos2(c.x + 3.0, c.y - 3.0), pos2(c.x - 3.0, c.y + 3.0)], Stroke::new(1.1_f32, col));
        Some(resp)
    }

    /// The inbox: every comment across the workspace, newest first.
    fn inbox_feed(&mut self, ui: &mut Ui) {
        let feed = self.store.activity();
        let mut open: Option<u32> = None;
        let unread_line = self.store.inbox_seen;
        egui::ScrollArea::vertical()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                if feed.is_empty() {
                    self.empty_state(
                        ui,
                        "Comments people leave on issues show up here, newest first.",
                    );
                    return;
                }
                ui.add_space(4.0);
                for a in &feed {
                    let h = 62.0;
                    let (rect, resp) = ui.allocate_exact_size(
                        vec2(ui.available_width() - 36.0, h),
                        Sense::click(),
                    );
                    self.remember(&format!("feed:{}", a.number), rect);
                    let p = ui.painter();
                    let inner = Rect::from_min_max(
                        pos2(rect.min.x + 10.0, rect.min.y),
                        pos2(rect.max.x - 10.0, rect.max.y),
                    );
                    let unread = a.day > unread_line && a.author != self.store.me;
                    if unread {
                        p.rect_filled(inner, CornerRadius::same(6), Color32::from_rgb(18, 18, 24));
                        p.circle_filled(pos2(inner.min.x + 4.0, inner.center().y), 2.5, ACCENT);
                    } else if resp.hovered() {
                        p.rect_filled(inner, CornerRadius::same(6), BG_HOVER);
                    }
                    let member = self.store.member(&a.author).cloned();
                    let (initials, color) = member
                        .map(|m| (m.initials.clone(), m.color()))
                        .unwrap_or(("?".into(), ACCENT));
                    let mut aui = ui.new_child(
                        egui::UiBuilder::new()
                            .max_rect(Rect::from_min_max(
                                pos2(inner.min.x + 16.0, inner.min.y + 8.0),
                                pos2(inner.max.x - 6.0, inner.max.y - 6.0),
                            ))
                            .layout(Layout::top_down(Align::Min)),
                    );
                    aui.horizontal(|ui| {
                        icons::avatar(ui, &a.author, &initials, color, 18.0);
                        ui.add_space(3.0);
                        ui.add(
                            egui::Label::new(RichText::new(&a.author).size(12.0).color(TEXT))
                                .selectable(false),
                        );
                        ui.add_space(2.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new(model::format_day(a.day)).size(11.0).color(TEXT_FAINT),
                            )
                            .selectable(false),
                        );
                        ui.add_space(4.0);
                        let key = format!("{} · {}", a.number, a.project);
                        ui.add(
                            egui::Label::new(RichText::new(key).size(11.0).color(TEXT_FAINT))
                                .selectable(false),
                        );
                    });
                    aui.add(
                        egui::Label::new(
                            egui::RichText::new(&a.body).size(12.0).color(TEXT_DIM),
                        )
                        .selectable(false)
                        .truncate(),
                    );
                    if resp.clicked() {
                        open = Some(a.number);
                    }
                }
                ui.add_space(20.0);
            });
        if let Some(n) = open {
            self.selected = Some(n);
            self.filter = Filter {
                title: "All issues".into(),
                ..Default::default()
            };
        }
    }

    fn empty_state(&mut self, ui: &mut Ui, note: &str) {
        ui.add_space(60.0);
        ui.vertical_centered(|ui| {
            let (rect, _) = ui.allocate_exact_size(vec2(44.0, 44.0), Sense::hover());
            ui.painter().circle_stroke(
                rect.center(),
                21.0,
                Stroke::new(1.2_f32, Color32::from_rgb(48, 50, 56)),
            );
            ui.painter().circle_filled(rect.center(), 5.0, Color32::from_rgb(48, 50, 56));
            ui.add_space(10.0);
            ui.add(
                egui::Label::new(RichText::new("Nothing here yet").size(13.5).color(TEXT_DIM))
                    .selectable(false),
            );
            ui.add_space(4.0);
            ui.add(
                egui::Label::new(RichText::new(note).size(12.5).color(TEXT_FAINT))
                    .selectable(false),
            );
        });
    }

    /// Draws one row. Returns how it was clicked, if it was.
    fn issue_row(&mut self, ui: &mut Ui, issue: &Issue, cols: &Columns) -> Option<RowHit> {
        let height = 32.0;
        let width = ui.available_width();
        let (rect, resp) = ui.allocate_exact_size(vec2(width, height), Sense::click());
        self.remember(&format!("row:{}", issue.number), rect);
        let selected = self.selected == Some(issue.number);
        let picked = self.multi.contains(&issue.number);
        let p = ui.painter();
        let inner = Rect::from_min_max(
            pos2(rect.min.x + 6.0, rect.min.y),
            pos2(rect.max.x - 16.0, rect.max.y),
        );
        if selected {
            p.rect_filled(inner, CornerRadius::same(4), BG_SELECTED);
        } else if picked {
            // A row picked with Ctrl or Shift reads as chosen but quieter than
            // the one open in the panel.
            p.rect_filled(inner, CornerRadius::same(4), Color32::from_rgb(21, 22, 27));
        } else if resp.hovered() {
            p.rect_filled(inner, CornerRadius::same(4), Color32::from_rgb(17, 18, 21));
        }
        // A tick in the priority column while several rows are picked, so the
        // set is obvious at a glance.
        if picked {
            let c = pos2(inner.min.x + cols.pri_cx, inner.center().y);
            p.circle_filled(c, 5.0, ACCENT);
            p.line_segment(
                [pos2(c.x - 2.4, c.y + 0.2), pos2(c.x - 0.6, c.y + 2.0)],
                Stroke::new(1.4_f32, Color32::WHITE),
            );
            p.line_segment(
                [pos2(c.x - 0.6, c.y + 2.0), pos2(c.x + 2.6, c.y - 2.0)],
                Stroke::new(1.4_f32, Color32::WHITE),
            );
        }

        let dim = matches!(issue.status, Status::Done | Status::Canceled);
        let cy = inner.center().y;
        // A sub-issue steps in under its parent, so the nesting is visible in
        // the list and not only in the panel. Only the key and title move: the
        // labels, status, due and who columns stay on the shared grid.
        let depth = self.depth_of(issue);
        let ox = inner.min.x + depth as f32 * 18.0;
        let gx = inner.min.x;

        // The priority mark keeps the first slot on every row, parent or not,
        // so the key and title columns never shift.
        icons::paint_priority(p, pos2(ox + cols.pri_cx, cy), 14.0, issue.priority);

        // A parent that has children gets a fold chevron just before its title.
        let kids = self.store.children(issue.number);
        let mut title_shift = 0.0;
        if !kids.is_empty() {
            let folded = self.collapsed_kids.contains(&issue.number);
            let c = pos2(ox + cols.title_x - 12.0, cy);
            let hit = Rect::from_center_size(c, vec2(14.0, 14.0));
            let cr = ui.interact(hit, Id::new(("fold", issue.number)), Sense::click());
            self.remember(&format!("fold:{}", issue.number), hit);
            let col = if cr.hovered() { TEXT } else { TEXT_DIM };
            if folded {
                p.line_segment(
                    [pos2(c.x - 2.0, c.y - 3.6), pos2(c.x + 2.4, c.y)],
                    Stroke::new(1.3_f32, col),
                );
                p.line_segment(
                    [pos2(c.x + 2.4, c.y), pos2(c.x - 2.0, c.y + 3.6)],
                    Stroke::new(1.3_f32, col),
                );
            } else {
                p.line_segment(
                    [pos2(c.x - 3.6, c.y - 2.0), pos2(c.x, c.y + 2.4)],
                    Stroke::new(1.3_f32, col),
                );
                p.line_segment(
                    [pos2(c.x, c.y + 2.4), pos2(c.x + 3.6, c.y - 2.0)],
                    Stroke::new(1.3_f32, col),
                );
            }
            if cr.clicked() {
                if folded {
                    self.collapsed_kids.remove(&issue.number);
                } else {
                    self.collapsed_kids.insert(issue.number);
                }
            }
            title_shift = 0.0;
        }
        let _ = title_shift;

        let key = issue.key(&self.prefix_for(&issue.project));
        p.text(
            pos2(ox + cols.key_x, cy),
            Align2::LEFT_CENTER,
            &key,
            FontId::proportional(11.5),
            if selected { TEXT_DIM } else { TEXT_FAINT },
        );

        // title, ellipsised to the title column
        let title_galley = icons::fit_text(
            p,
            &issue.title,
            FontId::proportional(13.0),
            if dim { TEXT_FAINT } else { TEXT },
            cols.title_w,
        );
        p.galley(
            pos2(ox + cols.title_x, cy - title_galley.size().y / 2.0),
            title_galley,
            if dim { TEXT_FAINT } else { TEXT },
        );

        // labels, max two chips inside the labels column
        if cols.labels_w > 0.0 {
            let mut lx = gx + cols.labels_x;
            let limit = gx + cols.labels_x + cols.labels_w;
            for name in issue.labels.iter().take(2) {
                if let Some(l) = self.store.label(name) {
                    let w = icons::paint_chip(p, pos2(lx, cy - 8.0), &l.name, l.color());
                    lx += w + 5.0;
                    if lx + 40.0 > limit {
                        break;
                    }
                }
            }
        }

        icons::paint_status(p, pos2(gx + cols.status_cx, cy), 13.0, issue.status);

        let due_text = issue.due.map(model::due_label).unwrap_or_default();
        let due_color = match issue.due {
            Some(d) if d < model::today_days() && !dim => Color32::from_rgb(232, 120, 104),
            Some(_) => TEXT_DIM,
            None => TEXT_FAINT,
        };
        if cols.due_w > 0.0 && !due_text.is_empty() {
            // Right-aligned in its column, so the dates form a clean edge the
            // way a column of numbers does.
            let g = icons::fit_text(
                p,
                &due_text,
                FontId::proportional(11.5),
                due_color,
                cols.due_w,
            );
            let due_x = gx + cols.due_x + cols.due_w - g.size().x;
            p.galley(pos2(due_x, cy - g.size().y / 2.0), g, due_color);
        }

        match issue.assignee.as_deref().and_then(|n| self.store.member(n)) {
            Some(m) => {
                let (initials, color) = (m.initials.clone(), m.color());
                icons::paint_avatar(p, pos2(gx + cols.avatar_cx, cy), 18.0, &initials, color);
            }
            None => {
                p.circle_stroke(
                    pos2(ox + cols.avatar_cx, cy),
                    8.5,
                    Stroke::new(1.0_f32, Color32::from_rgb(52, 54, 60)),
                );
            }
        }

        if self.scroll_to_selected && selected {
            resp.scroll_to_me(Some(Align::Center));
        }
        if resp.clicked() {
            // The click event itself carries the modifiers that were down; the
            // frame's current modifier state is not reliable by this point.
            let mods = ui.input(|i| {
                i.events
                    .iter()
                    .rev()
                    .find_map(|e| match e {
                        egui::Event::PointerButton {
                            pressed: false,
                            modifiers,
                            button: egui::PointerButton::Primary,
                            ..
                        } => Some(*modifiers),
                        _ => None,
                    })
                    .unwrap_or(i.modifiers)
            });
            Some(RowHit {
                number: issue.number,
                shift: mods.shift,
                toggle: mods.command || mods.ctrl,
            })
        } else {
            None
        }
    }

    // ---------------- ui: detail panel ----------------

    fn detail(&mut self, ui: &mut Ui) {
        let Some(number) = self.selected else {
            self.no_selection(ui);
            return;
        };
        let Some(idx) = self.store.issue_index(number) else {
            self.selected = None;
            return;
        };

        let mut issue = self.store.issues[idx].clone();
        let mut changed = false;

        let p = ui.painter();
        p.rect_filled(ui.max_rect(), CornerRadius::ZERO, BG_PANEL);

        egui::ScrollArea::vertical()
            .max_height((ui.max_rect().height() - 48.0).max(120.0))
            .auto_shrink([false, false])
            .show(ui, |ui| {
                ui.add_space(12.0);
                // A sub-issue says what it belongs to, above its own key.
                if let Some(parent) = issue.parent.and_then(|n| {
                    self.store
                        .issue_index(n)
                        .map(|i| self.store.issues[i].clone())
                }) {
                    ui.horizontal(|ui| {
                        ui.add_space(16.0);
                        let pkey = parent.key(&self.prefix_for(&parent.project));
                        let label = format!("Sub-issue of {}  {}", pkey, parent.title);
                        let r = ui.add(
                            egui::Label::new(
                                RichText::new(icons::elide(&label, 46)).size(11.0).color(TEXT_FAINT),
                            )
                            .selectable(false)
                            .sense(Sense::click()),
                        );
                        self.remember("parent-crumb", r.rect);
                        if r.hovered() {
                            ui.painter().text(
                                r.rect.min,
                                Align2::LEFT_TOP,
                                icons::elide(&label, 46),
                                FontId::proportional(11.0),
                                TEXT_DIM,
                            );
                        }
                        if r.clicked() {
                            self.selected = Some(parent.number);
                        }
                    });
                    ui.add_space(2.0);
                }
                ui.horizontal(|ui| {
                    ui.add_space(16.0);
                    let key = issue.key(&self.prefix_for(&issue.project));
                    ui.add(
                        egui::Label::new(RichText::new(key).size(12.0).color(TEXT_FAINT))
                            .selectable(false),
                    );
                    ui.add_space(4.0);
                    let color = self
                        .store
                        .project(&issue.project)
                        .map(|p| p.color())
                        .unwrap_or(ACCENT);
                    icons::dot(ui, color, 14.0);
                    ui.add(
                        egui::Label::new(
                            RichText::new(issue.project.clone()).size(12.0).color(TEXT_DIM),
                        )
                        .selectable(false),
                    );
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        ui.add_space(14.0);
                        let close = ui.allocate_exact_size(vec2(22.0, 22.0), Sense::click());
                        self.remember("detail-close", close.0);
                        let cc = close.0.center();
                        if close.1.hovered() {
                            ui.painter().rect_filled(
                                close.0,
                                CornerRadius::same(5),
                                BG_HOVER,
                            );
                        }
                        let col = if close.1.hovered() { TEXT } else { TEXT_DIM };
                        ui.painter().line_segment(
                            [pos2(cc.x - 4.5, cc.y - 4.5), pos2(cc.x + 4.5, cc.y + 4.5)],
                            Stroke::new(1.3_f32, col),
                        );
                        ui.painter().line_segment(
                            [pos2(cc.x + 4.5, cc.y - 4.5), pos2(cc.x - 4.5, cc.y + 4.5)],
                            Stroke::new(1.3_f32, col),
                        );
                        if close.1.clicked() {
                            self.selected = None;
                        }
                        ui.add_space(2.0);
                        // Deleting asks once: a click here opens a small
                        // confirmation instead of removing the issue outright.
                        let del = ui.allocate_exact_size(vec2(22.0, 22.0), Sense::click());
                        self.remember("detail-delete", del.0);
                        let dc = del.0.center();
                        if del.1.hovered() {
                            ui.painter().rect_filled(
                                del.0,
                                CornerRadius::same(5),
                                Color32::from_rgb(46, 22, 24),
                            );
                        }
                        let dcol = if del.1.hovered() {
                            Color32::from_rgb(240, 130, 120)
                        } else {
                            TEXT_DIM
                        };
                        // a bin: lid line, handle, tapered body
                        let st = Stroke::new(1.2_f32, dcol);
                        ui.painter().line_segment(
                            [pos2(dc.x - 5.5, dc.y - 3.5), pos2(dc.x + 5.5, dc.y - 3.5)],
                            st,
                        );
                        ui.painter().line_segment(
                            [pos2(dc.x - 2.0, dc.y - 5.5), pos2(dc.x + 2.0, dc.y - 5.5)],
                            st,
                        );
                        ui.painter().line_segment(
                            [pos2(dc.x - 4.0, dc.y - 3.5), pos2(dc.x - 3.2, dc.y + 5.5)],
                            st,
                        );
                        ui.painter().line_segment(
                            [pos2(dc.x + 4.0, dc.y - 3.5), pos2(dc.x + 3.2, dc.y + 5.5)],
                            st,
                        );
                        ui.painter().line_segment(
                            [pos2(dc.x - 3.2, dc.y + 5.5), pos2(dc.x + 3.2, dc.y + 5.5)],
                            st,
                        );
                        ui.painter().line_segment(
                            [pos2(dc.x, dc.y - 1.5), pos2(dc.x, dc.y + 3.5)],
                            Stroke::new(1.0_f32, dcol),
                        );
                        if del.1.clicked() {
                            self.confirm_delete = Some(issue.number);
                        }
                    });
                });

                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    ui.add_space(16.0);
                    // The title wraps instead of running off the panel. The
                    // width comes from the panel itself (a horizontal layout
                    // reports a stale available width), so the measured height
                    // matches the number of lines actually drawn.
                    let w = (ui.max_rect().width() - 32.0).max(120.0);
                    let galley = ui.painter().layout(
                        issue.title.clone(),
                        FontId::proportional(17.0),
                        TEXT,
                        w,
                    );
                    let h = (galley.size().y + 4.0).max(24.0);
                    let resp = ui.add_sized(
                        vec2(w, h),
                        egui::TextEdit::multiline(&mut issue.title)
                            .frame(false)
                            .margin(egui::Margin::ZERO)
                            .font(FontId::proportional(17.0))
                            .text_color(TEXT)
                            .desired_width(w),
                    );
                    if resp.changed() {
                        // The field wraps to show the whole title, but a title
                        // stays one line: Enter never splits it.
                        if issue.title.contains('\n') || issue.title.contains('\r') {
                            issue.title = issue.title.replace(['\n', '\r'], " ");
                        }
                        changed = true;
                    }
                });

                ui.add_space(2.0);
                ui.horizontal(|ui| {
                    ui.add_space(16.0);
                    let w = ui.available_width() - 16.0;
                    let mut text = issue.description.clone();
                    // The box is as tall as what is written in it, so an empty
                    // or one-line description leaves no dead space behind.
                    let galley = ui.painter().layout(
                        if text.is_empty() {
                            "Add a description…".to_string()
                        } else {
                            text.clone()
                        },
                        FontId::proportional(12.5),
                        TEXT_DIM,
                        w,
                    );
                    let h = (galley.size().y + 8.0).clamp(24.0, 200.0);
                    let resp = ui.add_sized(
                        vec2(w, h),
                        egui::TextEdit::multiline(&mut text)
                            .frame(false)
                            .margin(egui::Margin::ZERO)
                            .hint_text("Add a description…")
                            .font(FontId::proportional(12.5))
                            .text_color(TEXT_DIM)
                            .desired_width(w),
                    );
                    if resp.changed() {
                        issue.description = text;
                        changed = true;
                    }
                });

                ui.add_space(14.0);
                ui.horizontal(|ui| {
                    ui.add_space(16.0);
                    self.properties(ui, &mut issue, &mut changed);
                });

                ui.add_space(14.0);
                self.sub_issues(ui, &issue);

                ui.add_space(16.0);
                ui.horizontal(|ui| {
                    ui.add_space(16.0);
                    let w = ui.available_width() - 32.0;
                    let (r, _) = ui.allocate_exact_size(vec2(w, 1.0), Sense::hover());
                    ui.painter().line_segment([r.min, r.max], Stroke::new(1.0_f32, BORDER_SOFT));
                });
                ui.add_space(12.0);

                ui.horizontal(|ui| {
                    ui.add_space(16.0);
                    ui.add(
                        egui::Label::new(RichText::new("Activity").size(12.5).color(TEXT_DIM))
                            .selectable(false),
                    );
                });
                ui.add_space(8.0);
                if issue.comments.is_empty() {
                    ui.horizontal(|ui| {
                        ui.add_space(16.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new("No comments yet").size(12.0).color(TEXT_FAINT),
                            )
                            .selectable(false),
                        );
                    });
                }
                for c in &issue.comments {
                    let member = self.store.member(&c.author).cloned();
                    let (initials, color) = member
                        .map(|m| (m.initials.clone(), m.color()))
                        .unwrap_or(("?".into(), ACCENT));
                    let (author, body, day) = (c.author.clone(), c.body.clone(), c.day);
                    ui.horizontal(|ui| {
                        ui.add_space(16.0);
                        ui.vertical(|ui| {
                            ui.horizontal(|ui| {
                                icons::avatar(ui, &author, &initials, color, 20.0);
                                ui.add_space(2.0);
                                ui.add(
                                    egui::Label::new(
                                        RichText::new(&author).size(12.0).color(TEXT),
                                    )
                                    .selectable(false),
                                );
                                ui.add_space(4.0);
                                ui.add(
                                    egui::Label::new(
                                        RichText::new(model::format_day(day))
                                            .size(11.5)
                                            .color(TEXT_FAINT),
                                    )
                                    .selectable(false),
                                );
                            });
                            ui.add_space(2.0);
                            // The body hangs under the author's name, not under
                            // the avatar, so the comment reads as one block.
                            ui.horizontal(|ui| {
                                // 20 px avatar plus its 2 px gap: the body sits
                                // exactly under the author's name.
                                ui.add_space(22.0);
                                let w = (ui.available_width() - 30.0).max(80.0);
                                ui.add_sized(
                                    vec2(w, 0.0),
                                    egui::Label::new(
                                        RichText::new(body).size(12.5).color(TEXT_DIM),
                                    )
                                    .selectable(false)
                                    .wrap(),
                                );
                            });
                        });
                    });
                    ui.add_space(8.0);
                }

                ui.add_space(8.0);
            });

        // The composer stays pinned to the bottom of the panel, the way a
        // reply box does: the thread above it scrolls, the box never drifts.
        let composer_h = 48.0;
        let bar = Rect::from_min_max(
            pos2(ui.max_rect().min.x, ui.max_rect().max.y - composer_h),
            ui.max_rect().max,
        );
        ui.painter()
            .line_segment([bar.min, pos2(bar.max.x, bar.min.y)], Stroke::new(1.0_f32, BORDER_SOFT));
        let field = bar.shrink2(vec2(16.0, 9.0));
        let mut cui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(field)
                .layout(Layout::left_to_right(Align::Center)),
        );
        // The box is drawn here rather than by the text field, so it keeps a
        // visible edge against the panel behind it.
        ui.painter().rect_filled(field, CornerRadius::same(6), BG_INPUT);
        ui.painter().rect_stroke(
            field,
            CornerRadius::same(6),
            Stroke::new(1.0_f32, BORDER),
            egui::StrokeKind::Inside,
        );
        cui.add_space(8.0);
        let resp = cui.add_sized(
            vec2(cui.available_width() - 10.0, 30.0),
            egui::TextEdit::singleline(&mut self.comment)
                .hint_text("Leave a comment…")
                .frame(false)
                .font(FontId::proportional(12.5))
                .desired_width(cui.available_width() - 10.0),
        );
        self.remember("comment-box", resp.rect);
        let enter = ui.input(|i| i.key_pressed(egui::Key::Enter));
        if enter && (resp.lost_focus() || resp.has_focus()) {
            if self.submit_comment(&mut issue) {
                changed = true;
            }
        }

        if changed {
            issue.updated = model::today_days();
            self.store.issues[idx] = issue;
            self.mark_dirty();
        }
    }

    /// Adds the draft in the comment box to the issue. Returns true when a
    /// comment was actually added, so the caller knows to save.
    fn submit_comment(&mut self, issue: &mut Issue) -> bool {
        let body = self.comment.trim().to_string();
        if body.is_empty() {
            return false;
        }
        issue.comments.push(model::Comment {
            author: self.store.me.clone(),
            body,
            day: model::today_days(),
        });
        issue.updated = model::today_days();
        self.comment.clear();
        true
    }

    fn properties(&mut self, ui: &mut Ui, issue: &mut Issue, changed: &mut bool) {
        let rows = [
            ("Status", PropField::Status),
            ("Priority", PropField::Priority),
            ("Assignee", PropField::Assignee),
            ("Labels", PropField::Labels),
            ("Project", PropField::Project),
            ("Cycle", PropField::Cycle),
            ("Due date", PropField::Due),
            ("Estimate", PropField::Estimate),
        ];
        ui.vertical(|ui| {
            for (label, field) in rows {
                let (rect, _) = ui.allocate_exact_size(
                    vec2(ui.available_width() - 16.0, 26.0),
                    Sense::hover(),
                );
                let p = ui.painter();
                p.text(
                    pos2(rect.min.x + 4.0, rect.center().y),
                    Align2::LEFT_CENTER,
                    label,
                    FontId::proportional(12.0),
                    TEXT_FAINT,
                );
                let val_rect = Rect::from_min_max(
                    pos2(rect.min.x + 78.0, rect.min.y + 1.0),
                    pos2(rect.max.x, rect.max.y - 1.0),
                );
                let mut vui = ui.new_child(
                    egui::UiBuilder::new()
                        .max_rect(val_rect)
                        .layout(Layout::left_to_right(Align::Center)),
                );
                // property buttons are addressable by name for the end-to-end
                // tests: they click the same spot a person would.
                let prop_name = match field {
                    PropField::Status => "prop-status",
                    PropField::Priority => "prop-priority",
                    PropField::Assignee => "prop-assignee",
                    PropField::Labels => "prop-labels",
                    PropField::Project => "prop-project",
                    PropField::Cycle => "prop-cycle",
                    PropField::Due => "prop-due",
                    PropField::Estimate => "prop-estimate",
                };
                self.remember(prop_name, val_rect);
                let mut clicked = match field {
                    PropField::Status => {
                        let r = ui_row_button(&mut vui, Some(issue.status.color()), issue.status.label(), None);
                        if r.1.clicked() {
                            Some(Target::Status(issue.number))
                        } else {
                            None
                        }
                    }
                    PropField::Priority => {
                        let r = priority_button(&mut vui, issue.priority);
                        if r.1.clicked() {
                            Some(Target::Priority(issue.number))
                        } else {
                            None
                        }
                    }
                    PropField::Assignee => {
                        let (initials, color) = issue
                            .assignee
                            .as_deref()
                            .and_then(|n| self.store.member(n))
                            .map(|m| (m.initials.clone(), m.color()))
                            .unwrap_or(("".into(), ACCENT));
                        let name = issue.assignee.clone();
                        let r = assignee_button(&mut vui, name.as_deref(), &initials, color);
                        if r.1.clicked() {
                            Some(Target::Assignee(issue.number))
                        } else {
                            None
                        }
                    }
                    PropField::Labels => {
                        let names = issue.labels.clone();
                        let mut clicked = None;
                        for n in &names {
                            if let Some(l) = self.store.label(n) {
                                icons::label_chip(&mut vui, &l.name, l.color());
                            }
                        }
                        if names.is_empty() {
                            let r = ui_row_button(&mut vui, None, "Add labels", None);
                            if r.1.clicked() {
                                clicked = Some(Target::Labels(issue.number));
                            }
                        } else {
                            let r = vui.allocate_exact_size(vec2(18.0, 18.0), Sense::click());
                            vui.painter().text(
                                r.0.center(),
                                Align2::CENTER_CENTER,
                                "+",
                                FontId::proportional(12.0),
                                TEXT_FAINT,
                            );
                            if r.1.clicked() {
                                clicked = Some(Target::Labels(issue.number));
                            }
                        }
                        clicked
                    }
                    PropField::Project => {
                        let color = self
                            .store
                            .project(&issue.project)
                            .map(|p| p.color())
                            .unwrap_or(ACCENT);
                        let r = ui_row_button(&mut vui, Some(color), &issue.project, None);
                        if r.1.clicked() {
                            Some(Target::Project(issue.number))
                        } else {
                            None
                        }
                    }
                    PropField::Cycle => {
                        let text = issue
                            .cycle
                            .clone()
                            .unwrap_or_else(|| "No cycle".into());
                        let r = ui_row_button(&mut vui, Some(Color32::from_rgb(124, 107, 245)), &text, None);
                        if r.1.clicked() {
                            Some(Target::Cycle(issue.number))
                        } else {
                            None
                        }
                    }
                    PropField::Due => {
                        let text = issue.due.map(model::due_label).unwrap_or_else(|| "Set date".into());
                        let r = ui_row_button(&mut vui, None, &text, Some(IconKind::Calendar));
                        if r.1.clicked() {
                            Some(Target::Due(issue.number))
                        } else {
                            None
                        }
                    }
                    PropField::Estimate => {
                        let text = issue
                            .estimate
                            .map(|e| format!("{} points", e))
                            .unwrap_or_else(|| "No estimate".into());
                        let r = ui_row_button(&mut vui, None, &text, Some(IconKind::Estimate));
                        if r.1.clicked() {
                            Some(Target::Estimate(issue.number))
                        } else {
                            None
                        }
                    }
                };
                // The whole value row opens the menu, not just the words on it:
                // the row is the thing a person aims at.
                let row_id = ui.id().with(("prop-row", prop_name));
                let row = ui.interact(val_rect, row_id, Sense::click());
                if row.hovered() {
                    ui.painter().rect_filled(
                        val_rect.expand2(vec2(0.0, 1.0)),
                        CornerRadius::same(5),
                        BG_HOVER,
                    );
                }
                if row.clicked() {
                    clicked = Some(prop_target(field, issue.number));
                }
                if let Some(t) = clicked {
                    let pos = pos2(val_rect.min.x, val_rect.max.y + 2.0);
                    self.menu_opened_frame = self.frame;
                    self.menu = Some(Menu {
                        pos,
                        target: Some(t),
                        kind: None,
                    });
                }
            }
        });
        let _ = changed;
    }

    /// The sub-issues of the open issue, plus a field to add one. A sub-issue
    /// is an ordinary issue that names a parent, so clicking one opens it in
    /// this same panel.
    fn sub_issues(&mut self, ui: &mut Ui, issue: &Issue) {
        let kids = self.store.children(issue.number);
        ui.horizontal(|ui| {
            ui.add_space(16.0);
            ui.add(
                egui::Label::new(RichText::new("Sub-issues").size(12.5).color(TEXT_DIM))
                    .selectable(false),
            );
            if !kids.is_empty() {
                ui.add_space(4.0);
                let done = kids
                    .iter()
                    .filter(|k| matches!(k.status, Status::Done | Status::Canceled))
                    .count();
                ui.add(
                    egui::Label::new(
                        RichText::new(format!("{} of {}", done, kids.len()))
                            .size(11.0)
                            .color(TEXT_FAINT),
                    )
                    .selectable(false),
                );
            }
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.add_space(16.0);
                let add = ui.allocate_exact_size(vec2(16.0, 16.0), Sense::click());
                self.remember("add-sub-issue", add.0);
                let c = add.0.center();
                let col = if add.1.hovered() { TEXT } else { TEXT_FAINT };
                ui.painter().line_segment(
                    [pos2(c.x - 4.0, c.y), pos2(c.x + 4.0, c.y)],
                    Stroke::new(1.2_f32, col),
                );
                ui.painter().line_segment(
                    [pos2(c.x, c.y - 4.0), pos2(c.x, c.y + 4.0)],
                    Stroke::new(1.2_f32, col),
                );
                if add.1.clicked() {
                    self.open_sub_issue(issue.number);
                }
            });
        });
        ui.add_space(4.0);

        let mut open: Option<u32> = None;
        for kid in &kids {
            let key = kid.key(&self.prefix_for(&kid.project));
            ui.horizontal(|ui| {
                ui.add_space(16.0);
                let (rect, resp) = ui.allocate_exact_size(
                    vec2(ui.available_width() - 16.0, 24.0),
                    Sense::click(),
                );
                self.remember(&format!("sub:{}", kid.number), rect);
                if resp.hovered() {
                    ui.painter()
                        .rect_filled(rect, CornerRadius::same(4), BG_HOVER);
                }
                let cy = rect.center().y;
                icons::paint_status(ui.painter(), pos2(rect.min.x + 7.0, cy), 13.0, kid.status);
                let key_galley = ui.painter().layout_no_wrap(
                    key.clone(),
                    FontId::proportional(11.0),
                    TEXT_FAINT,
                );
                let key_x = rect.min.x + 21.0;
                ui.painter().galley(
                    pos2(key_x, cy - key_galley.size().y / 2.0),
                    key_galley.clone(),
                    TEXT_FAINT,
                );
                let title_x = key_x + key_galley.size().x + 10.0;
                let dim = matches!(kid.status, Status::Done | Status::Canceled);
                let g = icons::fit_text(
                    ui.painter(),
                    &kid.title,
                    FontId::proportional(12.0),
                    if dim { TEXT_FAINT } else { TEXT_DIM },
                    rect.width() - 130.0,
                );
                ui.painter().galley(
                    pos2(title_x, cy - g.size().y / 2.0),
                    g,
                    if dim { TEXT_FAINT } else { TEXT_DIM },
                );
                if resp.clicked() {
                    open = Some(kid.number);
                }
            });
        }

        // The inline field: typing here and pressing Enter files the sub-issue
        // without a dialog, which is how a checklist actually gets written.
        ui.horizontal(|ui| {
            ui.add_space(16.0);
            let w = (ui.available_width() - 16.0).max(80.0);
            let resp = ui.add_sized(
                vec2(w, 24.0),
                egui::TextEdit::singleline(&mut self.sub_draft)
                    .hint_text(if kids.is_empty() {
                        "Add a sub-issue…"
                    } else {
                        "Add another sub-issue…"
                    })
                    .frame(false)
                    .font(FontId::proportional(12.0))
                    .desired_width(w),
            );
            if resp.has_focus() {
                ui.painter().rect_filled(resp.rect, CornerRadius::same(4), BG_INPUT);
            }
            self.remember("sub-field", resp.rect);
            let enter = ui.input(|i| i.key_pressed(egui::Key::Enter));
            // A single line field gives up focus on Enter, so both states count.
            if enter
                && (resp.has_focus() || resp.lost_focus())
                && !self.sub_draft.trim().is_empty()
            {
                let title = self.sub_draft.trim().to_string();
                self.sub_draft.clear();
                self.make_sub_issue(issue.number, &title);
            }
        });

        if let Some(n) = open {
            self.selected = Some(n);
            self.sub_draft.clear();
        }
    }

    /// Opens the new issue dialog already pointed at a parent.
    fn open_sub_issue(&mut self, parent: u32) {
        let project = self
            .store
            .issue_index(parent)
            .map(|i| {
                let name = self.store.issues[i].project.clone();
                self.store
                    .projects
                    .iter()
                    .position(|p| p.name == name)
                    .unwrap_or(0)
            })
            .unwrap_or(0);
        self.create_opened_frame = self.frame;
        self.create = Some(NewIssue {
            title: String::new(),
            description: String::new(),
            project,
            parent: Some(parent),
            status: Status::Todo,
            priority: Priority::None,
            assignee: Some(self.store.me.clone()),
            labels: Vec::new(),
            focus: true,
        });
    }

    /// Files a sub-issue straight from the inline field.
    fn make_sub_issue(&mut self, parent: u32, title: &str) {
        let Some(idx) = self.store.issue_index(parent) else {
            return;
        };
        let number = self.store.take_number();
        let today = model::today_days();
        let p = self.store.issues[idx].clone();
        self.store.issues.insert(
            0,
            Issue {
                number,
                title: title.to_string(),
                description: String::new(),
                status: Status::Todo,
                priority: Priority::None,
                assignee: Some(self.store.me.clone()),
                labels: Vec::new(),
                project: p.project,
                due: None,
                estimate: None,
                created: today,
                updated: today,
                comments: Vec::new(),
                parent: Some(parent),
                cycle: p.cycle,
            },
        );
        self.mark_dirty();
        self.toast = Some(("Sub-issue added".into(), 0.0));
    }

    fn no_selection(&mut self, ui: &mut Ui) {
        ui.add_space(80.0);
        ui.vertical_centered(|ui| {
            ui.add(
                egui::Label::new(
                    RichText::new("Select an issue to see its details").size(13.0).color(TEXT_DIM),
                )
                .selectable(false),
            );
            ui.add_space(6.0);
            ui.add(
                egui::Label::new(
                    RichText::new("Press C to create one").size(12.0).color(TEXT_FAINT),
                )
                .selectable(false),
            );
        });
    }

    // ---------------- ui: menus ----------------

    fn menus(&mut self, ctx: &egui::Context) {
        let Some(menu) = self.menu.as_ref() else { return };
        let pos = menu.pos;
        let target = menu.target;
        let kind = menu.kind;

        let screen = ctx.screen_rect();
        // A transparent catcher behind the menu: a click anywhere else closes it.
        // It is drawn before the menu so the menu still receives its own clicks,
        // and it only reacts to clicks that were not the one that opened it.
        let backdrop = egui::Area::new(Id::new("menu_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .interactable(true)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter().rect_filled(r, CornerRadius::ZERO, Color32::TRANSPARENT);
                resp
            });
        let just_opened = self.frame == self.menu_opened_frame;
        if backdrop.inner.clicked() && !just_opened {
            self.menu = None;
            return;
        }

        let mut chosen: Option<Choice> = None;
        let area = egui::Area::new(Id::new("menu_body"))
            .fixed_pos(pos)
            .order(egui::Order::Foreground)
            .constrain(true)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(20, 20, 24))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(42, 43, 49)))
                    .corner_radius(CornerRadius::same(8))
                    .inner_margin(egui::Margin::same(5))
                    .show(ui, |ui| {
                        ui.set_min_width(196.0);
                        ui.set_max_width(240.0);
                        match (kind, target) {
                            (Some(MenuKind::GroupBy), _) => {
                                menu_header(ui, "Group by");
                                for (label, g) in [
                                    ("Status", GroupBy::Status),
                                    ("Priority", GroupBy::Priority),
                                    ("Project", GroupBy::Project),
                                    ("None", GroupBy::None),
                                ] {
                                    if menu_item(ui, label, self.group == g, None).clicked() {
                                        chosen = Some(Choice::Group(g));
                                    }
                                }
                            }
                            (Some(MenuKind::Display), _) => {
                                menu_header(ui, "Display");
                                let label = if self.show_completed {
                                    "Hide completed"
                                } else {
                                    "Show completed"
                                };
                                if menu_item(ui, label, false, None).clicked() {
                                    chosen = Some(Choice::ToggleCompleted);
                                }
                                if menu_item(ui, "Collapse all groups", false, None).clicked() {
                                    chosen = Some(Choice::CollapseAll);
                                }
                                if menu_item(ui, "Expand all groups", false, None).clicked() {
                                    chosen = Some(Choice::ExpandAll);
                                }
                                if self.has_filters()
                                    && menu_item(ui, "Clear all filters", false, None).clicked()
                                {
                                    chosen = Some(Choice::ClearFilters);
                                }
                                if menu_item(ui, "Save as view…", false, None).clicked() {
                                    chosen = Some(Choice::SaveView);
                                }
                            }
                            (Some(MenuKind::Workspace), _) => {
                                menu_header(ui, &self.store.workspace);
                                let issues = self.store.issues.len();
                                let projects = self.store.projects.len();
                                ui.add(
                                    egui::Label::new(
                                        RichText::new(format!(
                                            "{} issues · {} projects · saved on this machine",
                                            issues, projects
                                        ))
                                        .size(10.5)
                                        .color(TEXT_FAINT),
                                    )
                                    .selectable(false),
                                );
                                ui.add_space(4.0);
                                if menu_item(ui, "All issues", false, None).clicked() {
                                    chosen = Some(Choice::ShowAll);
                                }
                                if menu_item(ui, "My issues", false, None).clicked() {
                                    chosen = Some(Choice::ShowMine);
                                }
                                if menu_item(ui, "Inbox", false, None).clicked() {
                                    chosen = Some(Choice::ShowInbox);
                                }
                                ui.add_space(2.0);
                                let (r, _) = ui.allocate_exact_size(
                                    vec2(ui.available_width(), 1.0),
                                    Sense::hover(),
                                );
                                ui.painter().line_segment(
                                    [r.min, r.max],
                                    Stroke::new(1.0_f32, BORDER_SOFT),
                                );
                                ui.add_space(2.0);
                                if menu_item(ui, "Reset to the sample workspace…", false, None)
                                    .clicked()
                                {
                                    chosen = Some(Choice::AskReset);
                                }
                            }
                            (Some(MenuKind::FilterStatus), _) => {
                                menu_header(ui, "Filter by status");
                                for s in Status::ALL {
                                    let on = self.filter.statuses.contains(&s);
                                    if menu_item(ui, s.label(), on, Some(s.color())).clicked() {
                                        chosen = Some(Choice::FilterStatus(s));
                                    }
                                }
                                if !self.filter.statuses.is_empty()
                                    && menu_item(ui, "Clear statuses", false, None).clicked()
                                {
                                    chosen = Some(Choice::ClearStatuses);
                                }
                            }
                            (Some(MenuKind::FilterAssignee), _) => {
                                menu_header(ui, "Filter by who");
                                let me = self.store.me.clone();
                                let on = self.filter.assignee.as_deref() == Some(me.as_str());
                                if menu_item(ui, "Assigned to me", on, None).clicked() {
                                    chosen = Some(Choice::FilterAssignee(Some(me.clone())));
                                }
                                if menu_item(ui, "Nobody", false, None).clicked() {
                                    chosen = Some(Choice::FilterAssignee(Some(String::new())));
                                }
                                let members = self.store.members.clone();
                                for m in &members {
                                    if m.name == me {
                                        continue;
                                    }
                                    let on =
                                        self.filter.assignee.as_deref() == Some(m.name.as_str());
                                    if menu_item(ui, &m.name, on, Some(m.color())).clicked() {
                                        chosen = Some(Choice::FilterAssignee(Some(m.name.clone())));
                                    }
                                }
                                if self.filter.assignee.is_some()
                                    && menu_item(ui, "Clear who", false, None).clicked()
                                {
                                    chosen = Some(Choice::FilterAssignee(None));
                                }
                            }
                            (Some(MenuKind::FilterLabel), _) => {
                                menu_header(ui, "Filter by label");
                                let labels = self.store.labels.clone();
                                for l in &labels {
                                    let on = self.filter.label.as_deref() == Some(l.name.as_str());
                                    if menu_item(ui, &l.name, on, Some(l.color())).clicked() {
                                        chosen = Some(Choice::FilterLabel(l.name.clone()));
                                    }
                                }
                                if self.filter.label.is_some()
                                    && menu_item(ui, "Clear label filter", false, None).clicked()
                                {
                                    chosen = Some(Choice::FilterLabel(String::new()));
                                }
                                ui.add_space(2.0);
                                let (r, _) = ui.allocate_exact_size(
                                    vec2(ui.available_width(), 1.0),
                                    Sense::hover(),
                                );
                                ui.painter().line_segment(
                                    [r.min, r.max],
                                    Stroke::new(1.0_f32, BORDER_SOFT),
                                );
                                ui.add_space(2.0);
                                menu_header(ui, "Also");
                                let status_note = if self.filter.statuses.is_empty() {
                                    "Any status".to_string()
                                } else {
                                    self.filter
                                        .statuses
                                        .iter()
                                        .map(|s| s.label())
                                        .collect::<Vec<_>>()
                                        .join(", ")
                                };
                                let who_note = match self.filter.assignee.as_deref() {
                                    None => "Anyone".to_string(),
                                    Some(n) if n == self.store.me => "Me".to_string(),
                                    Some(n) => n.to_string(),
                                };
                                if menu_item(ui, &format!("Status: {}", status_note), false, None)
                                    .clicked()
                                {
                                    chosen = Some(Choice::OpenStatusMenu);
                                }
                                if menu_item(ui, &format!("Who: {}", who_note), false, None).clicked()
                                {
                                    chosen = Some(Choice::OpenWhoMenu);
                                }
                                let cycle_note = match self.filter.cycle.clone() {
                                    None => "Any cycle".to_string(),
                                    Some(c) => c,
                                };
                                if menu_item(ui, &format!("Cycle: {}", cycle_note), false, None)
                                    .clicked()
                                {
                                    chosen = Some(Choice::OpenCycleMenu);
                                }
                            }
                            (None, Some(Target::Status(num))) => {
                                menu_header(ui, "Status");
                                for s in Status::ALL {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].status == s)
                                        .unwrap_or(false);
                                    if menu_item(ui, s.label(), on, Some(s.color())).clicked() {
                                        chosen = Some(Choice::Status(num, s));
                                    }
                                }
                            }
                            (None, Some(Target::Priority(num))) => {
                                menu_header(ui, "Priority");
                                for p in Priority::ALL {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].priority == p)
                                        .unwrap_or(false);
                                    if menu_item(ui, p.label(), on, None).clicked() {
                                        chosen = Some(Choice::Priority(num, p));
                                    }
                                }
                            }
                            (None, Some(Target::Assignee(num))) => {
                                menu_header(ui, "Assignee");
                                if menu_item(ui, "No assignee", false, None).clicked() {
                                    chosen = Some(Choice::Assignee(num, None));
                                }
                                let members = self.store.members.clone();
                                for m in &members {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].assignee.as_deref() == Some(m.name.as_str()))
                                        .unwrap_or(false);
                                    if menu_item(ui, &m.name, on, Some(m.color())).clicked() {
                                        chosen = Some(Choice::Assignee(num, Some(m.name.clone())));
                                    }
                                }
                            }
                            (None, Some(Target::Project(num))) => {
                                menu_header(ui, "Project");
                                let projects = self.store.projects.clone();
                                for p in &projects {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].project == p.name)
                                        .unwrap_or(false);
                                    if menu_item(ui, &p.name, on, Some(p.color())).clicked() {
                                        chosen = Some(Choice::Project(num, p.name.clone()));
                                    }
                                }
                            }
                            (None, Some(Target::Labels(num))) => {
                                menu_header(ui, "Labels");
                                let labels = self.store.labels.clone();
                                for l in &labels {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].labels.contains(&l.name))
                                        .unwrap_or(false);
                                    if menu_item(ui, &l.name, on, Some(l.color())).clicked() {
                                        chosen = Some(Choice::ToggleLabel(num, l.name.clone()));
                                    }
                                }
                            }
                            (None, Some(Target::Due(num))) => {
                                menu_header(ui, "Due date");
                                let today = model::today_days();
                                for (label, off) in [
                                    ("Today", 0i64),
                                    ("Tomorrow", 1),
                                    ("In three days", 3),
                                    ("In one week", 7),
                                    ("In two weeks", 14),
                                ] {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].due == Some(today + off))
                                        .unwrap_or(false);
                                    if menu_item(ui, label, on, None).clicked() {
                                        chosen = Some(Choice::Due(num, Some(today + off)));
                                    }
                                }
                                if menu_item(ui, "Pick a date…", false, None).clicked() {
                                    chosen = Some(Choice::OpenCalendar(num));
                                }
                                if menu_item(ui, "Clear due date", false, None).clicked() {
                                    chosen = Some(Choice::Due(num, None));
                                }
                            }
                            (None, Some(Target::Estimate(num))) => {
                                menu_header(ui, "Estimate");
                                for e in [1u8, 2, 3, 5, 8] {
                                    let on = self
                                        .store
                                        .issue_index(num)
                                        .map(|i| self.store.issues[i].estimate == Some(e))
                                        .unwrap_or(false);
                                    if menu_item(ui, &format!("{} points", e), on, None).clicked() {
                                        chosen = Some(Choice::Estimate(num, Some(e)));
                                    }
                                }
                                if menu_item(ui, "No estimate", false, None).clicked() {
                                    chosen = Some(Choice::Estimate(num, None));
                                }
                            }
                            (None, Some(Target::Cycle(num))) => {
                                menu_header(ui, "Cycle");
                                if menu_item(ui, "No cycle", false, None).clicked() {
                                    chosen = Some(Choice::Cycle(num, None));
                                }
                                let cycles = self.store.cycles.clone();
                                let current = self
                                    .store
                                    .issue_index(num)
                                    .and_then(|i| self.store.issues[i].cycle.clone());
                                for c in &cycles {
                                    let on = current.as_deref() == Some(c.name.as_str());
                                    if menu_item(ui, &c.name, on, None).clicked() {
                                        chosen = Some(Choice::Cycle(num, Some(c.name.clone())));
                                    }
                                }
                            }
                            (Some(MenuKind::FilterCycle), _) => {
                                menu_header(ui, "Filter by cycle");
                                let cycles = self.store.cycles.clone();
                                for c in &cycles {
                                    let on = self.filter.cycle.as_deref() == Some(c.name.as_str());
                                    if menu_item(ui, &c.name, on, None).clicked() {
                                        chosen = Some(Choice::FilterCycle(c.name.clone()));
                                    }
                                }
                                if self.filter.cycle.is_some()
                                    && menu_item(ui, "Clear cycle", false, None).clicked()
                                {
                                    chosen = Some(Choice::FilterCycle(String::new()));
                                }
                            }
                            (None, Some(Target::BulkStatus)) => {
                                menu_header(ui, "Set status");
                                for st in Status::ALL {
                                    if menu_item(ui, st.label(), false, Some(st.color())).clicked() {
                                        chosen = Some(Choice::BulkStatus(Vec::new(), st));
                                    }
                                }
                            }
                            (None, Some(Target::BulkPriority)) => {
                                menu_header(ui, "Set priority");
                                for pr in Priority::ALL {
                                    if menu_item(ui, pr.label(), false, None).clicked() {
                                        chosen = Some(Choice::BulkPriority(Vec::new(), pr));
                                    }
                                }
                            }
                            (None, Some(Target::BulkAssignee)) => {
                                menu_header(ui, "Assign to");
                                if menu_item(ui, "No assignee", false, None).clicked() {
                                    chosen = Some(Choice::BulkAssignee(Vec::new(), None));
                                }
                                let members = self.store.members.clone();
                                for m in &members {
                                    if menu_item(ui, &m.name, false, Some(m.color())).clicked() {
                                        chosen = Some(Choice::BulkAssignee(
                                            Vec::new(),
                                            Some(m.name.clone()),
                                        ));
                                    }
                                }
                            }
                            (None, Some(Target::BulkCycle)) => {
                                menu_header(ui, "Move to cycle");
                                if menu_item(ui, "No cycle", false, None).clicked() {
                                    chosen = Some(Choice::BulkCycle(Vec::new(), None));
                                }
                                let cycles = self.store.cycles.clone();
                                for c in &cycles {
                                    if menu_item(ui, &c.name, false, None).clicked() {
                                        chosen = Some(Choice::BulkCycle(
                                            Vec::new(),
                                            Some(c.name.clone()),
                                        ));
                                    }
                                }
                            }
                            _ => {}
                        }
                    });
            });

        if area.response.clicked_elsewhere() && self.menu.is_some() {
            // handled by the backdrop
        }


        if let Some(choice) = chosen {
            // Some choices open another menu; close the current one first so
            // the new one is not cleared away in the same breath.
            self.menu = None;
            self.apply(choice);
        }
    }

    fn apply(&mut self, choice: Choice) {
        match choice {
            Choice::Group(g) => self.group = g,
            Choice::ToggleCompleted => self.show_completed = !self.show_completed,
            Choice::FilterStatus(s) => {
                if let Some(i) = self.filter.statuses.iter().position(|x| *x == s) {
                    self.filter.statuses.remove(i);
                } else {
                    self.filter.statuses.push(s);
                }
                if self.filter.statuses.is_empty() && self.filter.label.is_none() {
                    self.filter.title = "All issues".into();
                } else if !self.filter.title.contains("filter") {
                    self.filter.title = "Filtered".into();
                }
            }
            Choice::ClearStatuses => {
                self.filter.statuses.clear();
                if self.filter.label.is_none() && self.filter.project.is_none() {
                    self.filter.title = "All issues".into();
                }
            }
            Choice::FilterAssignee(a) => {
                self.filter.assignee = a.clone().filter(|s| !s.is_empty());
                if self.filter.assignee.is_none() {
                    self.filter.title = "All issues".into();
                } else if self.filter.assignee.as_deref() == Some(self.store.me.as_str()) {
                    self.filter.title = "My issues".into();
                } else {
                    self.filter.title = "Filtered".into();
                }
            }
            Choice::OpenStatusMenu => {
                self.menu = Some(Menu {
                    pos: self.menu.as_ref().map(|m| m.pos).unwrap_or(egui::pos2(600.0, 300.0)),
                    target: None,
                    kind: Some(MenuKind::FilterStatus),
                });
                self.menu_opened_frame = self.frame;
            }
            Choice::OpenCycleMenu => {
                self.menu = Some(Menu {
                    pos: self.menu.as_ref().map(|m| m.pos).unwrap_or(egui::pos2(600.0, 300.0)),
                    target: None,
                    kind: Some(MenuKind::FilterCycle),
                });
                self.menu_opened_frame = self.frame;
            }
            Choice::OpenWhoMenu => {
                self.menu = Some(Menu {
                    pos: self.menu.as_ref().map(|m| m.pos).unwrap_or(egui::pos2(600.0, 300.0)),
                    target: None,
                    kind: Some(MenuKind::FilterAssignee),
                });
                self.menu_opened_frame = self.frame;
            }
            Choice::ShowAll => {
                self.filter = Filter {
                    title: "All issues".into(),
                    ..Default::default()
                };
                self.scope = Scope::All;
            }
            Choice::ShowMine => {
                let me = self.store.me.clone();
                self.filter = Filter {
                    title: "My issues".into(),
                    assignee: Some(me),
                    ..Default::default()
                };
                self.scope = Scope::All;
            }
            Choice::ShowInbox => self.open_inbox(),
            Choice::AskReset => self.confirm_reset = true,
            Choice::ClearFilters => {
                self.filter = Filter {
                    title: "All issues".into(),
                    ..Default::default()
                };
                self.search.clear();
            }
            Choice::SaveView => {
                self.open_make(MakeKind::View);
            }
            Choice::OpenCalendar(num) => {
                let day = self
                    .store
                    .issue_index(num)
                    .and_then(|i| self.store.issues[i].due)
                    .unwrap_or_else(model::today_days);
                let (y, m) = model::year_month(day);
                self.due_picker = Some(DuePicker {
                    number: num,
                    year: y,
                    month: m,
                    pos: egui::pos2(0.0, 0.0),
                });
            }
            Choice::CollapseAll => {
                for (name, status, _) in self.groups(&self.visible()) {
                    let key = format!("{}-{}", name, status.map(|s| s.label()).unwrap_or(""));
                    self.collapsed.insert(key);
                }
            }
            Choice::ExpandAll => self.collapsed.clear(),
            Choice::FilterLabel(l) => {
                if l.is_empty() {
                    self.filter.label = None;
                    self.filter.title = "All issues".into();
                } else {
                    self.filter.label = Some(l.clone());
                    self.filter.title = l;
                }
            }
            Choice::Status(num, s) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].status = s;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::Priority(num, p) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].priority = p;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::Assignee(num, a) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].assignee = a;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::Project(num, p) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].project = p;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::ToggleLabel(num, name) => {
                if let Some(i) = self.store.issue_index(num) {
                    let issue = &mut self.store.issues[i];
                    if let Some(pos) = issue.labels.iter().position(|x| x == &name) {
                        issue.labels.remove(pos);
                    } else {
                        issue.labels.push(name);
                    }
                    issue.updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::Due(num, d) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].due = d;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::Estimate(num, e) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].estimate = e;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::Cycle(num, c) => {
                if let Some(i) = self.store.issue_index(num) {
                    self.store.issues[i].cycle = c;
                    self.store.issues[i].updated = model::today_days();
                    self.mark_dirty();
                }
            }
            Choice::FilterCycle(c) => {
                if c.is_empty() {
                    self.filter.cycle = None;
                    self.filter.title = "All issues".into();
                } else {
                    self.filter.cycle = Some(c.clone());
                    self.filter.title = c;
                }
            }
            Choice::BulkStatus(nums, st) => {
                for n in self.bulk_targets(nums) {
                    if let Some(i) = self.store.issue_index(n) {
                        self.store.issues[i].status = st;
                        self.store.issues[i].updated = model::today_days();
                    }
                }
                self.mark_dirty();
                self.toast = Some((format!("Status set on {} issues", self.picked().len()), 0.0));
            }
            Choice::BulkPriority(nums, pr) => {
                for n in self.bulk_targets(nums) {
                    if let Some(i) = self.store.issue_index(n) {
                        self.store.issues[i].priority = pr;
                        self.store.issues[i].updated = model::today_days();
                    }
                }
                self.mark_dirty();
                self.toast = Some((format!("Priority set on {} issues", self.picked().len()), 0.0));
            }
            Choice::BulkAssignee(nums, who) => {
                for n in self.bulk_targets(nums) {
                    if let Some(i) = self.store.issue_index(n) {
                        self.store.issues[i].assignee = who.clone();
                        self.store.issues[i].updated = model::today_days();
                    }
                }
                self.mark_dirty();
                self.toast = Some((format!("Reassigned {} issues", self.picked().len()), 0.0));
            }
            Choice::BulkCycle(nums, c) => {
                for n in self.bulk_targets(nums) {
                    if let Some(i) = self.store.issue_index(n) {
                        self.store.issues[i].cycle = c.clone();
                        self.store.issues[i].updated = model::today_days();
                    }
                }
                self.mark_dirty();
                self.toast = Some((format!("Moved {} issues", self.picked().len()), 0.0));
            }
        }
    }

    /// Every issue a bulk action applies to: the picked ones plus the open one.
    fn picked(&self) -> Vec<u32> {
        let mut out = self.multi.clone();
        if let Some(s) = self.selected {
            if !out.contains(&s) {
                out.push(s);
            }
        }
        out
    }

    fn bulk_targets(&self, extra: Vec<u32>) -> Vec<u32> {
        let mut out = self.picked();
        for n in extra {
            if !out.contains(&n) {
                out.push(n);
            }
        }
        out
    }

    // ---------------- ui: create dialog ----------------

    fn create_dialog(&mut self, ctx: &egui::Context) {
        if self.create.is_none() {
            return;
        }
        let screen = ctx.screen_rect();
        // The backdrop must not swallow the very click that opened the dialog,
        // or it would close again on the same frame.
        let just_opened = self.frame == self.create_opened_frame;
        egui::Area::new(Id::new("create_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter()
                    .rect_filled(r, CornerRadius::ZERO, Color32::from_black_alpha(170));
                if resp.clicked() && !just_opened {
                    self.create = None;
                }
            });

        let width = 560.0;
        let mut submit = false;
        let mut cancel = false;
        egui::Area::new(Id::new("create_dialog"))
            .fixed_pos(pos2(
                screen.center().x - width / 2.0,
                screen.center().y - 190.0,
            ))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(18, 18, 21))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(46, 47, 54)))
                    .corner_radius(CornerRadius::same(10))
                    .inner_margin(egui::Margin::same(16))
                    .show(ui, |ui| {
                        ui.set_width(width - 32.0);
                        ui.horizontal(|ui| {
                            ui.add(
                                egui::Label::new(
                                    RichText::new("New issue").size(13.0).color(TEXT_DIM),
                                )
                                .selectable(false),
                            );
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                ui.add(
                                    egui::Label::new(
                                        RichText::new("Esc to close").size(11.0).color(TEXT_FAINT),
                                    )
                                    .selectable(false),
                                );
                            });
                        });
                        ui.add_space(10.0);

                        let Some(mut draft) = self.create.take() else {
                            return;
                        };
                        let title_resp = ui.add_sized(
                            vec2(ui.available_width(), 34.0),
                            egui::TextEdit::singleline(&mut draft.title)
                                .hint_text("Issue title")
                                .frame(false)
                                .font(FontId::proportional(17.0))
                                .text_color(TEXT)
                                .desired_width(f32::INFINITY),
                        );
                        if draft.focus {
                            title_resp.request_focus();
                            draft.focus = false;
                        }
                        // hairline under the title, so the field reads as editable
                        let (hr, _) = ui.allocate_exact_size(
                            vec2(ui.available_width(), 1.0),
                            Sense::hover(),
                        );
                        ui.painter().line_segment([hr.min, hr.max], Stroke::new(1.0_f32, BORDER_SOFT));
                        ui.add_space(8.0);
                        ui.add_sized(
                            vec2(ui.available_width(), 72.0),
                            egui::TextEdit::multiline(&mut draft.description)
                                .hint_text("Add a description…")
                                .frame(false)
                                .font(FontId::proportional(12.5))
                                .text_color(TEXT_DIM)
                                .desired_width(f32::INFINITY),
                        );
                        ui.add_space(12.0);
                        ui.horizontal(|ui| {
                            let projects: Vec<String> =
                                self.store.projects.iter().map(|p| p.name.clone()).collect();
                            combo_chip(
                                ui,
                                "new_project",
                                projects
                                    .get(draft.project)
                                    .cloned()
                                    .unwrap_or_else(|| "Project".into()),
                                190.0,
                                |ui| {
                                    for (i, name) in projects.iter().enumerate() {
                                        ui.selectable_value(&mut draft.project, i, name);
                                    }
                                },
                            );
                            combo_chip(ui, "new_status", draft.status.label().into(), 120.0, |ui| {
                                for s in Status::ALL {
                                    ui.selectable_value(&mut draft.status, s, s.label());
                                }
                            });
                            combo_chip(
                                ui,
                                "new_priority",
                                draft.priority.label().into(),
                                120.0,
                                |ui| {
                                    for p in Priority::ALL {
                                        ui.selectable_value(&mut draft.priority, p, p.label());
                                    }
                                },
                            );
                        });
                        ui.add_space(16.0);
                        ui.horizontal(|ui| {
                            let create_btn = ui.add(
                                egui::Button::new(
                                    RichText::new("Create issue").size(12.5).color(Color32::WHITE),
                                )
                                .fill(Color32::from_rgb(104, 92, 226))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(112.0, 30.0)),
                            );
                            self.remember("create-submit", create_btn.rect);
                            if create_btn.clicked() {
                                submit = true;
                            }
                            if ui
                                .add(egui::Button::new(
                                    RichText::new("Cancel").size(12.5).color(TEXT_DIM),
                                )
                                .fill(Color32::from_rgb(24, 24, 28))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(74.0, 30.0)))
                                .clicked()
                            {
                                cancel = true;
                            }
                        });

                        if ui.input(|i| i.key_pressed(egui::Key::Escape)) {
                            cancel = true;
                        }
                        if ui.input(|i| i.modifiers.command && i.key_pressed(egui::Key::Enter)) {
                            submit = true;
                        }

                        if cancel {
                            self.create = None;
                        } else {
                            self.create = Some(draft);
                        }
                    });
            });

        if submit {
            self.create_issue();
        }
    }

    // ---------------- ui: name dialogs ----------------

    /// The small dialog that creates a project, a label or a saved view.
    fn make_dialog(&mut self, ctx: &egui::Context) {
        if self.make.is_none() {
            return;
        }
        let screen = ctx.screen_rect();
        let just_opened = self.frame == self.make_opened_frame;
        egui::Area::new(Id::new("make_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter()
                    .rect_filled(r, CornerRadius::ZERO, Color32::from_black_alpha(170));
                if resp.clicked() && !just_opened {
                    self.make = None;
                }
            });

        let width = 420.0;
        let mut submit = false;
        let mut cancel = false;
        egui::Area::new(Id::new("make_dialog"))
            .fixed_pos(pos2(
                screen.center().x - width / 2.0,
                screen.center().y - 130.0,
            ))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(18, 18, 21))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(46, 47, 54)))
                    .corner_radius(CornerRadius::same(10))
                    .inner_margin(egui::Margin::same(16))
                    .show(ui, |ui| {
                        ui.set_width(width - 32.0);
                        let Some(mut draft) = self.make.take() else {
                            return;
                        };
                        let title = match draft.kind {
                            MakeKind::Project => "New project",
                            MakeKind::Label => "New label",
                            MakeKind::View => "Save current view",
                            MakeKind::Cycle => "New cycle",
                        };
                        let hint = match draft.kind {
                            MakeKind::Project => "Project name",
                            MakeKind::Label => "Label name",
                            MakeKind::View => "View name",
                            MakeKind::Cycle => "Cycle name",
                        };
                        ui.add(
                            egui::Label::new(RichText::new(title).size(13.0).color(TEXT_DIM))
                                .selectable(false),
                        );
                        ui.add_space(10.0);
                        let resp = ui.add_sized(
                            vec2(ui.available_width(), 32.0),
                            egui::TextEdit::singleline(&mut draft.name)
                                .hint_text(hint)
                                .frame(true)
                                .font(FontId::proportional(15.0))
                                .desired_width(f32::INFINITY),
                        );
                        if draft.focus {
                            resp.request_focus();
                            draft.focus = false;
                        }
                        // Enter submits from the name field, which is the one
                        // people reach for; the buttons below still work.
                        if resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                            submit = true;
                        }

                        if draft.kind == MakeKind::Project {
                            ui.add_space(10.0);
                            ui.horizontal(|ui| {
                                ui.add(
                                    egui::Label::new(
                                        RichText::new("Key").size(11.5).color(TEXT_FAINT),
                                    )
                                    .selectable(false),
                                );
                                ui.add_space(6.0);
                                let kr = ui.add_sized(
                                    vec2(80.0, 26.0),
                                    egui::TextEdit::singleline(&mut draft.extra)
                                        .hint_text("WEB")
                                        .frame(true)
                                        .font(FontId::proportional(12.5))
                                        .desired_width(80.0),
                                );
                                if kr.lost_focus()
                                    && ui.input(|i| i.key_pressed(egui::Key::Enter))
                                {
                                    submit = true;
                                }
                            });
                        }

                        if draft.kind == MakeKind::Cycle {
                            // A cycle is a length of time, not a colour: say what
                            // it will cover so the dates are never a surprise.
                            ui.add_space(8.0);
                            let today = model::today_days();
                            ui.add(
                                egui::Label::new(
                                    RichText::new(format!(
                                        "Two weeks, {} to {}",
                                        model::format_day(today),
                                        model::format_day(today + 13)
                                    ))
                                    .size(11.5)
                                    .color(TEXT_FAINT),
                                )
                                .selectable(false),
                            );
                        }

                        if draft.kind != MakeKind::View && draft.kind != MakeKind::Cycle {
                            ui.add_space(12.0);
                            ui.horizontal(|ui| {
                                for (i, rgb) in SWATCHES.iter().enumerate() {
                                    let color = Color32::from_rgb(rgb.0, rgb.1, rgb.2);
                                    let (rect, r) =
                                        ui.allocate_exact_size(vec2(20.0, 20.0), Sense::click());
                                    let on = draft.swatch == i;
                                    ui.painter().circle_filled(rect.center(), 8.0, color);
                                    if on {
                                        ui.painter().circle_stroke(
                                            rect.center(),
                                            10.0,
                                            Stroke::new(1.4_f32, TEXT),
                                        );
                                    } else if r.hovered() {
                                        ui.painter().circle_stroke(
                                            rect.center(),
                                            10.0,
                                            Stroke::new(1.0_f32, TEXT_FAINT),
                                        );
                                    }
                                    if r.clicked() {
                                        draft.swatch = i;
                                    }
                                }
                            });
                        }

                        if draft.kind == MakeKind::View {
                            ui.add_space(8.0);
                            let mut parts: Vec<String> = Vec::new();
                            if let Some(p) = &self.filter.project {
                                parts.push(p.clone());
                            }
                            if let Some(l) = &self.filter.label {
                                parts.push(l.clone());
                            }
                            if let Some(a) = &self.filter.assignee {
                                parts.push(format!("who: {}", a));
                            }
                            for s in &self.filter.statuses {
                                parts.push(s.label().to_string());
                            }
                            if !self.search.trim().is_empty() {
                                parts.push(format!("\"{}\"", self.search.trim()));
                            }
                            let note = if parts.is_empty() {
                                "Saves the whole list, with no filters.".to_string()
                            } else {
                                format!("Saves: {}", parts.join(" · "))
                            };
                            ui.add(
                                egui::Label::new(
                                    RichText::new(note).size(11.5).color(TEXT_FAINT),
                                )
                                .selectable(false),
                            );
                        }

                        ui.add_space(16.0);
                        ui.horizontal(|ui| {
                            let create = ui.add(
                                egui::Button::new(
                                    RichText::new(match draft.kind {
                                        MakeKind::Project => "Create project",
                                        MakeKind::Label => "Create label",
                                        MakeKind::View => "Save view",
                                        MakeKind::Cycle => "Start cycle",
                                    })
                                    .size(12.5)
                                    .color(Color32::WHITE),
                                )
                                .fill(Color32::from_rgb(104, 92, 226))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(124.0, 30.0)),
                            );
                            self.remember("make-submit", create.rect);
                            if create.clicked() {
                                submit = true;
                            }
                            let cancel_btn = ui.add(
                                egui::Button::new(
                                    RichText::new("Cancel").size(12.5).color(TEXT_DIM),
                                )
                                .fill(Color32::from_rgb(24, 24, 28))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(74.0, 30.0)),
                            );
                            if cancel_btn.clicked() {
                                cancel = true;
                            }
                        });
                        if ui.input(|i| i.key_pressed(egui::Key::Escape)) {
                            cancel = true;
                        }

                        if cancel {
                            self.make = None;
                        } else {
                            self.make = Some(draft);
                        }
                    });
            });

        if submit {
            // A rejected name keeps the dialog open, so the person can fix it.
            if !self.commit_make() {
                self.toast = Some(("That name is empty or already used".into(), 0.0));
            }
        }
    }

    /// The rename dialog for a project or a label.
    fn rename_dialog(&mut self, ctx: &egui::Context) {
        let Some(mut draft) = self.renaming.clone() else {
            return;
        };
        let (kind, old) = (draft.kind, draft.old.clone());
        let screen = ctx.screen_rect();
        let mut done = false;
        let mut cancel = false;
        egui::Area::new(Id::new("rename_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter()
                    .rect_filled(r, CornerRadius::ZERO, Color32::from_black_alpha(170));
                if resp.clicked() {
                    cancel = true;
                }
            });
        let width = 420.0;
        egui::Area::new(Id::new("rename_dialog"))
            .fixed_pos(pos2(
                screen.center().x - width / 2.0,
                screen.center().y - 90.0,
            ))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(18, 18, 21))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(46, 47, 54)))
                    .corner_radius(CornerRadius::same(10))
                    .inner_margin(egui::Margin::same(16))
                    .show(ui, |ui| {
                        ui.set_width(width - 32.0);
                        let title = match kind {
                            RenameKind::Project => "Rename project",
                            RenameKind::Label => "Rename label",
                        };
                        ui.add(
                            egui::Label::new(RichText::new(title).size(13.0).color(TEXT_DIM))
                                .selectable(false),
                        );
                        ui.add_space(10.0);
                        let resp = ui.add_sized(
                            vec2(ui.available_width(), 32.0),
                            egui::TextEdit::singleline(&mut draft.text)
                                .frame(true)
                                .font(FontId::proportional(15.0))
                                .desired_width(f32::INFINITY),
                        );
                        self.remember("rename-field", resp.rect);
                        // The field is ready to type in, and Enter commits, the
                        // way a rename box usually behaves.
                        if !resp.has_focus() {
                            resp.request_focus();
                        }
                        let enter = ui.input(|i| i.key_pressed(egui::Key::Enter));
                        if enter && (resp.has_focus() || resp.lost_focus()) {
                            done = true;
                        }
                        ui.add_space(16.0);
                        ui.horizontal(|ui| {
                            let ok_btn = ui.add(
                                egui::Button::new(
                                    RichText::new("Rename").size(12.5).color(Color32::WHITE),
                                )
                                .fill(Color32::from_rgb(104, 92, 226))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(96.0, 30.0)),
                            );
                            self.remember("rename-submit", ok_btn.rect);
                            if ok_btn.clicked() {
                                done = true;
                            }
                            if ui
                                .add(
                                    egui::Button::new(
                                        RichText::new("Cancel").size(12.5).color(TEXT_DIM),
                                    )
                                    .fill(Color32::from_rgb(24, 24, 28))
                                    .corner_radius(CornerRadius::same(6))
                                    .min_size(vec2(74.0, 30.0)),
                                )
                                .clicked()
                            {
                                cancel = true;
                            }
                        });
                        if ui.input(|i| i.key_pressed(egui::Key::Escape)) {
                            cancel = true;
                        }
                    });
            });
        let name = draft.text.clone();
        if cancel {
            self.renaming = None;
            return;
        }
        if !done && self.renaming.is_some() {
            // keep what was typed for the next frame
            self.renaming = Some(draft.clone());
        }
        if done {
            let ok = match kind {
                RenameKind::Project => {
                    let ok = self.store.rename_project(&old, &name);
                    if ok && self.filter.project.as_deref() == Some(old.as_str()) {
                        self.filter.project = Some(name.trim().to_string());
                        self.filter.title = name.trim().to_string();
                    }
                    ok
                }
                RenameKind::Label => {
                    let ok = self.store.rename_label(&old, &name);
                    if ok && self.filter.label.as_deref() == Some(old.as_str()) {
                        self.filter.label = Some(name.trim().to_string());
                        self.filter.title = name.trim().to_string();
                    }
                    ok
                }
            };
            if ok {
                self.renaming = None;
                self.dirty = true;
                self.toast = Some(("Renamed".into(), 0.0));
            } else {
                self.toast = Some(("That name is empty or already used".into(), 0.0));
                self.renaming = Some(draft);
            }
        }
    }

    /// A month grid for picking any due date.
    fn due_picker_ui(&mut self, ctx: &egui::Context) {
        let Some(picker) = self.due_picker.as_ref() else {
            return;
        };
        let (number, mut year, mut month) = (picker.number, picker.year, picker.month);
        let anchor = if picker.pos.x > 1.0 {
            picker.pos
        } else {
            pos2(ctx.screen_rect().center().x - 140.0, 260.0)
        };
        let today = model::today_days();
        let mut pick: Option<i64> = None;
        let mut cancel = false;
        let mut nav: i32 = 0;

        let screen = ctx.screen_rect();
        egui::Area::new(Id::new("due_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .interactable(true)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter().rect_filled(r, CornerRadius::ZERO, Color32::TRANSPARENT);
                if resp.clicked() {
                    cancel = true;
                }
            });

        egui::Area::new(Id::new("due_picker"))
            .fixed_pos(anchor)
            .order(egui::Order::Foreground)
            .constrain(true)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(20, 20, 24))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(42, 43, 49)))
                    .corner_radius(CornerRadius::same(8))
                    .inner_margin(egui::Margin::same(10))
                    .show(ui, |ui| {
                        ui.set_width(240.0);
                        ui.horizontal(|ui| {
                            let prev = ui.add(
                                egui::Button::new(RichText::new("‹").size(14.0).color(TEXT_DIM))
                                    .fill(Color32::TRANSPARENT)
                                    .min_size(vec2(22.0, 22.0)),
                            );
                            self.remember("calendar-prev", prev.rect);
                            if prev.clicked() {
                                nav = -1;
                            }
                            ui.add_space(2.0);
                            ui.add(
                                egui::Label::new(
                                    RichText::new(format!(
                                        "{} {}",
                                        model::MONTH_NAMES[(month as usize - 1).min(11)],
                                        year
                                    ))
                                    .size(12.5)
                                    .color(TEXT),
                                )
                                .selectable(false),
                            );
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                let next = ui.add(
                                    egui::Button::new(
                                        RichText::new("›").size(14.0).color(TEXT_DIM),
                                    )
                                    .fill(Color32::TRANSPARENT)
                                    .min_size(vec2(22.0, 22.0)),
                                );
                                self.remember("calendar-next", next.rect);
                                if next.clicked() {
                                    nav = 1;
                                }
                            });
                        });
                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            for d in ["M", "T", "W", "T", "F", "S", "S"] {
                                let (rect, _) =
                                    ui.allocate_exact_size(vec2(32.0, 16.0), Sense::hover());
                                ui.painter().text(
                                    rect.center(),
                                    Align2::CENTER_CENTER,
                                    d,
                                    FontId::proportional(10.0),
                                    TEXT_FAINT,
                                );
                            }
                        });
                        ui.add_space(2.0);
                        let first = model::days_from_civil(year, month, 1);
                        let lead = model::weekday(first) as usize;
                        let count = model::days_in_month(year, month) as usize;
                        let cells = lead + count;
                        let rows = cells.div_ceil(7);
                        for row in 0..rows {
                            ui.horizontal(|ui| {
                                for col in 0..7 {
                                    let idx = row * 7 + col;
                                    if idx < lead || idx >= cells {
                                        ui.allocate_exact_size(
                                            vec2(32.0, 26.0),
                                            Sense::hover(),
                                        );
                                        continue;
                                    }
                                    let day = first + (idx - lead) as i64;
                                    let (rect, resp) = ui
                                        .allocate_exact_size(vec2(32.0, 26.0), Sense::click());
                                    let selected = self
                                        .store
                                        .issue_index(number)
                                        .and_then(|i| self.store.issues[i].due)
                                        == Some(day);
                                    if selected {
                                        ui.painter().rect_filled(
                                            rect,
                                            CornerRadius::same(5),
                                            ACCENT,
                                        );
                                    } else if resp.hovered() {
                                        ui.painter().rect_filled(
                                            rect,
                                            CornerRadius::same(5),
                                            BG_HOVER,
                                        );
                                    } else if day == today {
                                        ui.painter().rect_stroke(
                                            rect,
                                            CornerRadius::same(5),
                                            Stroke::new(1.0_f32, BORDER),
                                            egui::StrokeKind::Inside,
                                        );
                                    }
                                    let col_txt = if selected {
                                        Color32::WHITE
                                    } else if day == today {
                                        TEXT
                                    } else {
                                        TEXT_DIM
                                    };
                                    ui.painter().text(
                                        rect.center(),
                                        Align2::CENTER_CENTER,
                                        model::day_of_month(day).to_string(),
                                        FontId::proportional(11.5),
                                        col_txt,
                                    );
                                    self.remember(
                                        &format!("calendar-day-{}", model::day_of_month(day)),
                                        rect,
                                    );
                                    if resp.clicked() {
                                        pick = Some(day);
                                    }
                                }
                            });
                        }
                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            if ui
                                .add(
                                    egui::Button::new(
                                        RichText::new("Today").size(11.5).color(TEXT_DIM),
                                    )
                                    .fill(Color32::from_rgb(26, 26, 31))
                                    .corner_radius(CornerRadius::same(5))
                                    .min_size(vec2(58.0, 24.0)),
                                )
                                .clicked()
                            {
                                pick = Some(today);
                            }
                            let clear_btn = ui.add(
                                egui::Button::new(RichText::new("Clear").size(11.5).color(TEXT_DIM))
                                    .fill(Color32::from_rgb(26, 26, 31))
                                    .corner_radius(CornerRadius::same(5))
                                    .min_size(vec2(58.0, 24.0)),
                            );
                            self.remember("calendar-clear", clear_btn.rect);
                            if clear_btn.clicked() {
                                pick = Some(i64::MIN);
                            }
                        });
                    });
            });

        if nav != 0 {
            let mut m = month as i32 + nav;
            if m < 1 {
                m = 12;
                year -= 1;
            } else if m > 12 {
                m = 1;
                year += 1;
            }
            month = m as u32;
            if let Some(p) = self.due_picker.as_mut() {
                p.year = year;
                p.month = month;
            }
        }
        if let Some(day) = pick {
            if let Some(i) = self.store.issue_index(number) {
                self.store.issues[i].due = if day == i64::MIN { None } else { Some(day) };
                self.store.issues[i].updated = model::today_days();
                self.dirty = true;
            }
            self.due_picker = None;
        } else if cancel {
            self.due_picker = None;
        }
    }

    /// The one-step confirmation before an issue is deleted.
    fn delete_dialog(&mut self, ctx: &egui::Context) {
        let Some(number) = self.confirm_delete else {
            return;
        };
        let title = self
            .store
            .issue_index(number)
            .map(|i| self.store.issues[i].title.clone())
            .unwrap_or_default();
        let screen = ctx.screen_rect();
        let mut cancel = false;
        let mut go = false;
        egui::Area::new(Id::new("delete_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter()
                    .rect_filled(r, CornerRadius::ZERO, Color32::from_black_alpha(170));
                if resp.clicked() {
                    cancel = true;
                }
            });
        let width = 420.0;
        egui::Area::new(Id::new("delete_dialog"))
            .fixed_pos(pos2(
                screen.center().x - width / 2.0,
                screen.center().y - 80.0,
            ))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(18, 18, 21))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(46, 47, 54)))
                    .corner_radius(CornerRadius::same(10))
                    .inner_margin(egui::Margin::same(16))
                    .show(ui, |ui| {
                        ui.set_width(width - 32.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new("Delete this issue?").size(14.0).color(TEXT),
                            )
                            .selectable(false),
                        );
                        ui.add_space(4.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new(title).size(12.0).color(TEXT_DIM),
                            )
                            .selectable(false),
                        );
                        ui.add_space(14.0);
                        ui.horizontal(|ui| {
                            let d = ui.add(
                                egui::Button::new(
                                    RichText::new("Delete").size(12.5).color(Color32::WHITE),
                                )
                                .fill(Color32::from_rgb(190, 60, 56))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(88.0, 30.0)),
                            );
                            self.remember("confirm-delete", d.rect);
                            if d.clicked() {
                                go = true;
                            }
                            if ui
                                .add(
                                    egui::Button::new(
                                        RichText::new("Keep it").size(12.5).color(TEXT_DIM),
                                    )
                                    .fill(Color32::from_rgb(24, 24, 28))
                                    .corner_radius(CornerRadius::same(6))
                                    .min_size(vec2(84.0, 30.0)),
                                )
                                .clicked()
                            {
                                cancel = true;
                            }
                        });
                        if ui.input(|i| i.key_pressed(egui::Key::Escape)) {
                            cancel = true;
                        }
                    });
            });
        if go {
            self.delete_issue(number);
        } else if cancel {
            self.confirm_delete = None;
        }
    }

    /// Asking before the workspace goes back to the sample issues.
    fn reset_dialog(&mut self, ctx: &egui::Context) {
        if !self.confirm_reset {
            return;
        }
        let screen = ctx.screen_rect();
        let mut cancel = false;
        let mut go = false;
        egui::Area::new(Id::new("reset_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter()
                    .rect_filled(r, CornerRadius::ZERO, Color32::from_black_alpha(170));
                if resp.clicked() {
                    cancel = true;
                }
            });
        let width = 460.0;
        egui::Area::new(Id::new("reset_dialog"))
            .fixed_pos(pos2(
                screen.center().x - width / 2.0,
                screen.center().y - 90.0,
            ))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(18, 18, 21))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(46, 47, 54)))
                    .corner_radius(CornerRadius::same(10))
                    .inner_margin(egui::Margin::same(16))
                    .show(ui, |ui| {
                        ui.set_width(width - 32.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new("Start over with the sample workspace?")
                                    .size(14.0)
                                    .color(TEXT),
                            )
                            .selectable(false),
                        );
                        ui.add_space(4.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new(
                                    "Every issue, project, label and comment you added will be replaced by the sample ones. This cannot be undone.",
                                )
                                .size(12.0)
                                .color(TEXT_DIM),
                            )
                            .selectable(false),
                        );
                        ui.add_space(14.0);
                        ui.horizontal(|ui| {
                            let d = ui.add(
                                egui::Button::new(
                                    RichText::new("Start over").size(12.5).color(Color32::WHITE),
                                )
                                .fill(Color32::from_rgb(190, 60, 56))
                                .corner_radius(CornerRadius::same(6))
                                .min_size(vec2(104.0, 30.0)),
                            );
                            self.remember("confirm-reset", d.rect);
                            if d.clicked() {
                                go = true;
                            }
                            if ui
                                .add(
                                    egui::Button::new(
                                        RichText::new("Keep my work").size(12.5).color(TEXT_DIM),
                                    )
                                    .fill(Color32::from_rgb(24, 24, 28))
                                    .corner_radius(CornerRadius::same(6))
                                    .min_size(vec2(112.0, 30.0)),
                                )
                                .clicked()
                            {
                                cancel = true;
                            }
                        });
                        if ui.input(|i| i.key_pressed(egui::Key::Escape)) {
                            cancel = true;
                        }
                    });
            });
        if go {
            self.store = Store::seed();
            self.filter = Filter {
                title: "All issues".into(),
                ..Default::default()
            };
            self.scope = Scope::All;
            self.selected = self.store.issues.first().map(|i| i.number);
            self.collapsed.clear();
            self.confirm_reset = false;
            self.dirty = true;
            self.toast = Some(("Back to the sample workspace".into(), 0.0));
        } else if cancel {
            self.confirm_reset = false;
        }
    }

    // ---------------- ui: command palette ----------------

    fn palette_ui(&mut self, ctx: &egui::Context) {
        let Some(query) = self.palette.clone() else { return };
        let screen = ctx.screen_rect();
        let just_opened = self.frame == self.palette_opened_frame;
        egui::Area::new(Id::new("palette_backdrop"))
            .fixed_pos(screen.min)
            .order(egui::Order::Middle)
            .show(ctx, |ui| {
                let (r, resp) = ui.allocate_exact_size(screen.size(), Sense::click());
                ui.painter()
                    .rect_filled(r, CornerRadius::ZERO, Color32::from_black_alpha(165));
                if resp.clicked() && !just_opened {
                    self.palette = None;
                }
            });

        let width = 560.0;
        let mut pick: Option<u32> = None;
        let mut close = false;
        let mut new_issue = false;

        egui::Area::new(Id::new("palette"))
            .fixed_pos(pos2(screen.center().x - width / 2.0, 120.0))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(Color32::from_rgb(20, 20, 24))
                    .stroke(Stroke::new(1.0_f32, Color32::from_rgb(48, 49, 56)))
                    .corner_radius(CornerRadius::same(10))
                    .inner_margin(egui::Margin::same(8))
                    .show(ui, |ui| {
                        ui.set_width(width - 16.0);
                        let mut q = query.clone();
                        let resp = ui.add_sized(
                            vec2(ui.available_width(), 30.0),
                            egui::TextEdit::singleline(&mut q)
                                .hint_text("Search issues or type a command…")
                                .font(FontId::proportional(13.5))
                                .frame(false)
                                .desired_width(f32::INFINITY),
                        );
                        if self.palette_focus {
                            resp.request_focus();
                            self.palette_focus = false;
                        }
                        self.palette = Some(q.clone());
                        ui.add_space(4.0);
                        let (r, _) = ui.allocate_exact_size(vec2(ui.available_width(), 1.0), Sense::hover());
                        ui.painter().line_segment([r.min, r.max], Stroke::new(1.0_f32, BORDER_SOFT));
                        ui.add_space(4.0);

                        let lower = q.to_lowercase();
                        let mut rows = 0;
                        if lower.is_empty() || "create issue".contains(&lower) {
                            if menu_item_sel(
                                ui,
                                "Create new issue",
                                None,
                                self.palette_index == rows,
                                Some(IconKind::Plus),
                            )
                            .clicked()
                            {
                                new_issue = true;
                            }
                            rows += 1;
                        }
                        let matches: Vec<Issue> = self
                            .store
                            .issues
                            .iter()
                            .filter(|i| {
                                lower.is_empty()
                                    || i.title.to_lowercase().contains(&lower)
                                    || i.key(&self.prefix_for(&i.project))
                                        .to_lowercase()
                                        .contains(&lower)
                            })
                            .take(7)
                            .cloned()
                            .collect();
                        for issue in &matches {
                            let key = issue.key(&self.prefix_for(&issue.project));
                            let label = format!("{}   {}", key, issue.title);
                            let on = self.palette_index == rows;
                            let resp = menu_item_sel(
                                ui,
                                &label,
                                Some(issue.status.color()),
                                on,
                                None,
                            );
                            if resp.clicked() {
                                pick = Some(issue.number);
                            }
                            if on {
                                resp.scroll_to_me(None);
                            }
                            rows += 1;
                        }
                        if rows == 0 {
                            ui.add_space(8.0);
                            ui.add(
                                egui::Label::new(
                                    RichText::new("No matching issues").size(12.0).color(TEXT_FAINT),
                                )
                                .selectable(false),
                            );
                            ui.add_space(8.0);
                        }

                        // keyboard navigation
                        let total = rows;
                        if total > 0 {
                            if ui.input(|i| i.key_pressed(egui::Key::ArrowDown)) {
                                self.palette_index = (self.palette_index + 1) % total;
                            }
                            if ui.input(|i| i.key_pressed(egui::Key::ArrowUp)) {
                                self.palette_index =
                                    (self.palette_index + total - 1) % total;
                            }
                            if ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                                if lower.is_empty() || "create issue".contains(&lower) {
                                    if self.palette_index == 0 {
                                        new_issue = true;
                                    } else if let Some(issue) = matches.get(self.palette_index - 1) {
                                        pick = Some(issue.number);
                                    }
                                } else if let Some(issue) = matches.get(self.palette_index) {
                                    pick = Some(issue.number);
                                }
                            }
                        }
                        if ui.input(|i| i.key_pressed(egui::Key::Escape)) {
                            close = true;
                        }

                        ui.add_space(4.0);
                        let (fr, _) =
                            ui.allocate_exact_size(vec2(ui.available_width(), 1.0), Sense::hover());
                        ui.painter().line_segment([fr.min, fr.max], Stroke::new(1.0_f32, BORDER_SOFT));
                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            hint_key(ui, "↑↓");
                            ui.add(
                                egui::Label::new(
                                    RichText::new("to move").size(10.5).color(TEXT_FAINT),
                                )
                                .selectable(false),
                            );
                            ui.add_space(6.0);
                            hint_key(ui, "↵");
                            ui.add(
                                egui::Label::new(
                                    RichText::new("to open").size(10.5).color(TEXT_FAINT),
                                )
                                .selectable(false),
                            );
                            ui.add_space(6.0);
                            hint_key(ui, "esc");
                            ui.add(
                                egui::Label::new(
                                    RichText::new("to close").size(10.5).color(TEXT_FAINT),
                                )
                                .selectable(false),
                            );
                        });
                    });
            });

        if let Some(n) = pick {
            self.selected = Some(n);
            self.scroll_to_selected = true;
            self.palette = None;
        }
        if new_issue {
            self.palette = None;
            self.open_new_issue();
        }
        if close {
            self.palette = None;
        }
    }

    // ---------------- ui: toast ----------------

    fn toast_ui(&mut self, ctx: &egui::Context, dt: f32) {
        if let Some((text, t)) = self.toast.clone() {
            let t = t + dt as f64;
            if t > 2.4 {
                self.toast = None;
                return;
            }
            self.toast = Some((text.clone(), t));
            egui::Area::new(Id::new("toast"))
                .anchor(Align2::CENTER_BOTTOM, vec2(0.0, -24.0))
                .order(egui::Order::Tooltip)
                .show(ctx, |ui| {
                    egui::Frame::new()
                        .fill(Color32::from_rgb(26, 26, 31))
                        .stroke(Stroke::new(1.0_f32, Color32::from_rgb(48, 49, 56)))
                        .corner_radius(CornerRadius::same(8))
                        .inner_margin(egui::Margin::symmetric(12, 7))
                        .show(ui, |ui| {
                            ui.add(
                                egui::Label::new(RichText::new(text).size(12.5).color(TEXT))
                                    .selectable(false),
                            );
                        });
                });
            ctx.request_repaint();
        }
    }

    // ---------------- shortcuts + screenshot ----------------

    fn shortcuts(&mut self, ctx: &egui::Context) {
        let (cmd_k, c_key, slash, esc, enter) = ctx.input(|i| {
            (
                (i.modifiers.command || i.modifiers.ctrl) && i.key_pressed(egui::Key::K),
                !i.modifiers.command && !i.modifiers.alt && i.key_pressed(egui::Key::C),
                i.key_pressed(egui::Key::Slash) && !i.modifiers.command,
                i.key_pressed(egui::Key::Escape),
                i.key_pressed(egui::Key::Enter),
            )
        });
        // The list's own keys must not fire while a menu, dialog or the palette
        // is up: those handle their own keys, and C would otherwise open a
        // second dialog on top of the one already open.
        if std::env::var("HOOPOE_TRACE").is_ok() {
            eprintln!("[keys] cmd_k={} wants_kb={}", cmd_k, ctx.wants_keyboard_input());
        }
        let typing = ctx.wants_keyboard_input()
            || self.menu.is_some()
            || self.create.is_some()
            || self.make.is_some()
            || self.renaming.is_some()
            || self.due_picker.is_some()
            || self.confirm_delete.is_some();
        if cmd_k {
            self.palette = Some(String::new());
            self.palette_focus = true;
            self.palette_opened_frame = self.frame;
        }
        if esc {
            if self.palette.is_some() {
                self.palette = None;
            } else if self.create.is_some() {
                self.create = None;
            } else if self.menu.is_some() {
                self.menu = None;
            } else if self.selected.is_some() {
                self.selected = None;
            }
        }
        if c_key && !typing && self.create.is_none() && self.palette.is_none() {
            self.open_new_issue();
        }
        if slash && !typing {
            self.search_focus = true;
        }
        // Arrow keys walk the visible list, the way a list of issues is read.
        if !typing && self.palette.is_none() && self.create.is_none() {
            let (down, up) = ctx.input(|i| {
                (
                    i.key_pressed(egui::Key::ArrowDown) || i.key_pressed(egui::Key::J),
                    i.key_pressed(egui::Key::ArrowUp) || i.key_pressed(egui::Key::K),
                )
            });
            if down {
                self.step_selection(1);
            } else if up {
                self.step_selection(-1);
            }
        }
        if enter && !typing && self.selected.is_none() {
            if let Some(first) = self.visible().first() {
                self.selected = Some(first.number);
            }
        }
    }

    fn screenshot_step(&mut self, ctx: &egui::Context) {
        let Some(path) = self.shot.path.clone() else { return };
        if self.shot.written {
            return;
        }
        self.shot.frames += 1;
        ctx.request_repaint();

        let image = ctx.input(|i| {
            i.events.iter().find_map(|e| match e {
                egui::Event::Screenshot { image, .. } => Some(image.clone()),
                _ => None,
            })
        });

        if let Some(img) = image {
            let size = img.size;
            let mut rgba = Vec::with_capacity(size[0] * size[1] * 4);
            for px in img.pixels.iter() {
                rgba.extend_from_slice(&[px.r(), px.g(), px.b(), px.a()]);
            }
            if rgba.iter().any(|b| *b != 0) {
                let _ = png::write_rgba(&path, size[0] as u32, size[1] as u32, &rgba);
                self.shot.written = true;
                ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                return;
            }
        }

        if self.shot.frames >= 110 && !self.shot.requested {
            self.shot.requested = true;
            ctx.send_viewport_cmd(egui::ViewportCommand::Screenshot(egui::UserData::default()));
        }
        if self.shot.frames > 400 {
            self.shot.written = true;
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
        }
    }
}

// ---------------- helper widgets ----------------

/// How a row was clicked: plainly, or with a modifier that extends the set.
#[derive(Clone, Copy)]
struct RowHit {
    number: u32,
    shift: bool,
    toggle: bool,
}

/// Fixed column geometry for the issue list, measured from the row's inner left.
struct Columns {
    pri_cx: f32,
    key_x: f32,
    title_x: f32,
    title_w: f32,
    labels_x: f32,
    labels_w: f32,
    status_cx: f32,
    due_x: f32,
    due_w: f32,
    avatar_cx: f32,
}

impl Columns {
    /// Builds the column geometry from the right edge inwards, dropping the
    /// optional columns when the list gets too narrow to hold them.
    fn for_width(w: f32) -> Self {
        let title_x = 82.0;
        // Laid out from the right edge: [status] [due] [avatar].
        let avatar_cx = (w - 14.0).max(30.0);
        let due_need = 78.0;
        let due_fits = avatar_cx - 16.0 - due_need >= title_x + 200.0;
        let (due_x, due_w) = if due_fits {
            (avatar_cx - 16.0 - due_need, due_need)
        } else {
            (avatar_cx, 0.0)
        };
        let status_cx = if due_fits {
            due_x - 34.0
        } else {
            avatar_cx - 26.0
        };
        let labels_target = (w * 0.22).clamp(96.0, 230.0);
        let labels_right = status_cx - 26.0;
        let labels_fit = labels_right - labels_target >= title_x + 140.0;
        let (labels_x, labels_w) = if labels_fit {
            (labels_right - labels_target, labels_target)
        } else {
            (labels_right, 0.0)
        };
        let title_w = (labels_x - 14.0 - title_x).max(60.0);

        Self {
            pri_cx: 8.0,
            key_x: 20.0,
            title_x,
            title_w,
            labels_x,
            labels_w,
            status_cx,
            due_x,
            due_w,
            avatar_cx,
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum IconKind {
    Plus,
    List,
    User,
    Inbox,
    Search,
    Filter,
    View,
    Calendar,
    Estimate,
    Project(Color32),
    Dot(Color32),
    /// A cycle: a ring of segments, dimmed once the cycle is closed.
    Cycle(bool),
}

fn draw_icon(ui: &mut Ui, kind: IconKind) {
    let (rect, _) = ui.allocate_exact_size(vec2(16.0, 16.0), Sense::hover());
    let p = ui.painter();
    let c = rect.center();
    let col = Color32::from_rgb(138, 140, 146);
    let s = Stroke::new(1.25_f32, col);
    match kind {
        IconKind::Plus => {
            p.line_segment([pos2(c.x - 4.5, c.y), pos2(c.x + 4.5, c.y)], s);
            p.line_segment([pos2(c.x, c.y - 4.5), pos2(c.x, c.y + 4.5)], s);
        }
        IconKind::List => {
            for i in 0..3 {
                let y = c.y - 4.0 + i as f32 * 4.0;
                p.line_segment([pos2(c.x - 5.0, y), pos2(c.x + 5.0, y)], s);
            }
        }
        IconKind::User => {
            p.circle_stroke(pos2(c.x, c.y - 2.5), 3.0, s);
            let mut prev = pos2(c.x - 5.5, c.y + 5.0);
            for i in 1..=12 {
                let a = std::f32::consts::PI * (i as f32 / 12.0);
                let pt = pos2(c.x - 5.5 * a.cos(), c.y + 5.0 - 2.6 * a.sin());
                p.line_segment([prev, pt], s);
                prev = pt;
            }
        }
        IconKind::Inbox => {
            let r = Rect::from_center_size(c, vec2(12.0, 9.0));
            p.rect_stroke(r, CornerRadius::same(2), s, egui::StrokeKind::Inside);
            p.line_segment(
                [pos2(r.min.x, c.y + 1.0), pos2(r.max.x, c.y + 1.0)],
                s,
            );
        }
        IconKind::Search => {
            p.circle_stroke(pos2(c.x - 1.5, c.y - 1.5), 4.0, s);
            p.line_segment([pos2(c.x + 1.8, c.y + 1.8), pos2(c.x + 5.0, c.y + 5.0)], s);
        }
        IconKind::Filter => {
            for i in 0..3 {
                let y = c.y - 4.0 + i as f32 * 4.0;
                let w = 5.5 - i as f32 * 1.6;
                p.line_segment([pos2(c.x - w, y), pos2(c.x + w, y)], s);
            }
        }
        IconKind::View => {
            p.rect_stroke(
                Rect::from_center_size(c, vec2(11.0, 10.0)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Inside,
            );
            p.line_segment([pos2(c.x, c.y - 5.0), pos2(c.x, c.y + 5.0)], s);
        }
        IconKind::Calendar => {
            let r = Rect::from_center_size(c, vec2(11.0, 10.0));
            p.rect_stroke(r, CornerRadius::same(2), s, egui::StrokeKind::Inside);
            p.line_segment([pos2(r.min.x, r.min.y + 3.0), pos2(r.max.x, r.min.y + 3.0)], s);
        }
        IconKind::Estimate => {
            p.rect_stroke(
                Rect::from_center_size(c, vec2(11.0, 10.0)),
                CornerRadius::same(2),
                s,
                egui::StrokeKind::Inside,
            );
            p.line_segment([pos2(c.x - 3.0, c.y), pos2(c.x + 3.0, c.y)], s);
        }
        IconKind::Project(color) => {
            p.rect_filled(
                Rect::from_center_size(c, vec2(9.0, 9.0)),
                CornerRadius::same(2),
                color,
            );
        }
        IconKind::Dot(color) => {
            p.circle_filled(c, 4.0, color);
        }
        IconKind::Cycle(closed) => {
            // A ring of six ticks, the way a time box is drawn: open arcs while
            // the cycle runs, a plain ring once it is closed.
            let col = if closed {
                Color32::from_rgb(96, 100, 108)
            } else {
                Color32::from_rgb(124, 107, 245)
            };
            let st = Stroke::new(1.4_f32, col);
            let r = 5.0;
            for i in 0..6 {
                let a0 = i as f32 * std::f32::consts::TAU / 6.0 + 0.10;
                let a1 = a0 + std::f32::consts::TAU / 6.0 - 0.20;
                let p0 = pos2(c.x + r * a0.cos(), c.y + r * a0.sin());
                let p1 = pos2(c.x + r * a1.cos(), c.y + r * a1.sin());
                p.line_segment([p0, p1], st);
            }
        }
    }
}

/// A compact bordered dropdown used inside the create dialog.
fn combo_chip<R>(
    ui: &mut Ui,
    id: &str,
    selected: String,
    width: f32,
    body: impl FnOnce(&mut Ui) -> R,
) {
    egui::ComboBox::from_id_salt(id)
        .selected_text(RichText::new(selected).size(12.5).color(TEXT))
        .width(width)
        .show_ui(ui, body);
}

fn menu_item_sel(
    ui: &mut Ui,
    text: &str,
    swatch: Option<Color32>,
    selected: bool,
    icon: Option<IconKind>,
) -> egui::Response {
    let h = 27.0;
    let (rect, resp) = ui.allocate_exact_size(vec2(ui.available_width(), h), Sense::click());
    ui.data_mut(|d| {
        d.get_temp_mut_or_default::<Vec<(String, Rect)>>(Id::new("menu_rects"))
            .push((text.to_string(), rect));
    });
    if selected {
        // The keyboard cursor needs to be findable at a glance: a lifted fill
        // plus a left accent bar, not just a faint tint.
        ui.painter()
            .rect_filled(rect, CornerRadius::same(5), Color32::from_rgb(40, 40, 52));
        ui.painter().rect_filled(
            Rect::from_min_size(rect.min + vec2(1.0, 5.0), vec2(2.0, h - 10.0)),
            CornerRadius::same(1),
            ACCENT,
        );
    } else if resp.hovered() {
        ui.painter()
            .rect_filled(rect, CornerRadius::same(5), Color32::from_rgb(26, 26, 31));
    }
    let mut x = rect.min.x + 8.0;
    if let Some(c) = swatch {
        ui.painter()
            .circle_filled(pos2(x + 4.0, rect.center().y), 4.0, c);
        x += 14.0;
    }
    if icon.is_some() {
        let mut iui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(Rect::from_center_size(
                    pos2(x + 8.0, rect.center().y),
                    vec2(14.0, 14.0),
                ))
                .layout(Layout::left_to_right(Align::Center)),
        );
        draw_icon(&mut iui, icon.unwrap());
        x += 20.0;
    }
    let g = icons::fit_text(
        ui.painter(),
        text,
        FontId::proportional(12.5),
        TEXT,
        rect.max.x - x - 10.0,
    );
    ui.painter()
        .galley(pos2(x, rect.center().y - g.size().y / 2.0), g, TEXT);
    resp
}

fn hint_key(ui: &mut Ui, label: &str) {
    let g = ui
        .painter()
        .layout_no_wrap(label.to_owned(), FontId::proportional(10.0), TEXT_DIM);
    let pad = vec2(4.0, 1.0);
    let (rect, _) = ui.allocate_exact_size(g.size() + pad * 2.0, Sense::hover());
    ui.painter()
        .rect_filled(rect, CornerRadius::same(3), Color32::from_rgb(30, 30, 35));
    ui.painter().galley(rect.min + pad, g, TEXT_DIM);
}

fn menu_header(ui: &mut Ui, text: &str) {
    ui.add_space(2.0);
    ui.horizontal(|ui| {
        ui.add_space(6.0);
        ui.add(
            egui::Label::new(RichText::new(text).size(10.5).color(TEXT_FAINT)).selectable(false),
        );
    });
    ui.add_space(2.0);
}

fn menu_item(ui: &mut Ui, text: &str, checked: bool, swatch: Option<Color32>) -> egui::Response {
    let h = 26.0;
    let (rect, resp) = ui.allocate_exact_size(vec2(ui.available_width(), h), Sense::click());
    // Remembered by the words shown, so a test can click the entry a person
    // would pick rather than a hard-coded position.
    ui.data_mut(|d| {
        d.get_temp_mut_or_default::<Vec<(String, Rect)>>(Id::new("menu_rects"))
            .push((text.to_string(), rect));
    });
    let p = ui.painter();
    if resp.hovered() {
        p.rect_filled(rect, CornerRadius::same(5), Color32::from_rgb(31, 31, 37));
    }
    let mut x = rect.min.x + 8.0;
    if let Some(c) = swatch {
        p.circle_filled(pos2(x + 4.0, rect.center().y), 4.0, c);
        x += 14.0;
    }
    p.text(
        pos2(x, rect.center().y),
        Align2::LEFT_CENTER,
        text,
        FontId::proportional(12.5),
        TEXT,
    );
    if checked {
        let cx = rect.max.x - 12.0;
        let cy = rect.center().y;
        p.line_segment(
            [pos2(cx - 4.0, cy), pos2(cx - 1.0, cy + 3.5)],
            Stroke::new(1.5_f32, Color32::from_rgb(150, 140, 250)),
        );
        p.line_segment(
            [pos2(cx - 1.0, cy + 3.5), pos2(cx + 5.0, cy - 3.5)],
            Stroke::new(1.5_f32, Color32::from_rgb(150, 140, 250)),
        );
    }
    resp
}

/// A property value button: optional colour dot, text, optional trailing icon.
fn ui_row_button(
    ui: &mut Ui,
    swatch: Option<Color32>,
    text: &str,
    trailing: Option<IconKind>,
) -> (Rect, egui::Response) {
    let font = FontId::proportional(12.5);
    let galley = ui.painter().layout_no_wrap(text.to_owned(), font, TEXT);
    // The leading slot is always reserved, whether or not a swatch fills it, so
    // every value in the panel starts on the same vertical line.
    let mut w = galley.size().x + 32.0;
    if trailing.is_some() {
        w += 20.0;
    }
    let (rect, resp) = ui.allocate_exact_size(vec2(w.min(ui.available_width()), 22.0), Sense::click());
    if resp.hovered() {
        ui.painter().rect_filled(rect, CornerRadius::same(5), BG_HOVER);
    }
    let mut x = rect.min.x + 6.0;
    if let Some(c) = swatch {
        ui.painter()
            .circle_filled(pos2(x + 4.0, rect.center().y), 4.0, c);
    }
    x += 14.0;
    ui.painter()
        .galley(pos2(x, rect.center().y - galley.size().y / 2.0), galley, TEXT);
    if let Some(kind) = trailing {
        let mut iui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(Rect::from_center_size(
                    pos2(rect.max.x - 12.0, rect.center().y),
                    vec2(14.0, 14.0),
                ))
                .layout(Layout::left_to_right(Align::Center)),
        );
        draw_icon(&mut iui, kind);
    }
    (rect, resp)
}

fn priority_button(ui: &mut Ui, priority: Priority) -> (Rect, egui::Response) {
    let text = priority.label();
    let font = FontId::proportional(12.5);
    let galley = ui.painter().layout_no_wrap(text.to_owned(), font, TEXT);
    let w = galley.size().x + 36.0;
    let (rect, resp) = ui.allocate_exact_size(vec2(w.min(ui.available_width()), 22.0), Sense::click());
    if resp.hovered() {
        ui.painter().rect_filled(rect, CornerRadius::same(5), BG_HOVER);
    }
    let mut iui = ui.new_child(
        egui::UiBuilder::new()
            .max_rect(Rect::from_min_size(
                pos2(rect.min.x + 4.0, rect.center().y - 8.0),
                vec2(16.0, 16.0),
            ))
            .layout(Layout::left_to_right(Align::Center)),
    );
    icons::priority_icon(&mut iui, priority, 16.0);
    ui.painter().galley(
        pos2(rect.min.x + 26.0, rect.center().y - galley.size().y / 2.0),
        galley,
        TEXT,
    );
    (rect, resp)
}

fn assignee_button(
    ui: &mut Ui,
    name: Option<&str>,
    initials: &str,
    color: Color32,
) -> (Rect, egui::Response) {
    let label = name.unwrap_or("Unassigned");
    let font = FontId::proportional(12.5);
    let galley = ui.painter().layout_no_wrap(label.to_owned(), font, TEXT);
    let w = galley.size().x + 36.0;
    let (rect, resp) = ui.allocate_exact_size(vec2(w.min(ui.available_width()), 22.0), Sense::click());
    if resp.hovered() {
        ui.painter().rect_filled(rect, CornerRadius::same(5), BG_HOVER);
    }
    if name.is_some() {
        let mut iui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(Rect::from_min_size(
                    pos2(rect.min.x + 4.0, rect.center().y - 8.0),
                    vec2(16.0, 16.0),
                ))
                .layout(Layout::left_to_right(Align::Center)),
        );
        icons::avatar(&mut iui, label, initials, color, 16.0);
    } else {
        let c = pos2(rect.min.x + 12.0, rect.center().y);
        ui.painter()
            .circle_stroke(c, 7.0, Stroke::new(1.0_f32, Color32::from_rgb(56, 58, 64)));
    }
    ui.painter().galley(
        pos2(rect.min.x + 26.0, rect.center().y - galley.size().y / 2.0),
        galley,
        TEXT,
    );
    (rect, resp)
}

fn prop_target(field: PropField, number: u32) -> Target {
    match field {
        PropField::Status => Target::Status(number),
        PropField::Priority => Target::Priority(number),
        PropField::Assignee => Target::Assignee(number),
        PropField::Labels => Target::Labels(number),
        PropField::Project => Target::Project(number),
        PropField::Cycle => Target::Cycle(number),
        PropField::Due => Target::Due(number),
        PropField::Estimate => Target::Estimate(number),
    }
}

#[derive(Clone, Copy, PartialEq)]
enum PropField {
    Status,
    Priority,
    Assignee,
    Labels,
    Project,
    Cycle,
    Due,
    Estimate,
}

#[derive(Clone)]
enum Choice {
    Group(GroupBy),
    ToggleCompleted,
    CollapseAll,
    ExpandAll,
    FilterLabel(String),
    FilterStatus(Status),
    ClearStatuses,
    FilterAssignee(Option<String>),
    OpenStatusMenu,
    OpenWhoMenu,
    OpenCycleMenu,
    ClearFilters,
    SaveView,
    OpenCalendar(u32),
    ShowAll,
    ShowMine,
    ShowInbox,
    AskReset,
    Status(u32, Status),
    Priority(u32, Priority),
    Assignee(u32, Option<String>),
    Project(u32, String),
    ToggleLabel(u32, String),
    Due(u32, Option<i64>),
    Estimate(u32, Option<u8>),
    Cycle(u32, Option<String>),
    FilterCycle(String),
    /// Bulk edits apply one value to every picked issue.
    BulkStatus(Vec<u32>, Status),
    BulkPriority(Vec<u32>, Priority),
    BulkAssignee(Vec<u32>, Option<String>),
    BulkCycle(Vec<u32>, Option<String>),
}

impl eframe::App for Hoopoe {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let dt = ctx.input(|i| i.stable_dt).min(0.1);
        self.frame = self.frame.wrapping_add(1);
        // The map of painted controls describes one frame only, so a control
        // that is gone this frame cannot be clicked by a test.
        self.hits.clear();
        self.menu_rects.clear();
        ctx.data_mut(|d| d.insert_temp(Id::new("menu_rects"), Vec::<(String, Rect)>::new()));

        // window background
        let screen = ctx.screen_rect();
        ctx.layer_painter(egui::LayerId::background()).rect_filled(
            screen,
            CornerRadius::ZERO,
            BG,
        );

        egui::TopBottomPanel::top("topbar")
            .exact_height(44.0)
            .frame(egui::Frame::new().fill(Color32::from_rgb(13, 13, 15)))
            .show(ctx, |ui| self.top_bar(ui));

        // Panels shrink a little on a narrow window so the list keeps room.
        let win_w = ctx.screen_rect().width();
        let sidebar_w = if win_w < 1280.0 { 210.0 } else { 232.0 };
        let detail_w = (win_w * 0.36).clamp(360.0, 520.0);

        if self.sidebar_open {
            egui::SidePanel::left("sidebar")
                .exact_width(sidebar_w)
                .resizable(false)
                .frame(
                    egui::Frame::new()
                        .fill(BG_SIDEBAR)
                        .inner_margin(egui::Margin::ZERO),
                )
                .show(ctx, |ui| {
                    self.sidebar(ui);
                    let r = ui.max_rect();
                    ui.painter().line_segment(
                        [pos2(r.max.x - 0.5, r.min.y), pos2(r.max.x - 0.5, r.max.y)],
                        Stroke::new(1.0_f32, BORDER_SOFT),
                    );
                });
        }

        if self.selected.is_some() {
            egui::SidePanel::right("detail")
                .exact_width(detail_w)
                .resizable(false)
                .frame(
                    egui::Frame::new()
                        .fill(BG_PANEL)
                        .inner_margin(egui::Margin::ZERO),
                )
                .show(ctx, |ui| {
                    let r = ui.max_rect();
                    ui.painter().line_segment(
                        [pos2(r.min.x + 0.5, r.min.y), pos2(r.min.x + 0.5, r.max.y)],
                        Stroke::new(1.0_f32, BORDER_SOFT),
                    );
                    self.detail(ui);
                });
        }

        egui::CentralPanel::default()
            .frame(
                egui::Frame::new()
                    .fill(BG)
                    .inner_margin(egui::Margin::ZERO),
            )
            .show(ctx, |ui| {
                self.issues_view(ui);
            });

        self.menus(ctx);
        self.create_dialog(ctx);
        self.make_dialog(ctx);
        self.rename_dialog(ctx);
        self.due_picker_ui(ctx);
        self.delete_dialog(ctx);
        self.reset_dialog(ctx);
        self.palette_ui(ctx);
        self.toast_ui(ctx, dt);
        self.shortcuts(ctx);

        if self.dirty {
            // Screenshot runs stay pure: they never write the workspace.
            if self.shot.path.is_none() && !self.offline {
                model::save(&self.store);
            }
            self.dirty = false;
        }

        // Every menu entry painted this frame, by its words: the pop-up menus,
        // the right-click menus and the search palette all land here.
        self.menu_rects = ctx
            .data(|d| d.get_temp::<Vec<(String, Rect)>>(Id::new("menu_rects")))
            .unwrap_or_default();

        self.screenshot_step(ctx);
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    fn app() -> Hoopoe {
        Hoopoe::for_test(Store::seed())
    }

    #[test]
    fn all_scope_shows_every_seeded_issue() {
        let a = app();
        assert_eq!(a.visible().len(), a.store.issues.len());
    }

    #[test]
    fn active_scope_drops_done_and_backlog() {
        let mut a = app();
        a.scope = Scope::Active;
        let list = a.visible();
        assert!(!list.is_empty());
        assert!(list.iter().all(|i| !matches!(
            i.status,
            Status::Done | Status::Canceled | Status::Backlog
        )));
    }

    #[test]
    fn backlog_scope_keeps_only_backlog() {
        let mut a = app();
        a.scope = Scope::Backlog;
        let list = a.visible();
        assert!(!list.is_empty());
        assert!(list.iter().all(|i| i.status == Status::Backlog));
    }

    #[test]
    fn project_filter_narrows_to_one_project() {
        let mut a = app();
        let name = a.store.projects[2].name.clone();
        a.filter = Filter {
            title: name.clone(),
            project: Some(name.clone()),
            ..Default::default()
        };
        let list = a.visible();
        assert!(!list.is_empty());
        assert!(list.iter().all(|i| i.project == name));
    }

    #[test]
    fn label_filter_keeps_only_labelled_issues() {
        let mut a = app();
        a.filter = Filter {
            title: "Bug".into(),
            label: Some("Bug".into()),
            ..Default::default()
        };
        let list = a.visible();
        assert!(!list.is_empty());
        assert!(list.iter().all(|i| i.labels.iter().any(|l| l == "Bug")));
    }

    #[test]
    fn assignee_filter_finds_my_issues() {
        let mut a = app();
        let me = a.store.me.clone();
        a.filter = Filter {
            title: "My issues".into(),
            assignee: Some(me.clone()),
            ..Default::default()
        };
        let list = a.visible();
        assert!(!list.is_empty());
        assert!(list.iter().all(|i| i.assignee.as_deref() == Some(me.as_str())));
    }

    #[test]
    fn text_search_is_case_insensitive_and_matches_keys() {
        let mut a = app();
        a.search = "GLYPH".into();
        let list = a.visible();
        assert!(list.len() >= 3);
        a.search = "gly-101".into();
        let list = a.visible();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].number, 101);
    }

    #[test]
    fn hiding_completed_removes_done_and_canceled() {
        let mut a = app();
        a.show_completed = false;
        let list = a.visible();
        assert!(list.iter().all(|i| !matches!(i.status, Status::Done | Status::Canceled)));
        assert!(list.len() < a.store.issues.len());
    }

    #[test]
    fn grouping_by_status_orders_in_progress_first() {
        let a = app();
        let groups = a.groups(&a.visible());
        assert_eq!(groups[0].0, "In Progress");
        assert_eq!(groups[1].0, "In Review");
        assert_eq!(groups[2].0, "Todo");
        // group sizes add up to the filtered list
        let total: usize = groups.iter().map(|g| g.2.len()).sum();
        assert_eq!(total, a.visible().len());
    }

    #[test]
    fn grouping_by_priority_starts_with_urgent() {
        let mut a = app();
        a.group = GroupBy::Priority;
        // groups() keeps empty columns for the board; the list drops them.
        let groups: Vec<_> = a
            .groups(&a.visible())
            .into_iter()
            .filter(|g| !g.2.is_empty())
            .collect();
        assert_eq!(groups[0].0, "Urgent");
        assert!(groups.last().unwrap().0 == "No priority" || groups.last().unwrap().0 == "Low");
    }

    #[test]
    fn grouping_by_project_uses_project_names() {
        let mut a = app();
        a.group = GroupBy::Project;
        let groups = a.groups(&a.visible());
        let names: Vec<String> = groups.iter().map(|g| g.0.clone()).collect();
        assert!(names.iter().any(|n| n == "Glyphs Handbook parity"));
        assert!(names.iter().all(|n| a.store.project(n).is_some()));
    }

    #[test]
    fn changing_status_through_the_menu_updates_the_issue() {
        let mut a = app();
        a.apply(Choice::Status(101, Status::Done));
        let idx = a.store.issue_index(101).unwrap();
        assert_eq!(a.store.issues[idx].status, Status::Done);
        assert!(a.dirty);
    }

    #[test]
    fn toggling_a_label_adds_then_removes_it() {
        let mut a = app();
        let before = a.store.issues[a.store.issue_index(101).unwrap()].labels.clone();
        a.apply(Choice::ToggleLabel(101, "Docs".into()));
        let idx = a.store.issue_index(101).unwrap();
        assert!(a.store.issues[idx].labels.contains(&"Docs".to_string()));
        a.apply(Choice::ToggleLabel(101, "Docs".into()));
        let idx = a.store.issue_index(101).unwrap();
        assert_eq!(a.store.issues[idx].labels, before);
    }

    #[test]
    fn due_date_menu_sets_and_clears() {
        let mut a = app();
        a.apply(Choice::Due(101, Some(model::today_days())));
        let idx = a.store.issue_index(101).unwrap();
        assert_eq!(a.store.issues[idx].due, Some(model::today_days()));
        a.apply(Choice::Due(101, None));
        let idx = a.store.issue_index(101).unwrap();
        assert_eq!(a.store.issues[idx].due, None);
    }

    #[test]
    fn assignee_menu_can_unassign() {
        let mut a = app();
        a.apply(Choice::Assignee(101, None));
        let idx = a.store.issue_index(101).unwrap();
        assert!(a.store.issues[idx].assignee.is_none());
    }

    #[test]
    fn creating_an_issue_puts_it_on_top_and_selects_it() {
        let mut a = app();
        let before = a.store.issues.len();
        a.create = Some(NewIssue {
            title: "  A fresh issue  ".into(),
            description: "with a description".into(),
            project: 0,
                parent: None,
            status: Status::Todo,
            priority: Priority::High,
            assignee: Some(a.store.me.clone()),
            labels: vec!["Design".into()],
            focus: false,
        });
        a.create_issue();
        assert_eq!(a.store.issues.len(), before + 1);
        assert_eq!(a.store.issues[0].title, "A fresh issue");
        assert_eq!(a.selected, Some(a.store.issues[0].number));
        assert_eq!(a.store.issues[0].priority, Priority::High);
        assert!(a.create.is_none());
    }

    #[test]
    fn creating_with_an_empty_title_keeps_the_dialog_open() {
        let mut a = app();
        let before = a.store.issues.len();
        a.create = Some(NewIssue {
            title: "   ".into(),
            description: String::new(),
            project: 0,
                parent: None,
            status: Status::Todo,
            priority: Priority::None,
            assignee: None,
            labels: Vec::new(),
            focus: false,
        });
        a.create_issue();
        assert_eq!(a.store.issues.len(), before);
        assert!(a.create.is_some());
    }

    #[test]
    fn new_numbers_keep_increasing() {
        let mut a = app();
        let n1 = a.store.next_number;
        for i in 0..3 {
            a.create = Some(NewIssue {
                title: format!("Issue {}", i),
                description: String::new(),
                project: 1,
                parent: None,
                status: Status::Todo,
                priority: Priority::Low,
                assignee: None,
                labels: Vec::new(),
                focus: false,
            });
            a.create_issue();
        }
        assert_eq!(a.store.next_number, n1 + 3);
        let mut numbers: Vec<u32> = a.store.issues.iter().map(|i| i.number).collect();
        let n = numbers.len();
        numbers.sort();
        numbers.dedup();
        assert_eq!(numbers.len(), n, "numbers must stay unique");
    }

    #[test]
    fn collapse_all_leaves_every_group_closed() {
        let mut a = app();
        a.apply(Choice::CollapseAll);
        let groups = a.groups(&a.visible());
        assert!(!groups.is_empty());
        for (name, status, _) in groups {
            let key = format!("{}-{}", name, status.map(|s| s.label()).unwrap_or(""));
            assert!(a.collapsed.contains(&key));
        }
        a.apply(Choice::ExpandAll);
        assert!(a.collapsed.is_empty());
    }

    #[test]
    fn column_geometry_never_overlaps() {
        for w in [320.0f32, 420.0, 640.0, 900.0, 1200.0, 1600.0, 1920.0] {
            let c = Columns::for_width(w);
            assert!(c.title_x + c.title_w <= c.labels_x + 1.0, "title spills at {}", w);
            if c.labels_w > 0.0 {
                assert!(c.labels_x + c.labels_w <= c.status_cx, "labels spill at {}", w);
            }
            assert!(c.status_cx < c.avatar_cx, "status spills at {}", w);
            if c.due_w > 0.0 {
                assert!(c.due_x > c.status_cx, "due overlaps status at {}", w);
                assert!(c.due_x + c.due_w <= c.avatar_cx, "due spills at {}", w);
            } else {
                assert_eq!(c.due_w, 0.0);
            }
            assert!(c.title_w >= 60.0, "title too thin at {}", w);
        }
        // the wide case keeps every column
        let wide = Columns::for_width(1400.0);
        assert!(wide.labels_w > 0.0 && wide.due_w > 0.0);
    }
    #[test]
    fn arrow_keys_walk_the_list_and_stop_at_the_ends() {
        let mut a = app();
        let list = a.visible();
        a.selected = Some(list[0].number);
        a.step_selection(1);
        assert_eq!(a.selected, Some(list[1].number));
        a.step_selection(-1);
        assert_eq!(a.selected, Some(list[0].number));
        // stops at the top
        a.step_selection(-1);
        assert_eq!(a.selected, Some(list[0].number));
        // and at the bottom
        for _ in 0..list.len() + 5 {
            a.step_selection(1);
        }
        assert_eq!(a.selected, Some(list[list.len() - 1].number));
    }

    #[test]
    fn arrows_start_from_the_top_when_nothing_is_selected() {
        let mut a = app();
        let list = a.visible();
        a.selected = None;
        a.step_selection(1);
        assert_eq!(a.selected, Some(list[0].number));
    }

    #[test]
    fn arrows_only_move_through_the_filtered_list() {
        let mut a = app();
        a.filter = Filter {
            title: "Bug".into(),
            label: Some("Bug".into()),
            ..Default::default()
        };
        let list = a.visible();
        a.selected = Some(list[0].number);
        a.step_selection(1);
        assert_eq!(a.selected, Some(list[1].number));
        // every issue stepped to carries the filter's label
        let idx = a.store.issue_index(a.selected.unwrap()).unwrap();
        assert!(a.store.issues[idx].labels.iter().any(|l| l == "Bug"));
    }

    #[test]
    fn a_comment_is_added_to_the_issue_and_clears_the_box() {
        let mut a = app();
        let mut issue = a.store.issues[a.store.issue_index(101).unwrap()].clone();
        let before = issue.comments.len();
        a.comment = "  Checking the line height now  ".into();
        assert!(a.submit_comment(&mut issue));
        assert_eq!(issue.comments.len(), before + 1);
        assert_eq!(issue.comments.last().unwrap().body, "Checking the line height now");
        assert!(a.comment.is_empty());
    }

    #[test]
    fn an_empty_comment_is_not_added() {
        let mut a = app();
        let mut issue = a.store.issues[a.store.issue_index(101).unwrap()].clone();
        let before = issue.comments.len();
        a.comment = "   ".into();
        assert!(!a.submit_comment(&mut issue));
        assert_eq!(issue.comments.len(), before);
    }

    #[test]
    fn typing_a_comment_never_filters_the_list() {
        let mut a = app();
        let total = a.visible().len();
        // A comment draft that matches no issue title must leave the list alone:
        // the two boxes keep separate text.
        a.comment = "zzzz not an issue title".into();
        assert_eq!(a.visible().len(), total);
        // and the list filter still works off its own box
        a.search = "glyph".into();
        assert!(a.visible().len() < total);
    }
}
