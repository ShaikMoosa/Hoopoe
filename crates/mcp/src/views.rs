//! The tool arguments and results. Arguments carry the names a person would
//! type; results are flat JSON an agent can read without knowing the store's
//! internal enums.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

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
    /// New lead. Use clear to remove one.
    #[serde(default)]
    pub lead: Option<String>,
    /// Start date as YYYY-MM-DD. Use clear to remove it.
    #[serde(default)]
    pub start: Option<String>,
    /// Target date as YYYY-MM-DD. Use clear to remove it.
    #[serde(default)]
    pub target: Option<String>,
    /// Project status name from Settings, e.g. In Progress.
    #[serde(default)]
    pub status: Option<String>,
    /// Health: On track, At risk or Off track. Use clear to remove it.
    #[serde(default)]
    pub health: Option<String>,
    /// Priority name.
    #[serde(default)]
    pub priority: Option<String>,
    /// The full set of member names.
    #[serde(default)]
    pub members: Option<Vec<String>>,
    /// Whether the project is archived.
    #[serde(default)]
    pub archived: Option<bool>,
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

// ---------- results ----------

#[derive(Serialize, Debug)]
pub struct TeamView {
    pub name: String,
    pub key: String,
    pub issues: usize,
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
    pub author: String,
    pub body: String,
    pub day: String,
    pub attachment: Option<String>,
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
