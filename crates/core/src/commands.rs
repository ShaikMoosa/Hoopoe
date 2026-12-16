//! Every change the window asks for, applied to the workspace it is made in.
//!
//! The shell holds one [`Workspace`] and hands it to the commands the web view
//! calls. Keeping the rules here means they can be tested without a window.

use crate::model::{self, Issue, Priority, Project, Status, Store};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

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
    /// Sidebar sections the person hid from Customize sidebar.
    #[serde(default, rename = "sidebarHidden")]
    pub sidebar_hidden: Vec<String>,
    #[serde(default)]
    pub display: BTreeMap<String, DisplayOptions>,
    /// Display options every view of a kind starts from, until it saves its own.
    #[serde(default, rename = "displayDefaults")]
    pub display_defaults: BTreeMap<String, DisplayOptions>,
    /// The filters each view has in force, keyed like the display options.
    #[serde(default)]
    pub filters: BTreeMap<String, ViewFilter>,
    /// The view each screen opens first, keyed "issues" or "projects".
    #[serde(default, rename = "defaultView")]
    pub default_view: BTreeMap<String, String>,
    /// Which inbox filter is in force: "all" or "unread".
    #[serde(default = "inbox_all", rename = "inboxFilter")]
    pub inbox_filter: String,
    /// A tab id to show in a second pane, or none.
    #[serde(default, rename = "splitTab")]
    pub split_tab: Option<String>,
}

fn inbox_all() -> String {
    "all".into()
}

/// The filters a view can narrow its issues with. Every field is optional, so
/// an empty filter shows everything.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ViewFilter {
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub statuses: Vec<model::Status>,
    #[serde(default)]
    pub assignee: Option<String>,
    #[serde(default)]
    pub project: Option<String>,
    #[serde(default)]
    pub text: String,
    /// A priority name, a creator, and the date windows the window offers.
    #[serde(default)]
    pub priority: Option<String>,
    #[serde(default)]
    pub creator: Option<String>,
    #[serde(default)]
    pub due: Option<String>,
    #[serde(default)]
    pub created: Option<String>,
    #[serde(default)]
    pub updated: Option<String>,
}

fn views_tab() -> String {
    "issues".into()
}

fn yes() -> bool {
    true
}

impl UiState {
    /// The window a workspace opens in when nothing was saved for it: one
    /// issues tab on the workspace's own first team, or the workspace-wide
    /// list when it has no teams at all.
    pub fn for_store(store: &Store) -> UiState {
        let team = store.teams.first().map(|t| t.name.clone());
        let view = if team.is_some() { "all" } else { "assigned" };
        let title = if team.is_some() {
            "All issues"
        } else {
            "Assigned"
        };
        UiState {
            tabs: vec![Tab {
                id: format!("issues:{}:{}", team.clone().unwrap_or_default(), view),
                kind: "issues".into(),
                team,
                target: None,
                view: Some(view.into()),
                title: title.into(),
            }],
            active: 0,
            sidebar_open: true,
            rail_open: true,
            views_tab: "issues".into(),
            folded_sub_issues: Vec::new(),
            sidebar_hidden: Vec::new(),
            display: BTreeMap::new(),
            display_defaults: BTreeMap::new(),
            filters: BTreeMap::new(),
            default_view: BTreeMap::new(),
            inbox_filter: "all".into(),
            split_tab: None,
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
    #[serde(
        rename = "orderCompletedByRecency",
        skip_serializing_if = "Option::is_none"
    )]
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

/// A field that is absent leaves the value alone, `null` clears it.
fn some_or_null<'de, D, T>(d: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(d).map(Some)
}

#[derive(Deserialize, Clone, Default, Debug)]
pub struct IssuePatch {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    /// A workflow-state name. Accepts either the stored name ("In Progress")
    /// or the built-in enum spelling ("InProgress") the UI has always sent.
    #[serde(default)]
    pub status: Option<String>,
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
    #[serde(default)]
    pub triage: Option<bool>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub remind: Option<Option<i64>>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub snoozed_until: Option<Option<i64>>,
}

impl IssuePatch {
    /// A parent that is not there, the issue itself, or one of its own
    /// sub-issues would make a dangling or looping tree.
    fn guard_parent(&mut self, store: &Store, number: u32) {
        if let Some(Some(parent)) = self.parent {
            if parent == number
                || store.issue_index(parent).is_none()
                || store.under(parent, number)
            {
                self.parent = None;
            }
        }
    }

    fn apply(&self, issue: &mut Issue) {
        if let Some(v) = &self.title {
            issue.title = v.clone();
        }
        if let Some(v) = &self.description {
            issue.description = v.clone();
        }
        if let Some(v) = &self.status {
            // The UI still sends "InProgress"/"InReview"; store the label form
            // the workflow states use, or the raw name for a custom state.
            let name = Status::ALL
                .iter()
                .find(|s| format!("{s:?}") == *v || s.label() == v)
                .map(|s| s.label().to_string())
                .unwrap_or_else(|| v.clone());
            if issue.status != name {
                issue.status = name;
                issue.status_since = model::today_days();
            }
        }
        if let Some(v) = self.priority {
            issue.priority = v;
        }
        if let Some(v) = &self.assignee {
            issue.assignee = v.clone();
        }
        if let Some(v) = &self.labels {
            issue.labels = v.clone();
        }
        if let Some(v) = &self.project {
            issue.project = v.clone();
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
        if let Some(v) = &self.cycle {
            issue.cycle = v.clone();
        }
        if let Some(v) = &self.milestone {
            issue.milestone = v.clone();
        }
        if let Some(v) = &self.team {
            issue.team = v.clone();
        }
        if let Some(v) = self.triage {
            issue.triage = v;
        }
        if let Some(v) = self.remind {
            issue.remind = v;
        }
        if let Some(v) = self.snoozed_until {
            issue.snoozed_until = v;
        }
        issue.updated = model::today_days();
    }
}

/// What can change about an initiative. A rename moves its projects with it.
#[derive(Deserialize, Default, Debug)]
pub struct InitiativePatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub owner: Option<Option<String>>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub target: Option<Option<i64>>,
}

/// What can change about a workflow state. A rename moves issues, saved-view
/// filters and the default flag with it.
#[derive(Deserialize, Default, Debug)]
pub struct WorkflowStatePatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub group: Option<model::StatusGroup>,
    #[serde(default)]
    pub rgb: Option<(u8, u8, u8)>,
    #[serde(default)]
    pub position: Option<u32>,
    #[serde(default)]
    pub default: Option<bool>,
}

/// What can change about a project status.
#[derive(Deserialize, Default, Debug)]
pub struct ProjectStatusPatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub rgb: Option<(u8, u8, u8)>,
}

/// What can change about a document.
#[derive(Deserialize, Default, Debug)]
pub struct DocumentPatch {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub pinned: Option<bool>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub team: Option<Option<String>>,
}

/// What can change about a cycle. A rename moves the cycle on every issue.
#[derive(Deserialize, Clone, Default, Debug)]
pub struct CyclePatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub start: Option<i64>,
    #[serde(default)]
    pub end: Option<i64>,
    #[serde(default)]
    pub closed: Option<bool>,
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
    pub status: Option<String>,
    #[serde(default, deserialize_with = "some_or_null")]
    pub health: Option<Option<model::ProjectHealth>>,
    #[serde(default)]
    pub priority: Option<Priority>,
    #[serde(default)]
    pub members: Option<Vec<String>>,
    #[serde(default)]
    pub archived: Option<bool>,
    #[serde(default)]
    pub labels: Option<Vec<String>>,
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
        if let Some(v) = self.labels {
            project.labels = v;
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
    #[serde(rename = "sidebarHidden", default)]
    pub sidebar_hidden: Option<Vec<String>>,
    #[serde(default)]
    pub display: Option<BTreeMap<String, DisplayOptions>>,
    #[serde(default, rename = "displayDefaults")]
    pub display_defaults: Option<BTreeMap<String, DisplayOptions>>,
    #[serde(default)]
    pub filters: Option<BTreeMap<String, ViewFilter>>,
    #[serde(default, rename = "defaultView")]
    pub default_view: Option<BTreeMap<String, String>>,
    #[serde(default, rename = "inboxFilter")]
    pub inbox_filter: Option<String>,
    #[serde(default, deserialize_with = "some_or_null", rename = "splitTab")]
    pub split_tab: Option<Option<String>>,
}

/// What the window can ask for. A command the core does not know fails to
/// deserialise, so the window gets an error rather than a crash.
#[derive(Deserialize, Debug)]
#[serde(tag = "type")]
pub enum Command {
    UpdateIssue {
        number: u32,
        patch: IssuePatch,
    },
    /// The same change over several picked issues, applied and saved once.
    UpdateIssues {
        numbers: Vec<u32>,
        patch: IssuePatch,
        /// Labels to add to every picked issue, leaving its others alone.
        #[serde(default)]
        labels_add: Vec<String>,
    },
    /// The order issues of one group were left in by dragging.
    ReorderIssues {
        numbers: Vec<u32>,
    },
    CreateIssue {
        title: String,
        #[serde(default)]
        description: String,
        project: String,
        team: String,
        /// A workflow-state name; the enum spelling is accepted too.
        status: String,
        priority: Priority,
        #[serde(default)]
        labels: Vec<String>,
        #[serde(default)]
        parent: Option<u32>,
        #[serde(default)]
        assignee: Option<String>,
        #[serde(default)]
        triage: bool,
        /// A file picked in the composer: its name and size, kept as the
        /// issue's first comment.
        #[serde(default)]
        attachment: Option<model::Attachment>,
    },
    DeleteIssue {
        number: u32,
    },
    RestoreIssue {
        number: u32,
    },
    SetIssueSubscribers {
        number: u32,
        subscribers: Vec<String>,
    },
    CreateTeam {
        name: String,
        key: String,
        #[serde(default)]
        rgb: Option<(u8, u8, u8)>,
    },
    UpdateTeam {
        name: String,
        #[serde(default)]
        estimate_scale: Option<String>,
    },
    AddRelation {
        number: u32,
        kind: model::RelationKind,
        other: u32,
    },
    RemoveRelation {
        number: u32,
        kind: model::RelationKind,
        other: u32,
    },
    AddIssueLink {
        number: u32,
        link: model::IssueLink,
    },
    RemoveIssueLink {
        number: u32,
        label: String,
    },
    CreateMilestone {
        project: String,
        name: String,
        #[serde(default)]
        target: Option<i64>,
    },
    UpdateMilestone {
        project: String,
        name: String,
        #[serde(default)]
        target: Option<i64>,
    },
    DeleteMilestone {
        project: String,
        name: String,
    },
    AddComment {
        number: u32,
        body: String,
        #[serde(default)]
        attachment: Option<model::Attachment>,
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
    CreateInitiative {
        name: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        owner: Option<String>,
        #[serde(default)]
        status: Option<String>,
        #[serde(default)]
        target: Option<i64>,
    },
    UpdateInitiative {
        name: String,
        #[serde(default)]
        patch: InitiativePatch,
    },
    DeleteInitiative {
        name: String,
    },
    AddProjectToInitiative {
        initiative: String,
        project: String,
    },
    RemoveProjectFromInitiative {
        initiative: String,
        project: String,
    },
    AddInitiativeUpdate {
        initiative: String,
        body: String,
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
    AddProjectLabel {
        name: String,
        #[serde(default)]
        rgb: Option<(u8, u8, u8)>,
    },
    DeleteProjectLabel {
        name: String,
    },
    AddCustomEmoji {
        name: String,
        glyph: String,
    },
    DeleteCustomEmoji {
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
    UpdateWorkspace {
        name: String,
        #[serde(default)]
        description: String,
    },
    AddMember {
        name: String,
        #[serde(default)]
        handle: String,
    },
    RemoveMember {
        name: String,
    },
    DeleteTeam {
        name: String,
    },
    CreateDocument {
        title: String,
        #[serde(default)]
        body: String,
        #[serde(default)]
        team: Option<String>,
    },
    UpdateDocument {
        id: u32,
        patch: DocumentPatch,
    },
    AddDocumentComment {
        id: u32,
        body: String,
        #[serde(default)]
        quote: String,
    },
    ResolveDocumentComment {
        id: u32,
        index: u32,
        resolved: bool,
    },
    RestoreDocumentVersion {
        id: u32,
        index: u32,
    },
    DeleteDocument {
        id: u32,
    },
    LinkDocument {
        document: u32,
        number: u32,
    },
    UnlinkDocument {
        document: u32,
        number: u32,
    },
    SaveDraft {
        title: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        project: String,
        #[serde(default)]
        team: String,
        #[serde(default)]
        labels: Vec<String>,
        #[serde(default)]
        parent: Option<u32>,
    },
    DeleteDraft {
        id: u32,
    },
    SaveTemplate {
        #[serde(default)]
        id: Option<u32>,
        name: String,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        description: Option<String>,
        #[serde(default, deserialize_with = "some_or_null")]
        project: Option<Option<String>>,
        #[serde(default, deserialize_with = "some_or_null")]
        team: Option<Option<String>>,
        #[serde(default, deserialize_with = "some_or_null")]
        status: Option<Option<Status>>,
        #[serde(default, deserialize_with = "some_or_null")]
        priority: Option<Option<Priority>>,
        #[serde(default)]
        labels: Option<Vec<String>>,
        #[serde(default, deserialize_with = "some_or_null")]
        assignee: Option<Option<String>>,
    },
    DeleteTemplate {
        id: u32,
    },
    AddProjectStatus {
        group: model::ProjectStatus,
        name: String,
        #[serde(default)]
        rgb: Option<(u8, u8, u8)>,
    },
    UpdateProjectStatus {
        name: String,
        patch: ProjectStatusPatch,
    },
    DeleteProjectStatus {
        name: String,
    },
    AddWorkflowState {
        group: model::StatusGroup,
        name: String,
        #[serde(default)]
        rgb: Option<(u8, u8, u8)>,
    },
    UpdateWorkflowState {
        name: String,
        patch: WorkflowStatePatch,
    },
    DeleteWorkflowState {
        name: String,
    },
    UpdateFeatures {
        #[serde(default)]
        initiatives_enabled: Option<bool>,
        #[serde(default)]
        initiative_update_schedule: Option<String>,
        #[serde(default)]
        cycle_weeks: Option<u8>,
    },
    SetSetupDone {
        id: String,
        done: bool,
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
    UpdateView {
        name: String,
        view: model::SavedView,
    },
    DuplicateView {
        name: String,
        #[serde(default)]
        new_name: String,
    },
    SetProjectFavourite {
        name: String,
        favourite: bool,
    },
    SetViewFavourite {
        name: String,
        favourite: bool,
    },
    CreateCycle {
        name: String,
        start: i64,
        end: i64,
    },
    UpdateCycle {
        name: String,
        #[serde(default)]
        patch: CyclePatch,
    },
    CloseCycle {
        name: String,
        closed: bool,
    },
    DeleteCycle {
        name: String,
    },
    SetReminder {
        number: u32,
        day: Option<i64>,
    },
    SetNotificationRead {
        id: u32,
    },
    MarkNotificationsRead,
    ArchiveNotification {
        id: u32,
        archived: bool,
    },
    ArchiveReadNotifications,
    SnoozeNotification {
        id: u32,
        until: Option<i64>,
    },
    EditComment {
        number: u32,
        index: u32,
        body: String,
    },
    DeleteComment {
        number: u32,
        index: u32,
    },
    ToggleReaction {
        number: u32,
        index: u32,
        emoji: String,
    },
    SetUi {
        patch: UiPatch,
    },
}

/// Changes a document's body, keeping the one it replaces.
fn replace_body(d: &mut model::Document, body: String, me: &str, today: i64) {
    if body == d.body {
        return;
    }
    if !d.body.trim().is_empty() {
        d.versions.push(model::DocumentVersion {
            body: std::mem::take(&mut d.body),
            author: me.to_string(),
            day: today,
        });
        let extra = d.versions.len().saturating_sub(model::DOCUMENT_VERSIONS);
        d.versions.drain(..extra);
    }
    d.body = body;
}

/// The members a piece of text mentions, by `@handle` or `@Name`. A mention
/// ends at a word boundary, so `@jo` does not match `x@johnson.com`.
fn mentions(store: &Store, text: &str) -> Vec<String> {
    let lower = text.to_lowercase();
    let mut out: Vec<String> = Vec::new();
    let token_hit = |token: &str| {
        if token == "@" {
            return false;
        }
        let mut from = 0;
        while let Some(at) = lower[from..].find(token) {
            let end = from + at + token.len();
            let after_ok = lower[end..]
                .chars()
                .next()
                .is_none_or(|c| !c.is_alphanumeric());
            if after_ok {
                return true;
            }
            from = end;
        }
        false
    };
    for member in &store.members {
        let by_handle =
            !member.handle.is_empty() && token_hit(&format!("@{}", member.handle.to_lowercase()));
        let by_name = token_hit(&format!("@{}", member.name.to_lowercase()));
        if (by_handle || by_name) && !out.contains(&member.name) {
            out.push(member.name.clone());
        }
    }
    out
}

/// Writes one notification for each recipient other than the actor.
fn notify(
    store: &mut Store,
    kind: model::NotificationKind,
    issue: u32,
    actor: &str,
    body: String,
    day: i64,
    to: &[String],
) {
    for person in to {
        if person == actor {
            continue;
        }
        let id = store.notifications.iter().map(|n| n.id).max().unwrap_or(0) + 1;
        store.notifications.push(model::Notification {
            id,
            kind,
            issue,
            actor: actor.to_string(),
            body: body.clone(),
            day,
            to: person.clone(),
            read: false,
            archived: false,

            snoozed_until: None,
        });
    }
}

/// Records what an edit changed, so the activity block can say who did what.
fn record_events(store: &mut Store, number: u32, before: &Issue, day: i64, actor: &str) {
    let Some(i) = store.issue_index(number) else {
        return;
    };
    let after = store.issues[i].clone();
    let mut events = Vec::new();
    let text = |v: &Option<String>| v.clone().unwrap_or_else(|| "No value".into());
    if after.status != before.status {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Status,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(before.status.clone()),
            to: Some(after.status.clone()),
        });
    }
    if after.assignee != before.assignee {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Assigned,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(
                before
                    .assignee
                    .clone()
                    .unwrap_or_else(|| "No assignee".into()),
            ),
            to: Some(
                after
                    .assignee
                    .clone()
                    .unwrap_or_else(|| "No assignee".into()),
            ),
        });
    }
    if after.priority != before.priority {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Priority,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(before.priority.label().into()),
            to: Some(after.priority.label().into()),
        });
    }
    if after.title != before.title {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Title,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(before.title.clone()),
            to: Some(after.title.clone()),
        });
    }
    if after.project != before.project {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Project,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(before.project.clone()),
            to: Some(after.project.clone()),
        });
    }
    if after.due != before.due {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Due,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(
                before
                    .due
                    .map(model::format_day)
                    .unwrap_or_else(|| "No due date".into()),
            ),
            to: Some(
                after
                    .due
                    .map(model::format_day)
                    .unwrap_or_else(|| "No due date".into()),
            ),
        });
    }
    if after.estimate != before.estimate {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Estimate,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(
                before
                    .estimate
                    .map(|e| e.to_string())
                    .unwrap_or_else(|| "No estimate".into()),
            ),
            to: Some(
                after
                    .estimate
                    .map(|e| e.to_string())
                    .unwrap_or_else(|| "No estimate".into()),
            ),
        });
    }
    if after.cycle != before.cycle {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Cycle,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(text(&before.cycle)),
            to: Some(text(&after.cycle)),
        });
    }
    if after.milestone != before.milestone {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Milestone,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(text(&before.milestone)),
            to: Some(text(&after.milestone)),
        });
    }
    if after.labels != before.labels {
        events.push(model::IssueEvent {
            kind: model::IssueEventKind::Labels,
            actor: actor.to_string(),
            day,
            seq: 0,
            from: Some(if before.labels.is_empty() {
                "No labels".into()
            } else {
                before.labels.join(", ")
            }),
            to: Some(if after.labels.is_empty() {
                "No labels".into()
            } else {
                after.labels.join(", ")
            }),
        });
    }
    if !events.is_empty() {
        for event in events.iter_mut() {
            event.seq = store.take_seq();
        }
        store.issues[i].events.extend(events);
    }
}

/// Applies one patch to one issue: guards the parent, records the change and
/// tells whoever follows the issue.
fn apply_patch_to(store: &mut Store, number: u32, mut patch: IssuePatch, actor: &str, day: i64) {
    patch.guard_parent(store, number);
    let Some(i) = store.issue_index(number) else {
        return;
    };
    let before = store.issues[i].clone();
    patch.apply(&mut store.issues[i]);
    record_events(store, number, &before, day, actor);
    let after = store.issues[i].clone();
    if after.status != before.status {
        notify(
            store,
            model::NotificationKind::StatusChange,
            number,
            actor,
            format!("from {} to {}", before.status, after.status),
            day,
            &after.subscribers,
        );
    }
    if after.assignee != before.assignee {
        if let Some(who) = after.assignee.clone() {
            notify(
                store,
                model::NotificationKind::Assigned,
                number,
                actor,
                String::new(),
                day,
                std::slice::from_ref(&who),
            );
        }
    }
    if after.description != before.description {
        // Only a mention that was not already there is news.
        let already = mentions(store, &before.description);
        let mentioned: Vec<String> = mentions(store, &after.description)
            .into_iter()
            .filter(|m| !already.contains(m))
            .collect();
        notify(
            store,
            model::NotificationKind::Mention,
            number,
            actor,
            "mentioned you in the description".into(),
            day,
            &mentioned,
        );
    }
}

/// Applies one command. The window's own state is changed in `ui`, everything
/// else in `store`.
pub fn apply(store: &mut Store, ui: &mut UiState, command: Command) {
    let me = store.me.clone();
    let today = model::today_days();
    match command {
        Command::UpdateIssue { number, patch } => {
            apply_patch_to(store, number, patch, &me, today);
        }
        Command::UpdateIssues {
            numbers,
            patch,
            labels_add,
        } => {
            // One change over a picked set, so it is one save. Each issue
            // guards its own parent against the patch it is given, so one
            // issue refusing a parent cannot take it from the others.
            for number in numbers {
                let mut own = patch.clone();
                if !labels_add.is_empty() {
                    own.labels = Some({
                        let mut labels = store
                            .issue_index(number)
                            .map(|i| store.issues[i].labels.clone())
                            .unwrap_or_default();
                        for label in &labels_add {
                            if !labels.contains(label) {
                                labels.push(label.clone());
                            }
                        }
                        labels
                    });
                }
                apply_patch_to(store, number, own, &me, today);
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
            triage,
            attachment,
        } => {
            let number = store.take_number();
            let created_seq = store.take_seq();
            // A sub-issue needs a parent that is there.
            let parent = parent.filter(|p| store.issue_index(*p).is_some());
            store.issues.insert(
                0,
                Issue {
                    number,
                    title,
                    description,
                    status: Status::ALL
                        .iter()
                        .find(|s| format!("{s:?}") == status || s.label() == status)
                        .map(|s| s.label().to_string())
                        .unwrap_or(status),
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
                    triage,
                    remind: None,
                    snoozed_until: None,
                    sort_order: None,
                    creator: me.clone(),
                    links: Vec::new(),
                    subscribers: vec![me.clone()],
                    relations: Vec::new(),
                    events: vec![model::IssueEvent {
                        kind: model::IssueEventKind::Created,
                        actor: me.clone(),
                        day: today,
                        seq: created_seq,
                        from: None,
                        to: None,
                    }],
                    deleted: false,
                },
            );
            if let Some(attachment) = attachment {
                let seq = store.take_seq();
                store.issues[0].comments.push(model::Comment {
                    author: me.clone(),
                    body: String::new(),
                    day: today,
                    seq,
                    attachment: Some(attachment),
                    reactions: Vec::new(),
                });
            }
        }
        Command::ReorderIssues { numbers } => {
            for (position, number) in (0u32..).zip(numbers) {
                if let Some(i) = store.issue_index(number) {
                    store.issues[i].sort_order = Some(position);
                }
            }
        }
        Command::DeleteIssue { number } => {
            if store.mark_deleted_tree(number) > 0 {
                store.last_deleted = Some(number);
            }
        }
        Command::RestoreIssue { number } => {
            if store.restore_issue_tree(number) > 0 {
                if let Some(i) = store.issue_index(number) {
                    let seq = store.take_seq();
                    store.issues[i].events.push(model::IssueEvent {
                        kind: model::IssueEventKind::Restored,
                        actor: me.clone(),
                        day: today,
                        seq,
                        from: None,
                        to: None,
                    });
                }
                if store.last_deleted == Some(number) {
                    store.last_deleted = None;
                }
            }
        }
        Command::SetIssueSubscribers {
            number,
            subscribers,
        } => {
            if let Some(i) = store.issue_index(number) {
                store.issues[i].subscribers = subscribers;
            }
        }
        Command::CreateTeam { name, key, rgb } => {
            let name = name.trim().to_string();
            let key = key.trim().to_uppercase();
            let free = !name.is_empty()
                && !key.is_empty()
                && !store.teams.iter().any(|t| t.name == name || t.key == key);
            if free {
                store.teams.push(model::Team {
                    name,
                    key,
                    rgb: rgb.unwrap_or((124, 108, 255)),
                    estimate_scale: model::default_estimate_scale(),
                });
            }
        }
        Command::UpdateTeam {
            name,
            estimate_scale,
        } => {
            if let Some(scale) = estimate_scale {
                let known = matches!(
                    scale.as_str(),
                    "none" | "fibonacci" | "exponential" | "linear" | "tshirt"
                );
                if known {
                    if let Some(team) = store.teams.iter_mut().find(|t| t.name == name) {
                        team.estimate_scale = scale;
                    }
                }
            }
        }
        Command::AddRelation {
            number,
            kind,
            other,
        } => {
            if number == other {
                return;
            }
            let (Some(i), Some(j)) = (store.issue_index(number), store.issue_index(other)) else {
                return;
            };
            if !store.issues[i]
                .relations
                .iter()
                .any(|r| r.kind == kind && r.other == other)
            {
                store.issues[i]
                    .relations
                    .push(model::IssueRelation { kind, other });
            }
            // The other issue says it back, so both pages tell the same story.
            let reverse = match kind {
                model::RelationKind::Blocks => Some(model::RelationKind::BlockedBy),
                model::RelationKind::BlockedBy => Some(model::RelationKind::Blocks),
                model::RelationKind::Related => Some(model::RelationKind::Related),
                model::RelationKind::DuplicateOf => None,
            };
            if let Some(rev) = reverse {
                if !store.issues[j]
                    .relations
                    .iter()
                    .any(|r| r.kind == rev && r.other == number)
                {
                    store.issues[j].relations.push(model::IssueRelation {
                        kind: rev,
                        other: number,
                    });
                }
            }
            // A duplicate is closed as one, through the same path as any
            // other status change, so it is on the activity line too.
            if kind == model::RelationKind::DuplicateOf
                && store.issues[i].status != model::Status::Duplicate.label()
            {
                apply_patch_to(
                    store,
                    number,
                    IssuePatch {
                        status: Some("Duplicate".to_string()),
                        ..IssuePatch::default()
                    },
                    &me,
                    today,
                );
            }
        }
        Command::RemoveRelation {
            number,
            kind,
            other,
        } => {
            if let Some(i) = store.issue_index(number) {
                store.issues[i]
                    .relations
                    .retain(|r| !(r.kind == kind && r.other == other));
            }
            let reverse = match kind {
                model::RelationKind::Blocks => Some(model::RelationKind::BlockedBy),
                model::RelationKind::BlockedBy => Some(model::RelationKind::Blocks),
                model::RelationKind::Related => Some(model::RelationKind::Related),
                model::RelationKind::DuplicateOf => None,
            };
            if let (Some(rev), Some(j)) = (reverse, store.issue_index(other)) {
                store.issues[j]
                    .relations
                    .retain(|r| !(r.kind == rev && r.other == number));
            }
        }
        Command::AddIssueLink { number, link } => {
            if let Some(i) = store.issue_index(number) {
                let label = link.label.trim().to_string();
                if !label.is_empty() && !store.issues[i].links.iter().any(|l| l.label == label) {
                    store.issues[i].links.push(model::IssueLink {
                        label,
                        url: link.url.trim().to_string(),
                        kind: link.kind,
                        state: link.state,
                    });
                    // A merged pull request closes its issue, unless the issue
                    // was already finished another way.
                    let merged = link.kind == model::LinkKind::PullRequest
                        && link.state == Some(model::LinkState::Merged);
                    let status = store.issues[i].status.clone();
                    let finished = matches!(status.as_str(), "Done" | "Canceled" | "Duplicate")
                        || store
                            .workflow_states
                            .iter()
                            .find(|s| s.name == status)
                            .is_some_and(|s| s.group == model::StatusGroup::Completed);
                    if merged && !finished {
                        apply_patch_to(
                            store,
                            number,
                            IssuePatch {
                                status: Some("Done".to_string()),
                                ..IssuePatch::default()
                            },
                            &me,
                            today,
                        );
                    }
                }
            }
        }
        Command::RemoveIssueLink { number, label } => {
            if let Some(i) = store.issue_index(number) {
                store.issues[i].links.retain(|l| l.label != label);
            }
        }
        Command::CreateMilestone {
            project,
            name,
            target,
        } => {
            let name = name.trim().to_string();
            let free = !name.is_empty()
                && store.project(&project).is_some()
                && !store
                    .milestones
                    .iter()
                    .any(|m| m.project == project && m.name == name);
            if free {
                store.milestones.push(model::Milestone {
                    name,
                    project,
                    target,
                });
            }
        }
        Command::UpdateMilestone {
            project,
            name,
            target,
        } => {
            if let Some(m) = store
                .milestones
                .iter_mut()
                .find(|m| m.project == project && m.name == name)
            {
                m.target = target;
            }
        }
        Command::DeleteMilestone { project, name } => {
            store
                .milestones
                .retain(|m| !(m.project == project && m.name == name));
            // An issue cannot name a milestone that is gone.
            for issue in store.issues.iter_mut() {
                if issue.project == project && issue.milestone.as_deref() == Some(name.as_str()) {
                    issue.milestone = None;
                }
            }
        }
        Command::AddComment {
            number,
            body,
            attachment,
        } => {
            if let Some(i) = store.issue_index(number) {
                let seq = store.take_seq();
                store.issues[i].comments.push(model::Comment {
                    author: me.clone(),
                    body: body.clone(),
                    day: today,
                    seq,
                    attachment,
                    reactions: Vec::new(),
                });
                store.issues[i].updated = today;
                // New activity brings a snoozed triage issue back.
                store.issues[i].snoozed_until = None;
                let subscribers = store.issues[i].subscribers.clone();
                let mentioned = mentions(store, &body);
                // A mention is told as a mention, not twice as a comment.
                let comment_to: Vec<String> = subscribers
                    .into_iter()
                    .filter(|s| !mentioned.contains(s))
                    .collect();
                notify(
                    store,
                    model::NotificationKind::Comment,
                    number,
                    &me,
                    body.clone(),
                    today,
                    &comment_to,
                );
                notify(
                    store,
                    model::NotificationKind::Mention,
                    number,
                    &me,
                    body,
                    today,
                    &mentioned,
                );
            }
        }
        Command::SetIssueSubscribed { number, subscribed } => {
            if let Some(i) = store.issue_index(number) {
                let subs = &mut store.issues[i].subscribers;
                subs.retain(|s| s != &me);
                if subscribed {
                    subs.push(me.clone());
                }
            }
        }
        Command::SetIssueFavourite { number, favourite } => {
            store.favourites.retain(|n| *n != number);
            if favourite
                && store
                    .issue_index(number)
                    .is_some_and(|i| !store.issues[i].deleted)
            {
                store.favourites.push(number);
            }
        }
        Command::UpdateProject { name, mut patch } => {
            if let Some(v) = &patch.status {
                if !store.project_statuses.iter().any(|s| &s.name == v) {
                    patch.status = None;
                }
            }
            let rename = patch.name.clone();
            if let Some(p) = store.projects.iter_mut().find(|p| p.name == name) {
                patch.apply(p);
            }
            if let Some(new_name) = rename {
                store.rename_project(&name, &new_name);
            }
        }
        Command::CreateInitiative {
            name,
            description,
            owner,
            status,
            target,
        } => {
            let name = name.trim().to_string();
            if !name.is_empty() && !store.initiatives.iter().any(|i| i.name == name) {
                store.initiatives.push(model::Initiative {
                    name,
                    description,
                    owner,
                    status: status.unwrap_or_else(|| "Planned".into()),
                    target,
                    projects: Vec::new(),
                    updates: Vec::new(),
                });
            }
        }
        Command::UpdateInitiative { name, patch } => {
            let Some(at) = store.initiatives.iter().position(|i| i.name == name) else {
                return;
            };
            if let Some(description) = patch.description {
                store.initiatives[at].description = description;
            }
            if let Some(owner) = patch.owner {
                store.initiatives[at].owner = owner;
            }
            if let Some(status) = patch.status {
                store.initiatives[at].status = status;
            }
            if let Some(target) = patch.target {
                store.initiatives[at].target = target;
            }
            if let Some(next) = patch.name {
                let next = next.trim().to_string();
                let taken = store
                    .initiatives
                    .iter()
                    .any(|i| i.name == next && i.name != name);
                if !next.is_empty() && !taken {
                    store.initiatives[at].name = next.clone();
                    for project in &mut store.projects {
                        if project.initiative.as_deref() == Some(name.as_str()) {
                            project.initiative = Some(next.clone());
                        }
                    }
                }
            }
        }
        Command::DeleteInitiative { name } => {
            store.initiatives.retain(|i| i.name != name);
            // Projects keep existing; they just leave the initiative.
            for project in &mut store.projects {
                if project.initiative.as_deref() == Some(name.as_str()) {
                    project.initiative = None;
                }
            }
        }
        Command::AddProjectToInitiative {
            initiative,
            project,
        } => {
            if !store.initiatives.iter().any(|i| i.name == initiative) {
                return;
            }
            let Some(p) = store.projects.iter_mut().find(|p| p.name == project) else {
                return;
            };
            let previous = p.initiative.clone();
            p.initiative = Some(initiative.clone());
            if let Some(at) = store.initiatives.iter().position(|i| i.name == initiative) {
                if !store.initiatives[at].projects.contains(&project) {
                    store.initiatives[at].projects.push(project.clone());
                }
            }
            // Leaving another initiative keeps its project list honest.
            if let Some(previous) = previous.filter(|p| p != &initiative) {
                if let Some(at) = store.initiatives.iter().position(|i| i.name == previous) {
                    store.initiatives[at].projects.retain(|p| p != &project);
                }
            }
        }
        Command::RemoveProjectFromInitiative {
            initiative,
            project,
        } => {
            if let Some(at) = store.initiatives.iter().position(|i| i.name == initiative) {
                store.initiatives[at].projects.retain(|p| p != &project);
            }
            if let Some(p) = store.projects.iter_mut().find(|p| p.name == project) {
                if p.initiative.as_deref() == Some(initiative.as_str()) {
                    p.initiative = None;
                }
            }
        }
        Command::AddInitiativeUpdate { initiative, body } => {
            if let Some(i) = store.initiatives.iter_mut().find(|i| i.name == initiative) {
                i.updates.push(model::ProjectUpdate {
                    author: me.clone(),
                    body,
                    day: today,
                    via: None,
                });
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
            patch.apply(store, &name);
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
        Command::AddProjectLabel { name, rgb } => {
            let name = name.trim().to_string();
            if !name.is_empty() && !store.project_labels.iter().any(|l| l.name == name) {
                store.project_labels.push(model::Label {
                    name,
                    rgb: rgb.unwrap_or((124, 108, 255)),
                    description: String::new(),
                    group: None,
                    created: today,
                });
            }
        }
        Command::DeleteProjectLabel { name } => {
            store.project_labels.retain(|l| l.name != name);
            for project in store.projects.iter_mut() {
                project.labels.retain(|l| l != &name);
            }
        }
        Command::AddCustomEmoji { name, glyph } => {
            let name = name.trim().to_string();
            let glyph = glyph.trim().to_string();
            if !name.is_empty()
                && !glyph.is_empty()
                && !store.custom_emojis.iter().any(|e| e.name == name)
            {
                store.custom_emojis.push(model::CustomEmoji { name, glyph });
            }
        }
        Command::DeleteCustomEmoji { name } => {
            store.custom_emojis.retain(|e| e.name != name);
        }
        Command::UpdateWorkspace { name, description } => {
            let name = name.trim();
            if !name.is_empty() {
                store.workspace = name.to_string();
            }
            store.workspace_description = description;
        }
        Command::AddMember { name, handle } => {
            let name = name.trim().to_string();
            if !name.is_empty() && !store.members.iter().any(|m| m.name == name) {
                let initials: String = name
                    .split_whitespace()
                    .filter_map(|w| w.chars().next())
                    .take(2)
                    .collect::<String>()
                    .to_uppercase();
                const RGB: [(u8, u8, u8); 6] = [
                    (94, 106, 210),
                    (226, 62, 130),
                    (76, 183, 130),
                    (242, 201, 76),
                    (163, 113, 247),
                    (2, 184, 204),
                ];
                let rgb = RGB[store.members.len() % RGB.len()];
                let handle = if handle.trim().is_empty() {
                    name.split_whitespace()
                        .next()
                        .unwrap_or("member")
                        .to_lowercase()
                } else {
                    handle.trim().to_string()
                };
                store.members.push(model::Member {
                    name,
                    initials,
                    rgb,
                    handle,
                });
            }
        }
        Command::RemoveMember { name } => {
            // The person using the app cannot remove themselves.
            if name != me && store.members.iter().any(|m| m.name == name) {
                store.members.retain(|m| m.name != name);
                for i in &mut store.issues {
                    if i.assignee.as_deref() == Some(name.as_str()) {
                        i.assignee = None;
                    }
                    i.subscribers.retain(|s| s != &name);
                }
                for p in &mut store.projects {
                    p.members.retain(|m| m != &name);
                    if p.lead.as_deref() == Some(name.as_str()) {
                        p.lead = None;
                    }
                }
            }
        }
        Command::DeleteTeam { name } => {
            if store.teams.len() > 1 && store.teams.iter().any(|t| t.name == name) {
                let fallback = store
                    .teams
                    .iter()
                    .find(|t| t.name != name)
                    .map(|t| t.name.clone())
                    .unwrap_or_default();
                store.teams.retain(|t| t.name != name);
                for i in &mut store.issues {
                    if i.team == name {
                        i.team = fallback.clone();
                    }
                }
                for p in &mut store.projects {
                    if p.team == name {
                        p.team = fallback.clone();
                    }
                }
                for d in &mut store.documents {
                    if d.team.as_deref() == Some(name.as_str()) {
                        d.team = Some(fallback.clone());
                    }
                }
            }
        }
        Command::CreateDocument { title, body, team } => {
            let title = title.trim();
            if !title.is_empty() {
                let team = team.filter(|t| store.teams.iter().any(|x| &x.name == t));
                let id = store.add_document(title, &body, &me, today);
                if let Some(d) = store.documents.iter_mut().find(|d| d.id == id) {
                    d.team = team;
                }
            }
        }
        Command::UpdateDocument { id, patch } => {
            let teams: Vec<String> = store.teams.iter().map(|t| t.name.clone()).collect();
            if let Some(d) = store.documents.iter_mut().find(|d| d.id == id) {
                if let Some(t) = patch.title {
                    let t = t.trim();
                    if !t.is_empty() && t != d.title {
                        let old = d.title.clone();
                        d.title = t.to_string();
                        let url = format!("hoopoe://document/{id}");
                        for i in &mut store.issues {
                            for l in &mut i.links {
                                if l.url == url && l.label == old {
                                    l.label = d.title.clone();
                                }
                            }
                        }
                    }
                }
                if let Some(b) = patch.body {
                    replace_body(d, b, &me, today);
                }
                if let Some(p) = patch.pinned {
                    d.pinned = p;
                }
                if let Some(t) = patch.team {
                    d.team = t.filter(|n| teams.contains(n));
                }
                d.updated = today;
            }
        }
        Command::AddDocumentComment { id, body, quote } => {
            let body = body.trim().to_string();
            if let Some(d) = store.documents.iter_mut().find(|d| d.id == id) {
                if !body.is_empty() {
                    d.comments.push(model::DocumentComment {
                        author: me.clone(),
                        body,
                        quote,
                        day: today,
                        resolved: false,
                    });
                }
            }
        }
        Command::ResolveDocumentComment {
            id,
            index,
            resolved,
        } => {
            if let Some(d) = store.documents.iter_mut().find(|d| d.id == id) {
                if let Some(c) = d.comments.get_mut(index as usize) {
                    c.resolved = resolved;
                }
            }
        }
        Command::RestoreDocumentVersion { id, index } => {
            if let Some(d) = store.documents.iter_mut().find(|d| d.id == id) {
                if let Some(old) = d.versions.get(index as usize).map(|v| v.body.clone()) {
                    replace_body(d, old, &me, today);
                    d.updated = today;
                }
            }
        }
        Command::DeleteDocument { id } => {
            store.documents.retain(|d| d.id != id);
            let url = format!("hoopoe://document/{id}");
            for i in &mut store.issues {
                i.links.retain(|l| l.url != url);
            }
        }
        Command::LinkDocument { document, number } => {
            let Some(at) = store.documents.iter().position(|d| d.id == document) else {
                return;
            };
            let Some(i) = store.issue_index(number) else {
                return;
            };
            if !store.documents[at].issues.contains(&number) {
                store.documents[at].issues.push(number);
            }
            let url = format!("hoopoe://document/{document}");
            if !store.issues[i].links.iter().any(|l| l.url == url) {
                store.issues[i].links.push(model::IssueLink {
                    kind: model::LinkKind::Document,
                    label: store.documents[at].title.clone(),
                    url,
                    state: None,
                });
            }
            store.documents[at].updated = today;
        }
        Command::UnlinkDocument { document, number } => {
            let url = format!("hoopoe://document/{document}");
            if let Some(d) = store.documents.iter_mut().find(|d| d.id == document) {
                d.issues.retain(|n| *n != number);
            }
            if let Some(i) = store.issue_index(number) {
                store.issues[i].links.retain(|l| l.url != url);
            }
        }
        Command::SaveDraft {
            title,
            description,
            project,
            team,
            labels,
            parent,
        } => {
            let title = title.trim().to_string();
            if !title.is_empty() || !description.trim().is_empty() {
                let parent = parent.filter(|p| store.issue_index(*p).is_some());
                store.add_draft(model::Draft {
                    id: 0,
                    title,
                    description,
                    project,
                    team,
                    labels,
                    parent,
                    day: today,
                });
            }
        }
        Command::DeleteDraft { id } => {
            store.drafts.retain(|d| d.id != id);
        }
        Command::SaveTemplate {
            id,
            name,
            title,
            description,
            project,
            team,
            status,
            priority,
            labels,
            assignee,
        } => {
            let name = name.trim().to_string();
            let taken = store
                .templates
                .iter()
                .any(|t| t.name == name && Some(t.id) != id);
            if !name.is_empty() && !taken {
                let next = store.next_template.max(1);
                let target = id.filter(|i| store.templates.iter().any(|t| t.id == *i));
                match target {
                    Some(id) => {
                        if let Some(t) = store.templates.iter_mut().find(|t| t.id == id) {
                            t.name = name;
                            if let Some(v) = title {
                                t.title = v;
                            }
                            if let Some(v) = description {
                                t.description = v;
                            }
                            if let Some(v) = project {
                                t.project = v;
                            }
                            if let Some(v) = team {
                                t.team = v;
                            }
                            if let Some(v) = status {
                                t.status = v;
                            }
                            if let Some(v) = priority {
                                t.priority = v;
                            }
                            if let Some(v) = labels {
                                t.labels = v;
                            }
                            if let Some(v) = assignee {
                                t.assignee = v;
                            }
                        }
                    }
                    None => {
                        store.templates.push(model::Template {
                            id: next,
                            name,
                            title: title.unwrap_or_default(),
                            description: description.unwrap_or_default(),
                            project: project.unwrap_or_default(),
                            team: team.unwrap_or_default(),
                            status: status.unwrap_or_default(),
                            priority: priority.unwrap_or_default(),
                            labels: labels.unwrap_or_default(),
                            assignee: assignee.unwrap_or_default(),
                        });
                        store.next_template = next + 1;
                    }
                }
            }
        }
        Command::DeleteTemplate { id } => {
            store.templates.retain(|t| t.id != id);
        }
        Command::AddProjectStatus { group, name, rgb } => {
            let name = name.trim().to_string();
            if !name.is_empty() && !store.project_statuses.iter().any(|s| s.name == name) {
                let fallback = Store::default_statuses()
                    .into_iter()
                    .find(|s| s.group == group)
                    .map(|s| s.rgb)
                    .unwrap_or((138, 143, 152));
                store.project_statuses.push(model::ProjectStatusDef {
                    name,
                    group,
                    rgb: rgb.unwrap_or(fallback),
                });
            }
        }
        Command::UpdateProjectStatus { name, patch } => {
            let Some(at) = store.project_statuses.iter().position(|s| s.name == name) else {
                return;
            };
            if let Some(rgb) = patch.rgb {
                store.project_statuses[at].rgb = rgb;
            }
            if let Some(next) = patch.name {
                let next = next.trim().to_string();
                let taken = store
                    .project_statuses
                    .iter()
                    .any(|s| s.name == next && s.name != name);
                if !next.is_empty() && !taken {
                    store.project_statuses[at].name = next.clone();
                    // Projects follow the name.
                    for p in &mut store.projects {
                        if p.status == name {
                            p.status = next.clone();
                        }
                    }
                }
            }
        }
        Command::DeleteProjectStatus { name } => {
            let Some(at) = store.project_statuses.iter().position(|s| s.name == name) else {
                return;
            };
            let group = store.project_statuses[at].group;
            let remaining: Vec<String> = store
                .project_statuses
                .iter()
                .filter(|s| s.group == group && s.name != name)
                .map(|s| s.name.clone())
                .collect();
            // A group keeps at least one status.
            let Some(fallback) = remaining.first().cloned() else {
                return;
            };
            store.project_statuses.remove(at);
            for p in &mut store.projects {
                if p.status == name {
                    p.status = fallback.clone();
                }
            }
        }
        Command::AddWorkflowState { group, name, rgb } => {
            let name = name.trim().to_string();
            if !name.is_empty() && !store.workflow_states.iter().any(|s| s.name == name) {
                let position = store
                    .workflow_states
                    .iter()
                    .filter(|s| s.group == group)
                    .map(|s| s.position)
                    .max()
                    .map(|p| p + 1)
                    .unwrap_or(0);
                let colour = rgb.unwrap_or_else(|| group_rgb(group));
                store.workflow_states.push(model::WorkflowState {
                    name,
                    group,
                    rgb: colour,
                    position,
                    default: false,
                });
            }
        }
        Command::UpdateWorkflowState { name, patch } => {
            let Some(at) = store.workflow_states.iter().position(|s| s.name == name) else {
                return;
            };
            if let Some(rgb) = patch.rgb {
                store.workflow_states[at].rgb = rgb;
            }
            if let Some(group) = patch.group {
                store.workflow_states[at].group = group;
            }
            if let Some(position) = patch.position {
                store.workflow_states[at].position = position;
            }
            if let Some(default) = patch.default {
                if default {
                    for s in store.workflow_states.iter_mut() {
                        s.default = false;
                    }
                    store.workflow_states[at].default = true;
                } else {
                    store.workflow_states[at].default = false;
                }
            }
            if let Some(next) = patch.name {
                let next = next.trim().to_string();
                let taken = store
                    .workflow_states
                    .iter()
                    .any(|s| s.name == next && s.name != name);
                if !next.is_empty() && !taken {
                    store.workflow_states[at].name = next.clone();
                    // Issues, saved-view filters and reminders follow the name.
                    for issue in &mut store.issues {
                        if issue.status == name {
                            issue.status = next.clone();
                        }
                    }
                    for view in &mut store.views {
                        for st in view.filter_status.iter_mut() {
                            if *st == name {
                                *st = next.clone();
                            }
                        }
                    }
                }
            }
            store
                .workflow_states
                .sort_by_key(|s| (s.position, s.name.clone()));
        }
        Command::DeleteWorkflowState { name } => {
            let Some(at) = store.workflow_states.iter().position(|s| s.name == name) else {
                return;
            };
            let group = store.workflow_states[at].group;
            let was_default = store.workflow_states[at].default;
            // A group keeps at least one state, and the default cannot be the
            // one being removed unless another state takes over.
            let remaining: Vec<String> = store
                .workflow_states
                .iter()
                .filter(|s| s.group == group && s.name != name)
                .map(|s| s.name.clone())
                .collect();
            let Some(fallback) = remaining.first().cloned() else {
                return;
            };
            store.workflow_states.remove(at);
            for issue in &mut store.issues {
                if issue.status == name {
                    issue.status = fallback.clone();
                }
            }
            for view in &mut store.views {
                for st in view.filter_status.iter_mut() {
                    if *st == name {
                        *st = fallback.clone();
                    }
                }
            }
            if was_default {
                if let Some(default) = store
                    .workflow_states
                    .iter_mut()
                    .find(|s| s.name == fallback)
                {
                    default.default = true;
                }
            }
        }
        Command::UpdateFeatures {
            initiatives_enabled,
            initiative_update_schedule,
            cycle_weeks,
        } => {
            if let Some(v) = cycle_weeks {
                store.cycle_weeks = v.min(8);
            }
            if let Some(v) = initiatives_enabled {
                store.initiatives_enabled = v;
            }
            if let Some(v) = initiative_update_schedule {
                let v = v.trim();
                if !v.is_empty() {
                    store.initiative_update_schedule = v.to_string();
                }
            }
        }
        Command::SetSetupDone { id, done } => {
            store.setup_done.retain(|s| s != &id);
            if done {
                store.setup_done.push(id);
            }
        }
        Command::CreateView { name, mut view } => {
            view.name = name;
            store.add_view(view);
        }
        Command::DeleteView { name } => {
            store.remove_view(&name);
            ui.default_view.retain(|_, v| v != &name);
            ui.filters.remove(&format!("view:{name}"));
        }
        Command::RenameView { name, new_name } => {
            let new_name = new_name.trim().to_string();
            if !new_name.is_empty() && !store.views.iter().any(|v| v.name == new_name) {
                if let Some(v) = store.views.iter_mut().find(|v| v.name == name) {
                    v.name = new_name.clone();
                }
                for p in store.favourite_views.iter_mut() {
                    if p == &name {
                        *p = new_name.clone();
                    }
                }
                for v in ui.default_view.values_mut() {
                    if v == &name {
                        *v = new_name.clone();
                    }
                }
                if let Some(filter) = ui.filters.remove(&format!("view:{name}")) {
                    ui.filters.insert(format!("view:{new_name}"), filter);
                }
            }
        }
        Command::UpdateView { name, view } => {
            store.update_view(&name, view);
        }
        Command::DuplicateView { name, new_name } => {
            store.duplicate_view(&name, &new_name);
        }
        Command::SetProjectFavourite { name, favourite } => {
            store.favourite_projects.retain(|p| p != &name);
            if favourite {
                store.favourite_projects.push(name);
            }
        }
        Command::SetViewFavourite { name, favourite } => {
            store.favourite_views.retain(|v| v != &name);
            if favourite {
                store.favourite_views.push(name);
            }
        }
        Command::CreateCycle { name, start, end } => {
            store.add_cycle(&name, start, end);
        }
        Command::UpdateCycle { name, patch } => {
            let rename = patch
                .name
                .map(|r| r.trim().to_string())
                .filter(|r| !r.is_empty() && *r != name)
                .filter(|r| !store.cycles.iter().any(|c| c.name == *r));
            let Some(c) = store.cycles.iter_mut().find(|c| c.name == name) else {
                return;
            };
            if let Some(start) = patch.start {
                c.start = start;
            }
            if let Some(end) = patch.end {
                c.end = end;
            }
            if let Some(closed) = patch.closed {
                c.closed = closed;
            }
            if let Some(rename) = rename {
                // The issues in the cycle follow the new name.
                for issue in &mut store.issues {
                    if issue.cycle.as_deref() == Some(name.as_str()) {
                        issue.cycle = Some(rename.clone());
                    }
                }
                c.name = rename;
            }
        }
        Command::CloseCycle { name, closed } => {
            if let Some(c) = store.cycles.iter_mut().find(|c| c.name == name) {
                c.closed = closed;
            }
        }
        Command::DeleteCycle { name } => {
            store.remove_cycle(&name);
        }
        Command::SetReminder { number, day } => {
            if let Some(i) = store.issue_index(number) {
                store.issues[i].remind = day;
                store.issues[i].updated = today;
            }
        }
        Command::SetNotificationRead { id } => {
            if let Some(n) = store.notifications.iter_mut().find(|n| n.id == id) {
                n.read = true;
            }
        }
        Command::SnoozeNotification { id, until } => {
            if let Some(n) = store.notifications.iter_mut().find(|n| n.id == id) {
                n.snoozed_until = until;
            }
        }
        Command::ArchiveNotification { id, archived } => {
            if let Some(n) = store.notifications.iter_mut().find(|n| n.id == id) {
                n.archived = archived;
            }
        }
        Command::ArchiveReadNotifications => {
            for n in store.notifications.iter_mut() {
                if (n.to.is_empty() || n.to == me) && n.read {
                    n.archived = true;
                }
            }
        }
        Command::EditComment {
            number,
            index,
            body,
        } => {
            if let Some(i) = store.issue_index(number) {
                if let Some(comment) = store.issues[i].comments.get_mut(index as usize) {
                    // Only the author may rewrite their own comment.
                    if comment.author == me {
                        comment.body = body;
                        store.issues[i].updated = today;
                    }
                }
            }
        }
        Command::DeleteComment { number, index } => {
            if let Some(i) = store.issue_index(number) {
                let own = store.issues[i]
                    .comments
                    .get(index as usize)
                    .is_some_and(|c| c.author == me);
                if own {
                    store.issues[i].comments.remove(index as usize);
                    store.issues[i].updated = today;
                }
            }
        }
        Command::ToggleReaction {
            number,
            index,
            emoji,
        } => {
            let emoji = emoji.trim().to_string();
            if emoji.is_empty() {
                return;
            }
            if let Some(i) = store.issue_index(number) {
                if let Some(comment) = store.issues[i].comments.get_mut(index as usize) {
                    match comment.reactions.iter_mut().find(|r| r.emoji == emoji) {
                        Some(reaction) => {
                            if let Some(at) = reaction.people.iter().position(|p| p == &me) {
                                reaction.people.remove(at);
                            } else {
                                reaction.people.push(me.clone());
                            }
                        }
                        None => comment.reactions.push(model::Reaction {
                            emoji,
                            people: vec![me.clone()],
                        }),
                    }
                    // An emoji nobody picked any more is dropped.
                    comment.reactions.retain(|r| !r.people.is_empty());
                }
            }
        }
        Command::MarkNotificationsRead => {
            for n in store.notifications.iter_mut() {
                if n.to.is_empty() || n.to == me {
                    n.read = true;
                }
            }
            store.inbox_seen = today;
        }
        Command::SetUi { patch } => {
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
            if let Some(v) = patch.sidebar_hidden {
                ui.sidebar_hidden = v;
            }
            if let Some(v) = patch.inbox_filter {
                ui.inbox_filter = v;
            }
            if let Some(v) = patch.split_tab {
                ui.split_tab = v;
            }
            if let Some(display) = patch.display {
                ui.display = display;
            }
            if let Some(defaults) = patch.display_defaults {
                ui.display_defaults = defaults;
            }
            if let Some(filters) = patch.filters {
                ui.filters = filters;
            }
            if let Some(defaults) = patch.default_view {
                ui.default_view = defaults;
            }
        }
    }
}

/// The workspace the app is working in, and the folder it is kept in. A
/// workspace with no folder is the sample one used for a picture run: nothing
/// done to it is ever written.
pub struct Workspace {
    pub store: Store,
    pub ui: UiState,
    dir: Option<PathBuf>,
}

impl Workspace {
    /// Opens the workspace kept in `dir`, falling back to the sample one when
    /// there is no folder, no file, or a file that can no longer be read.
    pub fn open(dir: Option<PathBuf>) -> Self {
        // Without a folder the app would throw every edit away, so fall back to
        // a temporary one: picture mode is the only workspace with no folder.
        let dir = dir
            .or_else(model::workspace_dir)
            .unwrap_or_else(|| std::env::temp_dir().join("Hoopoe Workspace"));
        let loaded = model::load_from(&dir);
        // The store the window can actually open: an earlier version's file
        // has no teams, and a damaged one does not parse at all.
        let loaded_ok = loaded.as_ref().is_some_and(|s| !s.teams.is_empty());
        let mut store = match loaded {
            Some(legacy) if !loaded_ok => {
                model::archive_legacy_in(&dir, &legacy);
                Store::seed()
            }
            Some(store) => store,
            None => {
                model::archive_damaged(&dir);
                Store::seed()
            }
        };
        normalise(&mut store);
        let ui = match (loaded_ok, load_ui_from(&dir)) {
            // The person's own workspace, opening where they left it.
            (true, Some(ui)) => ui,
            // Their workspace, saved before the window state was: open it on
            // its own team rather than on the sample's.
            (true, None) => UiState::for_store(&store),
            // The sample workspace replaces what was there, so it opens the
            // way the sample opens rather than on a tab that no longer exists.
            (false, _) => seed_ui(&store),
        };
        let mut ui = ui;
        // A window state that names no tab, or an active tab past the end of
        // the list, would open a blank window with no way back.
        if ui.tabs.is_empty() {
            ui.tabs = UiState::for_store(&store).tabs;
        }
        ui.active = ui.active.min(ui.tabs.len() - 1);
        Workspace {
            store,
            ui,
            dir: Some(dir),
        }
    }

    /// The sample workspace on its own, so a picture run can draw it without
    /// reading or writing the person's own issues.
    pub fn picture() -> Self {
        let mut store = Store::seed();
        normalise(&mut store);
        let ui = seed_ui(&store);
        Workspace {
            store,
            ui,
            dir: None,
        }
    }

    /// The folder this workspace is kept in; none for a picture run.
    pub fn dir(&self) -> Option<&Path> {
        self.dir.as_deref()
    }

    pub fn apply(&mut self, command: Command) {
        apply(&mut self.store, &mut self.ui, command);
    }

    /// Reads the store from disk again, so a change written by another process
    /// (the MCP server) is kept instead of being overwritten by this save. The
    /// window state is left alone. A file that cannot be read leaves the
    /// workspace as it is.
    pub fn reload_store(&mut self) -> bool {
        let Some(dir) = self.dir.as_deref() else {
            return false;
        };
        let Some(store) = model::load_from(dir) else {
            return false;
        };
        if store.teams.is_empty() {
            return false;
        }
        self.store = store;
        normalise(&mut self.store);
        true
    }

    /// Writes the workspace and the window state, when there is a folder to
    /// write them to. A failure is reported, because the mutation it followed
    /// has not really been kept until it lands.
    pub fn save(&self) -> std::io::Result<()> {
        let Some(dir) = self.dir.as_deref() else {
            return Ok(());
        };
        model::save_to(dir, &self.store)?;
        save_ui_to(dir, &self.ui)
    }

    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            store: self.store.clone(),
            ui: self.ui.clone(),
        }
    }
}

/// A workspace written before `status_since` existed has zeros; fall back to
/// the last change so "time in status" measures something real. Numbering
/// that fell behind the issues would hand out a number already taken.
/// A reminder that has come due becomes one inbox notification, then clears so
/// it does not fire again. Runs when the workspace opens, which is the only
/// clock a local app has.
fn fire_due_reminders(store: &mut Store) {
    let today = model::today_days();
    let me = store.me.clone();
    for issue in store.issues.iter_mut() {
        let Some(due) = issue.remind else { continue };
        if issue.deleted || due > today {
            continue;
        }
        issue.remind = None;
        let id = store.notifications.iter().map(|n| n.id).max().unwrap_or(0) + 1;
        store.notifications.push(model::Notification {
            id,
            kind: model::NotificationKind::Reminder,
            issue: issue.number,
            actor: me.clone(),
            body: "Reminder".into(),
            day: today,
            to: me.clone(),
            read: false,
            archived: false,

            snoozed_until: None,
        });
    }
}

fn group_rgb(group: model::StatusGroup) -> (u8, u8, u8) {
    match group {
        model::StatusGroup::Backlog => (120, 122, 128),
        model::StatusGroup::Unstarted => (150, 152, 158),
        model::StatusGroup::Started => (240, 186, 64),
        model::StatusGroup::Completed => (120, 110, 235),
        model::StatusGroup::Canceled => (110, 112, 118),
    }
}

/// Ensures the workspace has workflow states and that every issue names one.
/// A file written before states were data maps each built-in status onto its
/// name; anything unknown falls back to the default state.
fn seed_workflow_states(store: &mut Store) {
    if store.workflow_states.is_empty() {
        store.workflow_states = model::WorkflowState::defaults();
    }
    if !store.workflow_states.iter().any(|s| s.default) {
        if let Some(first) = store.workflow_states.first_mut() {
            first.default = true;
        }
    }
    let known: Vec<String> = store
        .workflow_states
        .iter()
        .map(|s| s.name.clone())
        .collect();
    let fallback = store
        .workflow_states
        .iter()
        .find(|s| s.default)
        .map(|s| s.name.clone())
        .or_else(|| known.first().cloned())
        .unwrap_or_else(|| "Todo".into());
    for issue in store.issues.iter_mut() {
        if !known.contains(&issue.status) {
            issue.status = fallback.clone();
        }
    }
}

/// Runs the load-time passes (due reminders, id counters, migration). Opening
/// a workspace calls it; exposing it lets tests fire reminders without a file.
pub fn normalise_store(store: &mut Store) {
    normalise(store);
}

fn normalise(store: &mut Store) {
    fire_due_reminders(store);
    seed_workflow_states(store);
    for issue in store.issues.iter_mut() {
        if issue.status_since == 0 {
            issue.status_since = issue.updated;
        }
    }
    let highest = store.issues.iter().map(|i| i.number).max().unwrap_or(0);
    store.next_number = store.next_number.max(highest + 1);
    let highest_doc = store.documents.iter().map(|d| d.id).max().unwrap_or(0);
    store.next_document = store.next_document.max(highest_doc + 1);
    let highest_draft = store.drafts.iter().map(|d| d.id).max().unwrap_or(0);
    store.next_draft = store.next_draft.max(highest_draft + 1);
    let highest_template = store.templates.iter().map(|t| t.id).max().unwrap_or(0);
    store.next_template = store.next_template.max(highest_template + 1);
    store.migrate();
}

/// The window state the sample workspace ships with, so a first run opens
/// exactly where the reference capture was taken.
fn seed_ui(store: &Store) -> UiState {
    model::seed_ui()
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_else(|| UiState::for_store(store))
}

fn ui_file(dir: &Path) -> PathBuf {
    dir.join("ui.json")
}

pub fn load_ui_from(dir: &Path) -> Option<UiState> {
    let text = std::fs::read_to_string(ui_file(dir)).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn save_ui_to(dir: &Path, ui: &UiState) -> std::io::Result<()> {
    let text = serde_json::to_string(ui).map_err(std::io::Error::other)?;
    model::write_atomic(&ui_file(dir), &text)
}
