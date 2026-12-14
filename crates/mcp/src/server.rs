//! The MCP tools. Each one opens the workspace, answers from it, and for a
//! write, applies a core command and saves the store. The folder lock is held
//! across the whole read-modify-write, so the app and the server take turns.

use crate::util::{
    cycle_view, document_detail, document_summary, issue_detail, issue_key, issue_summary,
    parse_day, parse_health, parse_priority, parse_status, project_detail, project_view,
    resolve_cycle, resolve_issue, resolve_member, resolve_project, resolve_team,
};
use crate::views::*;
use hoopoe::commands::{Command, IssuePatch, ProjectPatch, Workspace};
use hoopoe::model::{self, Issue, Priority, Status, Store};
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock, ErrorData};
use rmcp::{tool, tool_handler, tool_router, ServerHandler};
use std::path::PathBuf;

#[derive(Clone)]
pub struct HoopoeServer {
    dir: PathBuf,
}

fn normalise(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn ok<T: serde::Serialize>(value: T) -> Result<CallToolResult, ErrorData> {
    let value =
        serde_json::to_value(value).map_err(|e| ErrorData::internal_error(e.to_string(), None))?;
    Ok(CallToolResult::structured(value))
}

fn run<T: serde::Serialize>(result: Result<T, String>) -> Result<CallToolResult, ErrorData> {
    match result {
        Ok(value) => ok(value),
        Err(message) => Ok(CallToolResult::error(vec![ContentBlock::text(message)])),
    }
}

fn label_names(store: &Store, labels: Vec<String>) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    for label in labels {
        let found = store
            .labels
            .iter()
            .find(|l| l.name == label)
            .ok_or_else(|| {
                format!(
                    "Unknown label '{label}'. Labels: {}.",
                    store
                        .labels
                        .iter()
                        .map(|l| l.name.as_str())
                        .collect::<Vec<_>>()
                        .join(", ")
                )
            })?;
        names.push(found.name.clone());
    }
    Ok(names)
}

/// The issue a patch would put under itself, if any: walking up from the new
/// parent must not pass through the issue being moved.
fn under(store: &Store, parent: u32, number: u32) -> bool {
    let mut current = Some(parent);
    let mut seen = 0;
    while let Some(candidate) = current {
        if candidate == number {
            return true;
        }
        seen += 1;
        if seen > store.issues.len() + 1 {
            return true;
        }
        current = store
            .issue_index(candidate)
            .and_then(|i| store.issues[i].parent);
    }
    false
}

#[tool_router]
impl HoopoeServer {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    fn store(&self) -> Store {
        Workspace::open(Some(self.dir.clone())).store
    }

    /// Reads the store again under the folder lock, applies the change and
    /// saves it, so nothing written by another process in between is lost.
    fn write<T>(
        &self,
        change: impl FnOnce(&mut Workspace) -> Result<T, String>,
    ) -> Result<T, String> {
        let _lock = model::lock_workspace(&self.dir)
            .map_err(|e| format!("The workspace could not be locked: {e}"))?;
        let mut workspace = Workspace::open(Some(self.dir.clone()));
        let result = change(&mut workspace)?;
        model::save_to(&self.dir, &workspace.store)
            .map_err(|e| format!("The workspace could not be saved: {e}"))?;
        Ok(result)
    }

    fn do_workspace_info(&self) -> Result<WorkspaceView, String> {
        let store = self.store();
        Ok(WorkspaceView {
            workspace: store.workspace.clone(),
            description: store.workspace_description.clone(),
            me: store.me.clone(),
            counts: Counts {
                teams: store.teams.len(),
                projects: store.projects.len(),
                issues: store.issues.iter().filter(|i| !i.deleted).count(),
                documents: store.documents.len(),
                cycles: store.cycles.len(),
            },
            teams: store
                .teams
                .iter()
                .map(|t| TeamView {
                    name: t.name.clone(),
                    key: t.key.clone(),
                    issues: store
                        .issues
                        .iter()
                        .filter(|i| i.team == t.name && !i.deleted)
                        .count(),
                })
                .collect(),
        })
    }

    fn do_list_teams(&self) -> Result<Vec<TeamView>, String> {
        Ok(self.do_workspace_info()?.teams)
    }

    fn do_list_issues(&self, args: ListIssuesArgs) -> Result<Vec<IssueSummary>, String> {
        let store = self.store();
        let team = args
            .team
            .as_deref()
            .map(|v| resolve_team(&store, v).map(|t| t.name.clone()))
            .transpose()?;
        let project = args
            .project
            .as_deref()
            .map(|v| resolve_project(&store, v).map(|p| p.name.clone()))
            .transpose()?;
        let status = args.status.as_deref().map(parse_status).transpose()?;
        let priority = args.priority.as_deref().map(parse_priority).transpose()?;
        let assignee = args
            .assignee
            .as_deref()
            .map(|v| resolve_member(&store, v).map(|m| m.name.clone()))
            .transpose()?;
        let label = args.label.as_deref().map(|v| {
            store
                .label(v)
                .map(|l| l.name.clone())
                .ok_or_else(|| format!("Unknown label '{v}'."))
        });
        let label = label.transpose()?;
        let cycle = args
            .cycle
            .as_deref()
            .map(|v| resolve_cycle(&store, v).map(|c| c.name.clone()))
            .transpose()?;
        let query = args.query.as_deref().map(str::to_lowercase);
        let include_deleted = args.include_deleted.unwrap_or(false);
        let triage = args.triage;
        let limit = args.limit.unwrap_or(50).clamp(1, 500) as usize;

        Ok(store
            .issues
            .iter()
            .filter(|i| include_deleted || !i.deleted)
            .filter(|i| triage.is_none_or(|t| i.triage == t))
            .filter(|i| team.as_ref().is_none_or(|t| &i.team == t))
            .filter(|i| project.as_ref().is_none_or(|p| &i.project == p))
            .filter(|i| status.is_none_or(|s| i.status == s))
            .filter(|i| priority.is_none_or(|p| i.priority == p))
            .filter(|i| {
                assignee
                    .as_ref()
                    .is_none_or(|a| i.assignee.as_ref() == Some(a))
            })
            .filter(|i| label.as_ref().is_none_or(|l| i.labels.contains(l)))
            .filter(|i| cycle.as_ref().is_none_or(|c| i.cycle.as_ref() == Some(c)))
            .filter(|i| {
                query.as_ref().is_none_or(|q| {
                    i.title.to_lowercase().contains(q) || i.description.to_lowercase().contains(q)
                })
            })
            .take(limit)
            .map(|i| issue_summary(&store, i))
            .collect())
    }

    fn do_get_issue(&self, args: GetIssueArgs) -> Result<IssueDetail, String> {
        let store = self.store();
        let issue = resolve_issue(&store, &args.key)?;
        Ok(issue_detail(&store, issue))
    }

    fn do_list_comments(&self, args: ListCommentsArgs) -> Result<Vec<CommentView>, String> {
        Ok(self.do_get_issue(GetIssueArgs { key: args.key })?.comments)
    }

    fn do_list_projects(&self) -> Result<Vec<ProjectView>, String> {
        let store = self.store();
        Ok(store
            .projects
            .iter()
            .map(|p| project_view(&store, p))
            .collect())
    }

    fn do_get_project(&self, args: GetProjectArgs) -> Result<ProjectDetail, String> {
        let store = self.store();
        let project = resolve_project(&store, &args.name)?;
        Ok(project_detail(&store, project))
    }

    fn do_list_cycles(&self) -> Result<Vec<CycleView>, String> {
        let store = self.store();
        Ok(store.cycles.iter().map(|c| cycle_view(&store, c)).collect())
    }

    fn do_list_documents(&self) -> Result<Vec<DocumentSummary>, String> {
        let store = self.store();
        Ok(store
            .documents
            .iter()
            .map(|d| document_summary(&store, d))
            .collect())
    }

    fn do_get_document(&self, args: GetDocumentArgs) -> Result<DocumentDetail, String> {
        let store = self.store();
        let document = match (args.id, args.title) {
            (Some(id), _) => store
                .document(id)
                .ok_or_else(|| format!("There is no document with id {id}."))?,
            (None, Some(title)) => store
                .documents
                .iter()
                .find(|d| d.title.eq_ignore_ascii_case(&title))
                .ok_or_else(|| format!("There is no document titled '{title}'."))?,
            (None, None) => return Err("Pass a document id or title.".into()),
        };
        Ok(document_detail(&store, document))
    }

    fn do_search(&self, args: SearchArgs) -> Result<SearchResult, String> {
        let query = args.query.trim().to_lowercase();
        if query.is_empty() {
            return Err("The search text is empty.".into());
        }
        let limit = args.limit.unwrap_or(10).clamp(1, 50) as usize;
        let store = self.store();
        Ok(SearchResult {
            issues: store
                .issues
                .iter()
                .filter(|i| !i.deleted)
                .filter(|i| {
                    i.title.to_lowercase().contains(&query)
                        || i.description.to_lowercase().contains(&query)
                })
                .take(limit)
                .map(|i| issue_summary(&store, i))
                .collect(),
            projects: store
                .projects
                .iter()
                .filter(|p| {
                    p.name.to_lowercase().contains(&query)
                        || p.description.to_lowercase().contains(&query)
                })
                .take(limit)
                .map(|p| project_view(&store, p))
                .collect(),
            documents: store
                .documents
                .iter()
                .filter(|d| {
                    d.title.to_lowercase().contains(&query)
                        || d.body.to_lowercase().contains(&query)
                })
                .take(limit)
                .map(|d| document_summary(&store, d))
                .collect(),
        })
    }

    fn do_create_issue(&self, args: CreateIssueArgs) -> Result<IssueDetail, String> {
        let title = args.title.trim().to_string();
        if title.is_empty() {
            return Err("An issue needs a title.".into());
        }
        self.write(|workspace| {
            let store = &workspace.store;
            let team = resolve_team(store, &args.team)?.name.clone();
            let project = resolve_project(store, &args.project)?.name.clone();
            let status = args
                .status
                .as_deref()
                .map(parse_status)
                .transpose()?
                .unwrap_or(Status::Todo);
            let priority = args
                .priority
                .as_deref()
                .map(parse_priority)
                .transpose()?
                .unwrap_or(Priority::None);
            let labels = label_names(store, args.labels.unwrap_or_default())?;
            let assignee = args
                .assignee
                .as_deref()
                .map(|v| resolve_member(store, v).map(|m| m.name.clone()))
                .transpose()?;
            let parent = args
                .parent
                .as_deref()
                .map(|v| resolve_issue(store, v).map(|i| i.number))
                .transpose()?;
            workspace.apply(Command::CreateIssue {
                title,
                description: args.description.unwrap_or_default(),
                project,
                team,
                status,
                priority,
                labels,
                parent,
                assignee,
                triage: args.triage.unwrap_or(false),
            });
            let issue = workspace
                .store
                .issues
                .first()
                .ok_or_else(|| "The issue was not created.".to_string())?;
            Ok(issue_detail(&workspace.store, issue))
        })
    }

    fn do_update_issue(&self, args: UpdateIssueArgs) -> Result<IssueDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let number = resolve_issue(store, &args.key)?.number;
            let index = store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            if store.issues[index].deleted {
                return Err(format!("{} is deleted.", args.key));
            }

            let mut patch = IssuePatch::default();
            if let Some(title) = args.title {
                if title.trim().is_empty() {
                    return Err("An issue needs a title.".into());
                }
                patch.title = Some(title);
            }
            if let Some(description) = args.description {
                patch.description = Some(description);
            }
            if let Some(status) = args.status.as_deref() {
                patch.status = Some(parse_status(status)?);
            }
            if let Some(priority) = args.priority.as_deref() {
                patch.priority = Some(parse_priority(priority)?);
            }
            if let Some(labels) = args.labels {
                patch.labels = Some(label_names(store, labels)?);
            }
            if let Some(project) = args.project.as_deref() {
                patch.project = Some(resolve_project(store, project)?.name.clone());
            }
            if let Some(due) = args.due.as_deref() {
                patch.due = Some(Some(parse_day(due)?));
            }
            if let Some(estimate) = args.estimate {
                if !matches!(estimate, 1 | 2 | 3 | 5 | 8) {
                    return Err("Estimate must be 1, 2, 3, 5 or 8.".into());
                }
                patch.estimate = Some(Some(estimate));
            }
            if let Some(parent) = args.parent.as_deref() {
                let target = resolve_issue(store, parent)?.number;
                if target == number || under(store, target, number) {
                    return Err("An issue cannot sit under itself or its own sub-issue.".into());
                }
                patch.parent = Some(Some(target));
            }
            if let Some(cycle) = args.cycle.as_deref() {
                patch.cycle = Some(Some(resolve_cycle(store, cycle)?.name.clone()));
            }
            if let Some(milestone) = args.milestone.as_deref() {
                let project = patch
                    .project
                    .clone()
                    .unwrap_or_else(|| store.issues[index].project.clone());
                let exists = store
                    .milestones
                    .iter()
                    .any(|m| m.project == project && m.name == milestone);
                if !exists {
                    return Err(format!(
                        "There is no milestone '{milestone}' in project {project}."
                    ));
                }
                patch.milestone = Some(Some(milestone.to_string()));
            }
            if let Some(assignee) = args.assignee.as_deref() {
                patch.assignee = Some(Some(resolve_member(store, assignee)?.name.clone()));
            }
            if let Some(triage) = args.triage {
                patch.triage = Some(triage);
            }
            for field in args.clear.unwrap_or_default() {
                match normalise(&field).as_str() {
                    "assignee" => patch.assignee = Some(None),
                    "due" => patch.due = Some(None),
                    "estimate" => patch.estimate = Some(None),
                    "labels" => patch.labels = Some(Vec::new()),
                    "parent" => patch.parent = Some(None),
                    "cycle" => patch.cycle = Some(None),
                    "milestone" => patch.milestone = Some(None),
                    other => {
                        return Err(format!(
                            "Cannot clear '{other}'. Clear assignee, due, estimate, labels, parent, cycle or milestone."
                        ))
                    }
                }
            }

            workspace.apply(Command::UpdateIssue { number, patch });
            let index = workspace
                .store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            Ok(issue_detail(&workspace.store, &workspace.store.issues[index]))
        })
    }

    fn do_delete_issue(&self, args: DeleteIssueArgs) -> Result<DeletedIssue, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let issue = resolve_issue(store, &args.key)?;
            let key = issue_key(store, issue);
            if issue.deleted {
                return Err(format!("{key} is already deleted."));
            }
            let number = issue.number;
            let issues_deleted = store
                .issue_tree(number)
                .iter()
                .filter(|n| {
                    store
                        .issue_index(**n)
                        .is_some_and(|i| !store.issues[i].deleted)
                })
                .count();
            workspace.apply(Command::DeleteIssue { number });
            Ok(DeletedIssue {
                key,
                issues_deleted,
            })
        })
    }

    fn do_restore_issue(&self, args: RestoreIssueArgs) -> Result<IssueDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let issue = resolve_issue(store, &args.key)?;
            if !issue.deleted {
                return Err(format!("{} is not deleted.", issue_key(store, issue)));
            }
            let number = issue.number;
            workspace.apply(Command::RestoreIssue { number });
            let index = workspace
                .store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            Ok(issue_detail(
                &workspace.store,
                &workspace.store.issues[index],
            ))
        })
    }

    fn do_add_comment(&self, args: AddCommentArgs) -> Result<CommentView, String> {
        let body = args.body.trim().to_string();
        if body.is_empty() {
            return Err("A comment needs a body.".into());
        }
        self.write(|workspace| {
            let issue = resolve_issue(&workspace.store, &args.key)?;
            if issue.deleted {
                return Err(format!(
                    "{} is deleted. Restore it first.",
                    issue_key(&workspace.store, issue)
                ));
            }
            let number = issue.number;
            workspace.apply(Command::AddComment {
                number,
                body,
                attachment: None,
            });
            let index = workspace
                .store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            let issue: &Issue = &workspace.store.issues[index];
            let comment = issue
                .comments
                .last()
                .ok_or_else(|| "The comment was not added.".to_string())?;
            Ok(CommentView {
                author: comment.author.clone(),
                body: comment.body.clone(),
                day: model::iso_day(comment.day),
                attachment: None,
            })
        })
    }

    fn do_create_project(&self, args: CreateProjectArgs) -> Result<ProjectDetail, String> {
        let name = args.name.trim().to_string();
        if name.is_empty() {
            return Err("A project needs a name.".into());
        }
        self.write(|workspace| {
            let store = &workspace.store;
            if store.project(&name).is_some() {
                return Err(format!("A project named '{name}' already exists."));
            }
            let team = resolve_team(store, &args.team)?.name.clone();
            let lead = args
                .lead
                .as_deref()
                .map(|v| resolve_member(store, v).map(|m| m.name.clone()))
                .transpose()?;
            let start = args.start.as_deref().map(parse_day).transpose()?;
            let target = args.target.as_deref().map(parse_day).transpose()?;
            workspace.apply(Command::CreateProject {
                name: name.clone(),
                key: args.key.unwrap_or_default(),
                team,
                description: args.description.unwrap_or_default(),
                lead,
                start,
                target,
            });
            let project = workspace
                .store
                .project(&name)
                .ok_or_else(|| "The project was not created.".to_string())?;
            Ok(project_detail(&workspace.store, project))
        })
    }

    fn do_update_project(&self, args: UpdateProjectArgs) -> Result<ProjectDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let current = resolve_project(store, &args.name)?.name.clone();
            let mut patch = ProjectPatch::default();
            if let Some(rename) = args.rename {
                let rename = rename.trim().to_string();
                if rename.is_empty() {
                    return Err("A project needs a name.".into());
                }
                if rename != current && store.project(&rename).is_some() {
                    return Err(format!("A project named '{rename}' already exists."));
                }
                patch.name = Some(rename);
            }
            if let Some(description) = args.description {
                patch.description = Some(description);
            }
            if let Some(lead) = args.lead.as_deref() {
                patch.lead = Some(Some(resolve_member(store, lead)?.name.clone()));
            }
            if let Some(start) = args.start.as_deref() {
                patch.start = Some(Some(parse_day(start)?));
            }
            if let Some(target) = args.target.as_deref() {
                patch.target = Some(Some(parse_day(target)?));
            }
            if let Some(status) = args.status.as_deref() {
                if !store.project_statuses.iter().any(|s| s.name == status) {
                    return Err(format!(
                        "Unknown project status '{status}'. Statuses: {}.",
                        store
                            .project_statuses
                            .iter()
                            .map(|s| s.name.as_str())
                            .collect::<Vec<_>>()
                            .join(", ")
                    ));
                }
                patch.status = Some(status.to_string());
            }
            if let Some(health) = args.health.as_deref() {
                patch.health = Some(Some(parse_health(health)?));
            }
            if let Some(priority) = args.priority.as_deref() {
                patch.priority = Some(parse_priority(priority)?);
            }
            if let Some(members) = args.members {
                let mut names = Vec::new();
                for member in members {
                    names.push(resolve_member(store, &member)?.name.clone());
                }
                patch.members = Some(names);
            }
            if let Some(archived) = args.archived {
                patch.archived = Some(archived);
            }
            for field in args.clear.unwrap_or_default() {
                match normalise(&field).as_str() {
                    "lead" => patch.lead = Some(None),
                    "start" => patch.start = Some(None),
                    "target" => patch.target = Some(None),
                    "health" => patch.health = Some(None),
                    other => {
                        return Err(format!(
                            "Cannot clear '{other}'. Clear lead, start, target or health."
                        ))
                    }
                }
            }
            let next_name = patch.name.clone().unwrap_or_else(|| current.clone());
            workspace.apply(Command::UpdateProject {
                name: current,
                patch,
            });
            let project = workspace
                .store
                .project(&next_name)
                .ok_or_else(|| format!("There is no project '{next_name}'."))?;
            Ok(project_detail(&workspace.store, project))
        })
    }

    fn do_delete_project(&self, args: DeleteProjectArgs) -> Result<DeletedProject, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let name = resolve_project(store, &args.name)?.name.clone();
            if store.projects.len() <= 1 {
                return Err("The last project cannot be deleted.".into());
            }
            let fallback = store
                .projects
                .iter()
                .find(|p| p.name != name)
                .map(|p| p.name.clone())
                .unwrap_or_default();
            let moved = store.issues.iter().filter(|i| i.project == name).count();
            workspace.apply(Command::DeleteProject { name: name.clone() });
            Ok(DeletedProject {
                name,
                issues_moved_to: fallback,
                issues_moved: moved,
            })
        })
    }

    // ---------- tools ----------

    #[tool(
        description = "Show the Hoopoe workspace: its name, the current person, and counts of teams, projects, issues, documents and cycles."
    )]
    fn workspace_info(&self) -> Result<CallToolResult, ErrorData> {
        run(self.do_workspace_info())
    }

    #[tool(description = "List the teams in the workspace with their keys and issue counts.")]
    fn list_teams(&self) -> Result<CallToolResult, ErrorData> {
        run(self.do_list_teams().map(|teams| TeamsView { teams }))
    }

    #[tool(
        description = "List issues, newest first. Filter by team, project, status, priority, assignee, label, cycle or text. Deleted issues are left out unless include_deleted is true."
    )]
    fn list_issues(
        &self,
        Parameters(args): Parameters<ListIssuesArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self
            .do_list_issues(args)
            .map(|issues| IssuesView { issues }))
    }

    #[tool(
        description = "Read one issue in full: properties, description, links, relations and comments."
    )]
    fn get_issue(
        &self,
        Parameters(args): Parameters<GetIssueArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_get_issue(args))
    }

    #[tool(description = "List the comments on an issue, oldest first.")]
    fn list_comments(
        &self,
        Parameters(args): Parameters<ListCommentsArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self
            .do_list_comments(args)
            .map(|comments| CommentsView { comments }))
    }

    #[tool(description = "List projects with their status, health, lead and issue progress.")]
    fn list_projects(&self) -> Result<CallToolResult, ErrorData> {
        run(self
            .do_list_projects()
            .map(|projects| ProjectsView { projects }))
    }

    #[tool(
        description = "Read one project in full: properties, milestones, resources, updates and progress."
    )]
    fn get_project(
        &self,
        Parameters(args): Parameters<GetProjectArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_get_project(args))
    }

    #[tool(description = "List the cycles in the workspace with their dates and issue counts.")]
    fn list_cycles(&self) -> Result<CallToolResult, ErrorData> {
        run(self.do_list_cycles().map(|cycles| CyclesView { cycles }))
    }

    #[tool(description = "List documents with their author, dates and linked issues.")]
    fn list_documents(&self) -> Result<CallToolResult, ErrorData> {
        run(self
            .do_list_documents()
            .map(|documents| DocumentsView { documents }))
    }

    #[tool(description = "Read one document, by id or exact title, including its body.")]
    fn get_document(
        &self,
        Parameters(args): Parameters<GetDocumentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_get_document(args))
    }

    #[tool(
        description = "Search issues, projects and documents for some text. Returns up to limit matches of each kind."
    )]
    fn search(
        &self,
        Parameters(args): Parameters<SearchArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_search(args))
    }

    #[tool(
        description = "Create an issue in a project. Needs a title, project and team; status defaults to Todo and priority to none. Returns the new issue."
    )]
    fn create_issue(
        &self,
        Parameters(args): Parameters<CreateIssueArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_create_issue(args))
    }

    #[tool(
        description = "Change an issue's properties, title or description. Pass clear to empty assignee, due, estimate, labels, parent, cycle or milestone. Returns the issue as it now is."
    )]
    fn update_issue(
        &self,
        Parameters(args): Parameters<UpdateIssueArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_issue(args))
    }

    #[tool(
        description = "Delete an issue into the trash. Its sub-issues go with it. They can be brought back with restore_issue. Returns how many went to the trash."
    )]
    fn delete_issue(
        &self,
        Parameters(args): Parameters<DeleteIssueArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_issue(args))
    }

    #[tool(
        description = "Bring a deleted issue and its sub-issues back from the trash. Returns the restored issue."
    )]
    fn restore_issue(
        &self,
        Parameters(args): Parameters<RestoreIssueArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_restore_issue(args))
    }

    #[tool(description = "Add a comment to an issue. Returns the comment.")]
    fn add_comment(
        &self,
        Parameters(args): Parameters<AddCommentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_comment(args))
    }

    #[tool(
        description = "Create a project in a team. Needs a name and team; the key is generated from the name when empty. Returns the project."
    )]
    fn create_project(
        &self,
        Parameters(args): Parameters<CreateProjectArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_create_project(args))
    }

    #[tool(
        description = "Change a project's name, description, lead, dates, status, health, priority, members or archived flag. Pass clear to empty lead, start, target or health. Returns the project."
    )]
    fn update_project(
        &self,
        Parameters(args): Parameters<UpdateProjectArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_project(args))
    }

    #[tool(
        description = "Delete a project. Its issues move to another project rather than being deleted. Returns where they went."
    )]
    fn delete_project(
        &self,
        Parameters(args): Parameters<DeleteProjectArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_project(args))
    }
}

#[tool_handler]
impl ServerHandler for HoopoeServer {}

#[cfg(test)]
mod tests {
    use super::*;

    /// A workspace of its own on a scratch folder, seeded with the sample data
    /// on the first write.
    fn scratch(tag: &str) -> HoopoeServer {
        let dir = std::env::temp_dir().join(format!("hoopoe-mcp-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        HoopoeServer::new(dir)
    }

    fn create(server: &HoopoeServer, title: &str) -> IssueDetail {
        let store = server.store();
        server
            .do_create_issue(CreateIssueArgs {
                title: title.into(),
                description: None,
                project: store.projects[0].name.clone(),
                team: store.teams[0].name.clone(),
                status: None,
                priority: None,
                labels: None,
                assignee: None,
                parent: None,
                triage: None,
            })
            .unwrap()
    }

    fn update_args(key: &str) -> UpdateIssueArgs {
        UpdateIssueArgs {
            key: key.into(),
            title: None,
            description: None,
            status: None,
            priority: None,
            assignee: None,
            labels: None,
            project: None,
            due: None,
            estimate: None,
            parent: None,
            cycle: None,
            milestone: None,
            triage: None,
            clear: None,
        }
    }

    fn list_args(triage: Option<bool>) -> ListIssuesArgs {
        ListIssuesArgs {
            team: None,
            project: None,
            status: None,
            priority: None,
            assignee: None,
            label: None,
            cycle: None,
            query: None,
            include_deleted: None,
            triage,
            limit: None,
        }
    }

    #[test]
    fn clearing_labels_empties_them() {
        let server = scratch("clear-labels");
        let created = create(&server, "Labeled issue");
        let mut args = update_args(&created.summary.key);
        args.labels = Some(vec!["Bug".into()]);
        let labeled = server.do_update_issue(args).unwrap();
        assert_eq!(labeled.summary.labels, ["Bug"]);

        let mut args = update_args(&created.summary.key);
        args.clear = Some(vec!["labels".into()]);
        let cleared = server.do_update_issue(args).unwrap();
        assert!(cleared.summary.labels.is_empty());
    }

    #[test]
    fn the_triage_filter_lists_only_waiting_issues() {
        let server = scratch("triage-filter");
        let plain = create(&server, "Not in triage");
        let store = server.store();
        let triaged = server
            .do_create_issue(CreateIssueArgs {
                title: "Waiting in triage".into(),
                description: None,
                project: store.projects[0].name.clone(),
                team: store.teams[0].name.clone(),
                status: None,
                priority: None,
                labels: None,
                assignee: None,
                parent: None,
                triage: Some(true),
            })
            .unwrap();
        assert!(triaged.summary.triage, "a triaged issue says so");

        let keys = |triage: Option<bool>| -> Vec<String> {
            server
                .do_list_issues(list_args(triage))
                .unwrap()
                .into_iter()
                .map(|issue| issue.key)
                .collect()
        };

        let waiting = keys(Some(true));
        assert!(
            waiting.contains(&triaged.summary.key),
            "triage: true lists it"
        );
        assert!(
            !waiting.contains(&plain.summary.key),
            "triage: true leaves the rest out"
        );
        let rest = keys(Some(false));
        assert!(
            rest.contains(&plain.summary.key),
            "triage: false lists the rest"
        );
        assert!(
            !rest.contains(&triaged.summary.key),
            "triage: false leaves it out"
        );
        let all = keys(None);
        assert!(all.contains(&plain.summary.key) && all.contains(&triaged.summary.key));
    }

    #[test]
    fn an_issue_can_leave_triage() {
        let server = scratch("triage-update");
        let issue = create(&server, "Triaged later");

        let mut args = update_args(&issue.summary.key);
        args.triage = Some(true);
        let waiting = server.do_update_issue(args).unwrap();
        assert!(waiting.summary.triage);

        let mut args = update_args(&issue.summary.key);
        args.triage = Some(false);
        let accepted = server.do_update_issue(args).unwrap();
        assert!(!accepted.summary.triage);
    }

    #[test]
    fn deleting_an_issue_hides_its_tree_until_restored() {
        let server = scratch("delete-restore");
        let parent = create(&server, "Parent issue");
        let store = server.store();
        let child = server
            .do_create_issue(CreateIssueArgs {
                title: "Child issue".into(),
                description: None,
                project: store.projects[0].name.clone(),
                team: store.teams[0].name.clone(),
                status: None,
                priority: None,
                labels: None,
                assignee: None,
                parent: Some(parent.summary.key.clone()),
                triage: None,
            })
            .unwrap();
        let keys = [parent.summary.key.clone(), child.summary.key.clone()];

        let deleted = server
            .do_delete_issue(DeleteIssueArgs {
                key: parent.summary.key.clone(),
            })
            .unwrap();
        assert_eq!(deleted.issues_deleted, 2, "the child goes with the parent");

        let listed = server.do_list_issues(list_args(None)).unwrap();
        assert!(
            !listed.iter().any(|issue| keys.contains(&issue.key)),
            "deleted issues are out of the normal list"
        );

        let mut args = list_args(None);
        args.include_deleted = Some(true);
        let all = server.do_list_issues(args).unwrap();
        let trashed: Vec<_> = all
            .iter()
            .filter(|issue| keys.contains(&issue.key))
            .collect();
        assert_eq!(trashed.len(), 2, "include_deleted shows the whole tree");
        assert!(trashed.iter().all(|issue| issue.deleted));

        let restored = server
            .do_restore_issue(RestoreIssueArgs {
                key: parent.summary.key.clone(),
            })
            .unwrap();
        assert!(!restored.summary.deleted);
        let listed = server.do_list_issues(list_args(None)).unwrap();
        assert!(
            listed.iter().any(|issue| issue.key == child.summary.key),
            "the child came back with the parent"
        );
    }

    #[test]
    fn delete_and_restore_refuse_the_wrong_state() {
        let server = scratch("delete-errors");
        let issue = create(&server, "Bistable issue");
        let key = issue.summary.key.clone();

        let err = server
            .do_restore_issue(RestoreIssueArgs { key: key.clone() })
            .unwrap_err();
        assert!(err.contains("is not deleted"), "unexpected error: {err}");

        server
            .do_delete_issue(DeleteIssueArgs { key: key.clone() })
            .unwrap();
        let err = server
            .do_delete_issue(DeleteIssueArgs { key: key.clone() })
            .unwrap_err();
        assert!(
            err.contains("is already deleted"),
            "unexpected error: {err}"
        );

        let err = server
            .do_add_comment(AddCommentArgs {
                key,
                body: "Too late".into(),
            })
            .unwrap_err();
        assert!(err.contains("is deleted"), "unexpected error: {err}");
    }
}
