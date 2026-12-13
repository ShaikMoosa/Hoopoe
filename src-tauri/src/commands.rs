//! The window's commands: every change the UI asks for goes through here, and
//! each one answers with the workspace as it now stands.

use hoopoe_core::model::{self, Issue, Priority, Project, Status, Store};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;

/// What the UI keeps about itself: open tabs, and the display options of each
/// view. It is saved beside the workspace so the app opens where it left off.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UiState {
    pub tabs: Vec<Tab>,
    pub active: usize,
    #[serde(default = "yes", rename = "sidebarOpen")]
    pub sidebar_open: bool,
    #[serde(default = "yes", rename = "railOpen")]
    pub rail_open: bool,
    #[serde(default = "views_tab", rename = "viewsTab")]
    pub views_tab: String,
    /// Issues whose sub-issues block is folded away.
    #[serde(default, rename = "foldedSubIssues")]
    pub folded_sub_issues: Vec<u32>,
    #[serde(default)]
    pub display: std::collections::BTreeMap<String, DisplayOptions>,
}

fn views_tab() -> String {
    "issues".into()
}

fn yes() -> bool {
    true
}

impl Default for UiState {
    fn default() -> Self {
        UiState {
            tabs: vec![Tab {
                id: "issues:S.moosa:all".into(),
                kind: "issues".into(),
                team: Some("S.moosa".into()),
                target: None,
                view: Some("all".into()),
                title: "All issues".into(),
            }],
            active: 0,
            sidebar_open: true,
            rail_open: true,
            views_tab: "issues".into(),
            folded_sub_issues: Vec::new(),
            display: Default::default(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Tab {
    pub id: String,
    pub kind: String,
    #[serde(default)]
    pub team: Option<String>,
    #[serde(default)]
    pub target: Option<String>,
    #[serde(default)]
    pub view: Option<String>,
    pub title: String,
}

/// Only what was set is stored, so the window keeps its own defaults for the
/// rest and a view can carry just the one thing that differs.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct DisplayOptions {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layout: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    #[serde(rename = "subGroup", skip_serializing_if = "Option::is_none")]
    pub sub_group: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order: Option<String>,
    #[serde(rename = "orderCompletedByRecency", skip_serializing_if = "Option::is_none")]
    pub order_completed_by_recency: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed: Option<String>,
    #[serde(rename = "showSubIssues", skip_serializing_if = "Option::is_none")]
    pub show_sub_issues: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nested: Option<String>,
    #[serde(rename = "showEmptyGroups", skip_serializing_if = "Option::is_none")]
    pub show_empty_groups: Option<bool>,
    #[serde(rename = "showEmptyColumns", skip_serializing_if = "Option::is_none")]
    pub show_empty_columns: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub properties: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub collapsed: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hidden: Option<Vec<String>>,
}

/// What the window draws: the workspace and the state of the window itself.
#[derive(Serialize, Clone)]
pub struct Snapshot {
    pub store: Store,
    pub ui: UiState,
}

pub struct AppState {
    pub store: Mutex<Store>,
    pub ui: Mutex<UiState>,
}

impl AppState {
    pub fn open() -> Self {
        let mut store = match model::load() {
            // An earlier version wrote no teams, and the window cannot open a
            // workspace without them.
            Some(legacy) if legacy.teams.is_empty() => {
                model::archive_legacy(&legacy);
                Store::seed()
            }
            Some(store) => store,
            None => Store::seed(),
        };
        // A workspace written before status_since existed has zeros; fall
        // back to the last change so "time in status" measures something real.
        for issue in store.issues.iter_mut() {
            if issue.status_since == 0 {
                issue.status_since = issue.updated;
            }
        }
        let ui = load_ui()
            .or_else(|| model::seed_ui().and_then(|v| serde_json::from_value(v).ok()))
            .unwrap_or_default();
        AppState {
            store: Mutex::new(store),
            ui: Mutex::new(ui),
        }
    }

    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            store: self.store.lock().unwrap_or_else(|e| e.into_inner()).clone(),
            ui: self.ui.lock().unwrap_or_else(|e| e.into_inner()).clone(),
        }
    }

    pub fn save(&self) {
        let store = self.store.lock().unwrap_or_else(|e| e.into_inner());
        model::save(&store);
        let ui = self.ui.lock().unwrap_or_else(|e| e.into_inner());
        save_ui(&ui);
    }
}

fn ui_path() -> Option<std::path::PathBuf> {
    Some(model::workspace_dir()?.join("ui.json"))
}

fn load_ui() -> Option<UiState> {
    let text = std::fs::read_to_string(ui_path()?).ok()?;
    serde_json::from_str(&text).ok()
}

fn save_ui(ui: &UiState) {
    let Some(path) = ui_path() else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string(ui) {
        let _ = std::fs::write(path, text);
    }
}

/// A field that is absent leaves the value alone, `null` clears it.
fn some_or_null<'de, D, T>(d: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(d).map(Some)
}

#[derive(Deserialize, Default, Debug)]
pub struct IssuePatch {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub status: Option<Status>,
    #[serde(default)]
    pub priority: Option<Priority>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub assignee: Option<Option<String>>,
    #[serde(default)]
    pub labels: Option<Vec<String>>,
    #[serde(default)]
    pub project: Option<String>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub due: Option<Option<i64>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub estimate: Option<Option<u8>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub parent: Option<Option<u32>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub cycle: Option<Option<String>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub milestone: Option<Option<String>>,
    #[serde(default)]
    pub team: Option<String>,
}

impl IssuePatch {
    fn apply(self, issue: &mut Issue) {
        if let Some(v) = self.title {
            issue.title = v;
        }
        if let Some(v) = self.description {
            issue.description = v;
        }
        if let Some(v) = self.status {
            if issue.status != v {
                issue.status = v;
                issue.status_since = model::today_days();
            }
        }
        if let Some(v) = self.priority {
            issue.priority = v;
        }
        if let Some(v) = self.assignee {
            issue.assignee = v;
        }
        if let Some(v) = self.labels {
            issue.labels = v;
        }
        if let Some(v) = self.project {
            issue.project = v;
        }
        if let Some(v) = self.due {
            issue.due = v;
        }
        if let Some(v) = self.estimate {
            issue.estimate = v;
        }
        if let Some(v) = self.parent {
            issue.parent = v;
        }
        if let Some(v) = self.cycle {
            issue.cycle = v;
        }
        if let Some(v) = self.milestone {
            issue.milestone = v;
        }
        if let Some(v) = self.team {
            issue.team = v;
        }
        issue.updated = model::today_days();
    }
}

/// What can change about a label. A rename moves the label on every issue.
#[derive(Deserialize, Default, Debug)]
pub struct LabelPatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub group: Option<Option<String>>,
    #[serde(default)]
    pub rgb: Option<(u8, u8, u8)>,
}

impl LabelPatch {
    fn apply(self, store: &mut Store, name: &str) {
        let Some(index) = store.labels.iter().position(|l| l.name == name) else {
            return;
        };
        if let Some(v) = self.description {
            store.labels[index].description = v;
        }
        if let Some(v) = self.group {
            store.labels[index].group = v;
        }
        if let Some(v) = self.rgb {
            store.labels[index].rgb = v;
        }
        if let Some(new_name) = self.name {
            store.rename_label(name, &new_name);
        }
    }
}

#[derive(Deserialize, Default, Debug)]
pub struct ProjectPatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub lead: Option<Option<String>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub target: Option<Option<i64>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub start: Option<Option<i64>>,
    #[serde(default)]
    pub status: Option<model::ProjectStatus>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub health: Option<Option<model::ProjectHealth>>,
    #[serde(default)]
    pub priority: Option<Priority>,
    #[serde(default)]
    pub members: Option<Vec<String>>,
    #[serde(default)]
    pub archived: Option<bool>,
}

impl ProjectPatch {
    fn apply(self, project: &mut Project) {
        if let Some(v) = self.description {
            project.description = v;
        }
        if let Some(v) = self.lead {
            project.lead = v;
        }
        if let Some(v) = self.target {
            project.target = v;
        }
        if let Some(v) = self.start {
            project.start = v;
        }
        if let Some(v) = self.status {
            project.status = v;
        }
        if let Some(v) = self.health {
            project.health = v;
        }
        if let Some(v) = self.priority {
            project.priority = v;
        }
        if let Some(v) = self.members {
            project.members = v;
        }
        if let Some(v) = self.archived {
            project.archived = v;
        }
    }
}

#[derive(Deserialize, Debug)]
pub struct UiPatch {
    #[serde(default)]
    pub tabs: Option<Vec<Tab>>,
    #[serde(default)]
    pub active: Option<usize>,
    #[serde(default, rename = "sidebarOpen")]
    pub sidebar_open: Option<bool>,
    #[serde(default, rename = "railOpen")]
    pub rail_open: Option<bool>,
    #[serde(rename = "viewsTab", default)]
    pub views_tab: Option<String>,
    #[serde(rename = "foldedSubIssues", default)]
    pub folded_sub_issues: Option<Vec<u32>>,
    #[serde(default)]
    pub display: Option<std::collections::BTreeMap<String, DisplayOptions>>,
}

#[derive(Deserialize, Debug)]
#[serde(tag = "type")]
pub enum Command {
    UpdateIssue {
        number: u32,
        patch: IssuePatch,
    },
    CreateIssue {
        title: String,
        #[serde(default)]
        description: String,
        project: String,
        team: String,
        status: Status,
        priority: Priority,
        #[serde(default)]
        labels: Vec<String>,
        #[serde(default)]
        parent: Option<u32>,
        #[serde(default)]
        assignee: Option<String>,
    },
    DeleteIssue {
        number: u32,
    },
    AddComment {
        number: u32,
        body: String,
    },
    SetIssueSubscribed {
        number: u32,
        subscribed: bool,
    },
    SetIssueFavourite {
        number: u32,
        favourite: bool,
    },
    UpdateProject {
        name: String,
        patch: ProjectPatch,
    },
    AddProjectUpdate {
        project: String,
        body: String,
        #[serde(default)]
        via: Option<String>,
    },
    AddProjectResource {
        project: String,
        label: String,
        #[serde(default)]
        url: String,
    },
    RemoveProjectResource {
        project: String,
        label: String,
    },
    CreateProject {
        name: String,
        key: String,
        team: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        lead: Option<String>,
        #[serde(default)]
        start: Option<i64>,
        #[serde(default)]
        target: Option<i64>,
    },
    DeleteProject {
        name: String,
    },
    AddLabel {
        name: String,
        rgb: (u8, u8, u8),
        #[serde(default)]
        description: String,
        #[serde(default)]
        group: Option<String>,
    },
    UpdateLabel {
        name: String,
        patch: LabelPatch,
    },
    AddLabelGroup {
        name: String,
    },
    RemoveLabelGroup {
        name: String,
    },
    DeleteLabel {
        name: String,
    },
    CreateView {
        name: String,
        view: model::SavedView,
    },
    DeleteView {
        name: String,
    },
    RenameView {
        name: String,
        new_name: String,
    },
    CreateCycle {
        name: String,
        start: i64,
        end: i64,
    },
    DeleteCycle {
        name: String,
    },
    SetNotificationRead {
        id: u32,
    },
    MarkNotificationsRead,
    SetUi {
        patch: UiPatch,
    },
}

pub fn apply(state: &AppState, command: Command) {
    // The window's own state never touches the workspace, so it is handled
    // before the store lock is taken.
    if let Command::SetUi { patch } = command {
        let mut ui = state.ui.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(tabs) = patch.tabs {
            ui.tabs = tabs;
        }
        if let Some(active) = patch.active {
            ui.active = active;
        }
        if let Some(v) = patch.sidebar_open {
            ui.sidebar_open = v;
        }
        if let Some(v) = patch.rail_open {
            ui.rail_open = v;
        }
        if let Some(v) = patch.views_tab {
            ui.views_tab = v;
        }
        if let Some(v) = patch.folded_sub_issues {
            ui.folded_sub_issues = v;
        }
        if let Some(display) = patch.display {
            ui.display = display;
        }
        return;
    }

    let mut store = state.store.lock().unwrap_or_else(|e| e.into_inner());
    let me = store.me.clone();
    let today = model::today_days();
    match command {
        Command::UpdateIssue { number, patch } => {
            if let Some(i) = store.issue_index(number) {
                patch.apply(&mut store.issues[i]);
            }
        }
        Command::CreateIssue {
            title,
            description,
            project,
            team,
            status,
            priority,
            labels,
            parent,
            assignee,
        } => {
            let number = store.take_number();
            store.issues.insert(
                0,
                Issue {
                    number,
                    title,
                    description,
                    status,
                    priority,
                    assignee,
                    labels,
                    project,
                    due: None,
                    estimate: None,
                    created: today,
                    updated: today,
                    comments: Vec::new(),
                    parent,
                    cycle: None,
                    milestone: None,
                    status_since: today,
                    team,
                    creator: me.clone(),
                    links: Vec::new(),
                    subscribers: vec![me.clone()],
                    relations: Vec::new(),
                },
            );
        }
        Command::DeleteIssue { number } => {
            store.remove_issue_tree(number);
        }
        Command::AddComment { number, body } => {
            if let Some(i) = store.issue_index(number) {
                store.issues[i].comments.push(model::Comment {
                    author: me.clone(),
                    body,
                    day: today,
                });
                store.issues[i].updated = today;
            }
        }
        Command::SetIssueSubscribed {
            number,
            subscribed,
        } => {
            if let Some(i) = store.issue_index(number) {
                let subs = &mut store.issues[i].subscribers;
                subs.retain(|s| s != &me);
                if subscribed {
                    subs.push(me.clone());
                }
            }
        }
        Command::SetIssueFavourite {
            number,
            favourite,
        } => {
            store.favourites.retain(|n| *n != number);
            if favourite && store.issue_index(number).is_some() {
                store.favourites.push(number);
            }
        }
        Command::UpdateProject { name, patch } => {
            let rename = patch.name.clone();
            if let Some(p) = store.projects.iter_mut().find(|p| p.name == name) {
                patch.apply(p);
            }
            if let Some(new_name) = rename {
                store.rename_project(&name, &new_name);
            }
        }
        Command::AddProjectUpdate { project, body, via } => {
            if let Some(p) = store.projects.iter_mut().find(|p| p.name == project) {
                p.updates.push(model::ProjectUpdate {
                    author: me.clone(),
                    body,
                    day: today,
                    via,
                });
            }
        }
        Command::AddProjectResource {
            project,
            label,
            url,
        } => {
            if let Some(p) = store.projects.iter_mut().find(|p| p.name == project) {
                let label = label.trim().to_string();
                if !label.is_empty() && !p.resources.iter().any(|r| r.label == label) {
                    p.resources.push(model::ProjectResource {
                        label,
                        url: url.trim().to_string(),
                    });
                }
            }
        }
        Command::RemoveProjectResource { project, label } => {
            if let Some(p) = store.projects.iter_mut().find(|p| p.name == project) {
                p.resources.retain(|r| r.label != label);
            }
        }
        Command::CreateProject {
            name,
            key,
            team,
            description,
            lead,
            start,
            target,
        } => {
            if store.add_project(&name, &key, (124, 108, 255)) {
                if let Some(p) = store.projects.iter_mut().find(|p| p.name == name.trim()) {
                    p.team = team;
                    p.description = description;
                    if lead.is_some() {
                        p.lead = lead;
                    }
                    if start.is_some() {
                        p.start = start;
                    }
                    if target.is_some() {
                        p.target = target;
                    }
                }
            }
        }
        Command::DeleteProject { name } => {
            let fallback = store
                .projects
                .iter()
                .find(|p| p.name != name)
                .map(|p| p.name.clone())
                .unwrap_or_default();
            store.remove_project(&name, &fallback);
        }
        Command::AddLabel {
            name,
            rgb,
            description,
            group,
        } => {
            if store.add_label(&name, rgb) {
                if let Some(l) = store.labels.iter_mut().find(|l| l.name == name.trim()) {
                    l.description = description;
                    l.group = group;
                }
            }
        }
        Command::UpdateLabel { name, patch } => {
            patch.apply(&mut store, &name);
        }
        Command::AddLabelGroup { name } => {
            store.add_label_group(&name);
        }
        Command::RemoveLabelGroup { name } => {
            store.remove_label_group(&name);
        }
        Command::DeleteLabel { name } => {
            store.remove_label(&name);
        }
        Command::CreateView { name, mut view } => {
            view.name = name;
            store.add_view(view);
        }
        Command::DeleteView { name } => {
            store.remove_view(&name);
        }
        Command::RenameView { name, new_name } => {
            let new_name = new_name.trim().to_string();
            if !new_name.is_empty() && !store.views.iter().any(|v| v.name == new_name) {
                if let Some(v) = store.views.iter_mut().find(|v| v.name == name) {
                    v.name = new_name;
                }
            }
        }
        Command::CreateCycle { name, start, end } => {
            store.add_cycle(&name, start, end);
        }
        Command::DeleteCycle { name } => {
            store.remove_cycle(&name);
        }
        Command::SetNotificationRead { id } => {
            if let Some(n) = store.notifications.iter_mut().find(|n| n.id == id) {
                n.read = true;
            }
        }
        Command::MarkNotificationsRead => {
            for n in store.notifications.iter_mut() {
                n.read = true;
            }
            store.inbox_seen = today;
        }
        Command::SetUi { .. } => {}
    }
}
