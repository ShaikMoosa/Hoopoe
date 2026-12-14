//! The tool arguments and results. Arguments carry the names a person would
//! type; results are flat JSON an agent can read without knowing the store's
//! internal enums.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// An argument that was left out and one sent as `null` both deserialize to
/// `None` by default; this tells them apart, so an explicit `null` can clear a
/// field while an omitted one leaves it alone.
fn some_or_null<'de, D, T>(d: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(d).map(Some)
}

// ---------- arguments ----------

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListIssuesArgs {
    /// Team name or key, e.g. Design or DSN. Omit for every team.
    #[serde(default)]
    pub team: Option<String>,
    /// Project name or key. Omit for every project.
    #[serde(default)]
    pub project: Option<String>,
    /// Status name, e.g. Todo, In Progress or Done.
    #[serde(default)]
    pub status: Option<String>,
    /// Priority name: Urgent, High, Medium, Low or No priority.
    #[serde(default)]
    pub priority: Option<String>,
    /// Member name, initials or handle. "me" is the current person.
    #[serde(default)]
    pub assignee: Option<String>,
    /// Label name.
    #[serde(default)]
    pub label: Option<String>,
    /// Cycle name.
    #[serde(default)]
    pub cycle: Option<String>,
    /// Text to look for in the title and description.
    #[serde(default)]
    pub query: Option<String>,
    /// Include deleted issues. Off by default.
    #[serde(default)]
    pub include_deleted: Option<bool>,
    /// Only issues waiting in triage (true), or only issues that are not
    /// (false). Omit for all.
    #[serde(default)]
    pub triage: Option<bool>,
    /// Most issues to return. 50 by default, at most 500.
    #[serde(default)]
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct GetIssueArgs {
    /// Issue key such as DSN-2.
    pub key: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListCommentsArgs {
    /// Issue key such as DSN-2.
    pub key: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct GetProjectArgs {
    /// Project name or key.
    pub name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct GetDocumentArgs {
    /// Document id.
    #[serde(default)]
    pub id: Option<u32>,
    /// Document title, when the id is not known.
    #[serde(default)]
    pub title: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct SearchArgs {
    /// Text to look for in issues, projects and documents.
    pub query: String,
    /// Most results per kind. 10 by default, at most 50.
    #[serde(default)]
    pub limit: Option<u32>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateIssueArgs {
    /// Issue title.
    pub title: String,
    /// Issue description, as Markdown.
    #[serde(default)]
    pub description: Option<String>,
    /// Project name or key.
    pub project: String,
    /// Team name or key.
    pub team: String,
    /// Status name. Todo by default.
    #[serde(default)]
    pub status: Option<String>,
    /// Priority name: Urgent, High, Medium, Low or No priority.
    #[serde(default)]
    pub priority: Option<String>,
    /// Label names, all of which must exist.
    #[serde(default)]
    pub labels: Option<Vec<String>>,
    /// Member name, initials or handle. "me" is the current person.
    #[serde(default)]
    pub assignee: Option<String>,
    /// Parent issue key, to file this as a sub-issue.
    #[serde(default)]
    pub parent: Option<String>,
    /// Send the issue to triage instead of the normal list.
    #[serde(default)]
    pub triage: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateIssueArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// New title.
    #[serde(default)]
    pub title: Option<String>,
    /// New description, as Markdown.
    #[serde(default)]
    pub description: Option<String>,
    /// New status name.
    #[serde(default)]
    pub status: Option<String>,
    /// New priority name.
    #[serde(default)]
    pub priority: Option<String>,
    /// New assignee. Use clear instead to remove one.
    #[serde(default)]
    pub assignee: Option<String>,
    /// The full set of labels. Use clear to remove them all.
    #[serde(default)]
    pub labels: Option<Vec<String>>,
    /// Move the issue to this project (name or key).
    #[serde(default)]
    pub project: Option<String>,
    /// Move the issue to this team (name or key).
    #[serde(default)]
    pub team: Option<String>,
    /// Due date as YYYY-MM-DD. Use clear to remove it.
    #[serde(default)]
    pub due: Option<String>,
    /// Estimate in points: 1, 2, 3, 5 or 8. Use clear to remove it.
    #[serde(default)]
    pub estimate: Option<u8>,
    /// Parent issue key. Use clear to remove it.
    #[serde(default)]
    pub parent: Option<String>,
    /// Cycle name. Use clear to remove it.
    #[serde(default)]
    pub cycle: Option<String>,
    /// Milestone name in the issue's project. Use clear to remove it.
    #[serde(default)]
    pub milestone: Option<String>,
    /// Whether the issue waits in triage. Accept an issue with false plus a
    /// status, decline it with false plus Canceled, or send it back with true.
    #[serde(default)]
    pub triage: Option<bool>,
    /// Set a reminder for this day (YYYY-MM-DD); it becomes one inbox
    /// notification when the app next opens on or after it. Use clear to remove.
    #[serde(default)]
    pub remind: Option<String>,
    /// Fields to empty: assignee, due, estimate, labels, parent, cycle or milestone.
    #[serde(default)]
    pub clear: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct AddCommentArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// Comment body, as Markdown.
    pub body: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateProjectArgs {
    /// Project name.
    pub name: String,
    /// Short uppercase key, e.g. DUM. Generated from the name when empty.
    #[serde(default)]
    pub key: Option<String>,
    /// Team name or key.
    pub team: String,
    /// What the project is for.
    #[serde(default)]
    pub description: Option<String>,
    /// Member name, initials or handle. "me" is the current person.
    #[serde(default)]
    pub lead: Option<String>,
    /// Start date as YYYY-MM-DD.
    #[serde(default)]
    pub start: Option<String>,
    /// Target date as YYYY-MM-DD.
    #[serde(default)]
    pub target: Option<String>,
    /// Project label names, all of which must exist.
    #[serde(default)]
    pub labels: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateProjectArgs {
    /// Current project name or key.
    pub name: String,
    /// New name.
    #[serde(default)]
    pub rename: Option<String>,
    /// New description.
    #[serde(default)]
    pub description: Option<String>,
    /// New lead. Null or clear removes one.
    #[serde(default, deserialize_with = "some_or_null")]
    pub lead: Option<Option<String>>,
    /// Start date as YYYY-MM-DD. Null or clear removes it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub start: Option<Option<String>>,
    /// Target date as YYYY-MM-DD. Null or clear removes it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub target: Option<Option<String>>,
    /// Project status name from Settings, e.g. In Progress.
    #[serde(default)]
    pub status: Option<String>,
    /// Health: On track, At risk or Off track. Null or clear removes it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub health: Option<Option<String>>,
    /// Priority name.
    #[serde(default)]
    pub priority: Option<String>,
    /// The full set of member names.
    #[serde(default)]
    pub members: Option<Vec<String>>,
    /// Whether the project is archived.
    #[serde(default)]
    pub archived: Option<bool>,
    /// The full set of project labels.
    #[serde(default)]
    pub labels: Option<Vec<String>>,
    /// Fields to empty: lead, start, target or health.
    #[serde(default)]
    pub clear: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteIssueArgs {
    /// Issue key such as DSN-2.
    pub key: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RestoreIssueArgs {
    /// Issue key such as DSN-2.
    pub key: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteProjectArgs {
    /// Project name or key.
    pub name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateCycleArgs {
    /// Cycle name, e.g. Sprint 12.
    pub name: String,
    /// First day as YYYY-MM-DD.
    pub start: String,
    /// Last day as YYYY-MM-DD.
    pub end: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateCycleArgs {
    /// Current cycle name.
    pub name: String,
    /// New name. The issues in the cycle follow it.
    #[serde(default)]
    pub rename: Option<String>,
    /// New first day as YYYY-MM-DD.
    #[serde(default)]
    pub start: Option<String>,
    /// New last day as YYYY-MM-DD.
    #[serde(default)]
    pub end: Option<String>,
    /// Whether the cycle is closed.
    #[serde(default)]
    pub closed: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteCycleArgs {
    /// Cycle name.
    pub name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateDocumentArgs {
    /// Document title.
    pub title: String,
    /// Document body, as Markdown.
    #[serde(default)]
    pub body: Option<String>,
    /// Team name or key the document belongs to. Omit for none.
    #[serde(default)]
    pub team: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateDocumentArgs {
    /// Document id.
    pub id: u32,
    /// New title.
    #[serde(default)]
    pub title: Option<String>,
    /// New body, as Markdown.
    #[serde(default)]
    pub body: Option<String>,
    /// Whether the document is pinned.
    #[serde(default)]
    pub pinned: Option<bool>,
    /// Team name or key. Null or clear removes it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub team: Option<Option<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteDocumentArgs {
    /// Document id.
    pub id: u32,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct LinkDocumentArgs {
    /// Document id.
    pub document: u32,
    /// Issue key such as DSN-2.
    pub key: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateMilestoneArgs {
    /// Project name or key.
    pub project: String,
    /// Milestone name.
    pub name: String,
    /// Target date as YYYY-MM-DD. Omit for none.
    #[serde(default)]
    pub target: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateMilestoneArgs {
    /// Project name or key.
    pub project: String,
    /// Current milestone name.
    pub name: String,
    /// New target date as YYYY-MM-DD. Null clears it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub target: Option<Option<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteMilestoneArgs {
    /// Project name or key.
    pub project: String,
    /// Milestone name.
    pub name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct AddProjectUpdateArgs {
    /// Project name or key.
    pub project: String,
    /// The update body, as Markdown.
    pub body: String,
    /// What the update was made through, when not this app.
    #[serde(default)]
    pub via: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct AddProjectResourceArgs {
    /// Project name or key.
    pub project: String,
    /// What the resource is called.
    pub label: String,
    /// Where it points.
    #[serde(default)]
    pub url: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RemoveProjectResourceArgs {
    /// Project name or key.
    pub project: String,
    /// The resource's label.
    pub label: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct IssueRelationArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// Relation kind: blocks, blocked_by, related or duplicate_of. A duplicate
    /// is also moved to the Duplicate status.
    pub kind: String,
    /// The other issue's key.
    pub other: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct AddIssueLinkArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// What the link is called.
    pub label: String,
    /// Where it points.
    pub url: String,
    /// Link kind: pull_request, url or document. url by default.
    #[serde(default)]
    pub kind: Option<String>,
    /// For a pull request: open, merged or closed. A merged pull request also
    /// moves the issue to Done.
    #[serde(default)]
    pub state: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RemoveIssueLinkArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// The link's label.
    pub label: String,
}

// ---------- results ----------

#[derive(Serialize, Debug)]
pub struct TeamView {
    pub name: String,
    pub key: String,
    pub issues: usize,
    pub estimate_scale: String,
}

/// Lists are returned inside an object because MCP's structured content must
/// be an object, not a bare array.
#[derive(Serialize, Debug)]
pub struct TeamsView {
    pub teams: Vec<TeamView>,
}

#[derive(Serialize, Debug)]
pub struct IssuesView {
    pub issues: Vec<IssueSummary>,
}

#[derive(Serialize, Debug)]
pub struct CommentsView {
    pub comments: Vec<CommentView>,
}

#[derive(Serialize, Debug)]
pub struct ProjectsView {
    pub projects: Vec<ProjectView>,
}

#[derive(Serialize, Debug)]
pub struct CyclesView {
    pub cycles: Vec<CycleView>,
}

#[derive(Serialize, Debug)]
pub struct DocumentsView {
    pub documents: Vec<DocumentSummary>,
}

#[derive(Serialize, Debug)]
pub struct Counts {
    pub teams: usize,
    pub projects: usize,
    pub issues: usize,
    pub documents: usize,
    pub cycles: usize,
}

#[derive(Serialize, Debug)]
pub struct WorkspaceView {
    pub workspace: String,
    pub description: String,
    pub me: String,
    pub counts: Counts,
    pub teams: Vec<TeamView>,
}

#[derive(Serialize, Debug)]
pub struct IssueSummary {
    pub key: String,
    pub number: u32,
    pub title: String,
    pub description: String,
    pub status: String,
    pub priority: String,
    pub team: String,
    pub project: String,
    pub assignee: Option<String>,
    pub labels: Vec<String>,
    pub parent: Option<String>,
    pub cycle: Option<String>,
    pub milestone: Option<String>,
    pub remind: Option<String>,
    pub due: Option<String>,
    pub estimate: Option<u8>,
    pub created: String,
    pub updated: String,
    pub deleted: bool,
    pub triage: bool,
    pub comment_count: usize,
}

#[derive(Serialize, Debug)]
pub struct LinkView {
    pub kind: String,
    pub label: String,
    pub url: String,
    pub state: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct RelationView {
    pub kind: String,
    pub issue: String,
}

#[derive(Serialize, Debug)]
pub struct CommentView {
    /// Position in the issue's comment list, oldest first; used to edit or
    /// delete the comment.
    pub index: usize,
    pub author: String,
    pub body: String,
    pub day: String,
    pub attachment: Option<String>,
    pub reactions: Vec<ReactionView>,
}

#[derive(Serialize, Debug)]
pub struct ReactionView {
    pub emoji: String,
    pub people: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ToggleReactionArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// Comment position from list_comments, oldest first starting at 0.
    pub index: u32,
    /// The emoji to toggle, e.g. 👍.
    pub emoji: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct EditCommentArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// Comment position from list_comments, oldest first starting at 0.
    pub index: u32,
    /// New comment body, as Markdown.
    pub body: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteCommentArgs {
    /// Issue key such as DSN-2.
    pub key: String,
    /// Comment position from list_comments, oldest first starting at 0.
    pub index: u32,
}

#[derive(Serialize, Debug)]
pub struct IssueDetail {
    #[serde(flatten)]
    pub summary: IssueSummary,
    pub creator: String,
    pub subscribers: Vec<String>,
    pub links: Vec<LinkView>,
    pub relations: Vec<RelationView>,
    pub comments: Vec<CommentView>,
}

#[derive(Serialize, Debug)]
pub struct ProjectView {
    pub name: String,
    pub key: String,
    pub description: String,
    pub status: String,
    pub health: Option<String>,
    pub priority: String,
    pub lead: Option<String>,
    pub team: String,
    pub start: Option<String>,
    pub target: Option<String>,
    pub issues: usize,
    pub completed: usize,
    pub archived: bool,
    pub labels: Vec<String>,
}

#[derive(Serialize, Debug)]
pub struct MilestoneView {
    pub name: String,
    pub target: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct ResourceView {
    pub label: String,
    pub url: String,
}

#[derive(Serialize, Debug)]
pub struct UpdateView {
    pub author: String,
    pub body: String,
    pub day: String,
    pub via: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct ProjectDetail {
    #[serde(flatten)]
    pub view: ProjectView,
    pub members: Vec<String>,
    pub milestones: Vec<MilestoneView>,
    pub resources: Vec<ResourceView>,
    pub updates: Vec<UpdateView>,
}

#[derive(Serialize, Debug)]
pub struct CycleView {
    pub name: String,
    pub start: String,
    pub end: String,
    pub closed: bool,
    pub state: String,
    pub issues: usize,
}

#[derive(Serialize, Debug)]
pub struct LabelView {
    pub name: String,
    pub rgb: Vec<u8>,
}

#[derive(Serialize, Debug)]
pub struct LabelsView {
    pub labels: Vec<LabelView>,
}

#[derive(Serialize, Debug)]
pub struct InitiativeView {
    pub name: String,
    pub description: String,
    pub owner: Option<String>,
    pub status: String,
    pub target: Option<String>,
    pub projects: Vec<String>,
    pub issues: usize,
    pub completed: usize,
    pub updates: Vec<UpdateView>,
}

#[derive(Serialize, Debug)]
pub struct InitiativesView {
    pub initiatives: Vec<InitiativeView>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateInitiativeArgs {
    /// Initiative name.
    pub name: String,
    /// What outcome it is for.
    #[serde(default)]
    pub description: Option<String>,
    /// Member name, initials or handle. "me" is the current person.
    #[serde(default)]
    pub owner: Option<String>,
    /// Target date as YYYY-MM-DD.
    #[serde(default)]
    pub target: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateInitiativeArgs {
    /// Current initiative name.
    pub name: String,
    /// New name. Its projects follow it.
    #[serde(default)]
    pub rename: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    /// New owner. Null or clear removes it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub owner: Option<Option<String>>,
    /// New status.
    #[serde(default)]
    pub status: Option<String>,
    /// Target date as YYYY-MM-DD. Null clears it.
    #[serde(default, deserialize_with = "some_or_null")]
    pub target: Option<Option<String>>,
    /// Fields to empty: owner or target.
    #[serde(default)]
    pub clear: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct InitiativeNameArgs {
    /// Initiative name.
    pub initiative: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct InitiativeProjectArgs {
    /// Initiative name.
    pub initiative: String,
    /// Project name or key.
    pub project: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct InitiativeUpdateArgs {
    /// Initiative name.
    pub initiative: String,
    /// The update body, as Markdown.
    pub body: String,
}

#[derive(Serialize, Debug)]
pub struct DeletedInitiative {
    pub name: String,
}

#[derive(Serialize, Debug)]
pub struct WorkflowStateView {
    pub name: String,
    pub group: String,
    pub rgb: Vec<u8>,
    pub position: u32,
    pub default: bool,
}

#[derive(Serialize, Debug)]
pub struct WorkflowStatesView {
    pub workflow_states: Vec<WorkflowStateView>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct AddWorkflowStateArgs {
    /// State name, e.g. QA.
    pub name: String,
    /// Group: backlog, unstarted, started, completed or canceled.
    pub group: String,
    /// Optional colour as RGB bytes.
    #[serde(default)]
    pub rgb: Option<Vec<u8>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateWorkflowStateArgs {
    /// Current state name.
    pub name: String,
    /// New name. Issues, saved views and the default flag follow it.
    #[serde(default)]
    pub rename: Option<String>,
    /// New group.
    #[serde(default)]
    pub group: Option<String>,
    /// New colour as RGB bytes.
    #[serde(default)]
    pub rgb: Option<Vec<u8>>,
    /// New board position.
    #[serde(default)]
    pub position: Option<u32>,
    /// Make this the state a new issue starts in.
    #[serde(default)]
    pub default: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteWorkflowStateArgs {
    /// State name.
    pub name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct SaveProjectLabelArgs {
    /// Label name.
    pub name: String,
    /// Optional colour as RGB bytes.
    #[serde(default)]
    pub rgb: Option<Vec<u8>>,
}

#[derive(Serialize, Debug)]
pub struct DocumentSummary {
    pub id: u32,
    pub title: String,
    pub author: String,
    pub created: String,
    pub updated: String,
    pub pinned: bool,
    pub team: Option<String>,
    pub issues: Vec<String>,
}

#[derive(Serialize, Debug)]
pub struct DocumentDetail {
    #[serde(flatten)]
    pub summary: DocumentSummary,
    pub body: String,
}

#[derive(Serialize, Debug)]
pub struct SearchResult {
    pub issues: Vec<IssueSummary>,
    pub projects: Vec<ProjectView>,
    pub documents: Vec<DocumentSummary>,
}

#[derive(Serialize, Debug)]
pub struct DeletedProject {
    pub name: String,
    /// The project its issues were moved to.
    pub issues_moved_to: String,
    pub issues_moved: usize,
}

#[derive(Serialize, Debug)]
pub struct DeletedIssue {
    pub key: String,
    /// How many issues went to the trash: the issue and its sub-issues.
    pub issues_deleted: usize,
}

#[derive(Serialize, Debug)]
pub struct DeletedCycle {
    pub name: String,
    /// How many issues were taken out of the cycle.
    pub issues_cleared: usize,
}

#[derive(Serialize, Debug)]
pub struct DeletedDocument {
    pub id: u32,
}

#[derive(Serialize, Debug)]
pub struct DeletedMilestone {
    pub project: String,
    pub name: String,
}
