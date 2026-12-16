//! The MCP tools. Each one opens the workspace, answers from it, and for a
//! write, applies a core command and saves the store. The folder lock is held
//! across the whole read-modify-write, so the app and the server take turns.

use crate::util::{
    cycle_view, document_detail, document_summary, issue_detail, issue_key, issue_summary,
    milestone_view, parse_day, parse_health, parse_link_kind, parse_link_state, parse_priority,
    parse_relation_kind, project_detail, project_view, resolve_cycle, resolve_issue,
    resolve_member, resolve_project, resolve_status, resolve_team,
};
use crate::views::*;
use hoopoe::commands::{
    Command, CyclePatch, DocumentPatch, IssuePatch, ProjectPatch, WorkflowStatePatch, Workspace,
};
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

/// The comment at a position, shaped for the client.
fn comment_view(index: usize, comment: &model::Comment) -> CommentView {
    CommentView {
        index,
        author: comment.author.clone(),
        body: comment.body.clone(),
        day: model::iso_day(comment.day),
        attachment: comment.attachment.as_ref().map(|a| a.name.clone()),
        reactions: comment
            .reactions
            .iter()
            .map(|r| ReactionView {
                emoji: r.emoji.clone(),
                people: r.people.clone(),
            })
            .collect(),
    }
}

fn parse_group(value: &str) -> Result<model::StatusGroup, String> {
    match normalise(value).as_str() {
        "backlog" => Ok(model::StatusGroup::Backlog),
        "unstarted" | "todo" => Ok(model::StatusGroup::Unstarted),
        "started" | "inprogress" => Ok(model::StatusGroup::Started),
        "completed" | "done" => Ok(model::StatusGroup::Completed),
        "canceled" | "cancelled" => Ok(model::StatusGroup::Canceled),
        _ => Err(format!(
            "Unknown status group '{value}'. Use backlog, unstarted, started, completed or canceled."
        )),
    }
}

fn workflow_state_view(def: &model::WorkflowState) -> WorkflowStateView {
    WorkflowStateView {
        name: def.name.clone(),
        group: def.group.label().to_string(),
        rgb: vec![def.rgb.0, def.rgb.1, def.rgb.2],
        position: def.position,
        default: def.default,
    }
}

fn initiative_view(store: &Store, ini: &model::Initiative) -> InitiativeView {
    let names: Vec<&str> = ini.projects.iter().map(|p| p.as_str()).collect();
    let issues: Vec<&Issue> = store
        .issues
        .iter()
        .filter(|i| !i.deleted && names.contains(&i.project.as_str()))
        .collect();
    let completed = issues
        .iter()
        .filter(|i| {
            matches!(i.status.as_str(), "Done" | "Canceled" | "Duplicate")
                || store
                    .workflow_states
                    .iter()
                    .find(|s| s.name == i.status)
                    .is_some_and(|s| {
                        matches!(
                            s.group,
                            model::StatusGroup::Completed | model::StatusGroup::Canceled
                        )
                    })
        })
        .count();
    InitiativeView {
        name: ini.name.clone(),
        description: ini.description.clone(),
        owner: ini.owner.clone(),
        status: ini.status.clone(),
        target: ini.target.map(model::iso_day),
        projects: ini.projects.clone(),
        issues: issues.len(),
        completed,
        updates: ini
            .updates
            .iter()
            .map(|u| UpdateView {
                author: u.author.clone(),
                body: u.body.clone(),
                day: model::iso_day(u.day),
                via: u.via.clone(),
            })
            .collect(),
    }
}

fn project_label_names(store: &Store, labels: Vec<String>) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    for label in labels {
        let found = store
            .project_labels
            .iter()
            .find(|l| l.name == label)
            .ok_or_else(|| {
                format!(
                    "Unknown project label '{label}'. Project labels: {}.",
                    if store.project_labels.is_empty() {
                        "none yet".to_string()
                    } else {
                        store
                            .project_labels
                            .iter()
                            .map(|l| l.name.as_str())
                            .collect::<Vec<_>>()
                            .join(", ")
                    }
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
                    estimate_scale: t.estimate_scale.clone(),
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
        let status = args
            .status
            .as_deref()
            .map(|v| resolve_status(&store, v))
            .transpose()?;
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
            .filter(|i| status.as_ref().is_none_or(|s| &i.status == s))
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
            let default_status = store
                .workflow_states
                .iter()
                .find(|s| s.default)
                .map(|s| s.name.clone())
                .unwrap_or_else(|| Status::Todo.label().to_string());
            let status_name = match args.status.as_deref() {
                Some(v) => resolve_status(store, v)?,
                None => default_status,
            };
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
                attachment: None,
                title,
                description: args.description.unwrap_or_default(),
                project,
                team,
                status: status_name.clone(),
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
                patch.status = Some(resolve_status(store, status)?);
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
            if let Some(team) = args.team.as_deref() {
                patch.team = Some(resolve_team(store, team)?.name.clone());
            }
            if let Some(due) = args.due.as_deref() {
                patch.due = Some(Some(parse_day(due)?));
            }
            if let Some(estimate) = args.estimate {
                let project = patch
                    .project
                    .clone()
                    .unwrap_or_else(|| store.issues[index].project.clone());
                let team = store
                    .issues
                    .iter()
                    .find(|i| i.project == project)
                    .map(|i| i.team.clone())
                    .unwrap_or_else(|| {
                        patch
                            .team
                            .clone()
                            .unwrap_or_else(|| store.issues[index].team.clone())
                    });
                let scale = store
                    .teams
                    .iter()
                    .find(|t| t.name == team)
                    .map(|t| t.estimate_scale.clone())
                    .unwrap_or_else(model::default_estimate_scale);
                let values = model::estimate_scale_values(&scale);
                if values.is_empty() {
                    return Err(format!(
                        "Team {team} has no estimate scale; estimates cannot be set."
                    ));
                }
                if !values.contains(&estimate) {
                    return Err(format!(
                        "Estimate must be one of {} for team {team} ({scale}).",
                        values
                            .iter()
                            .map(|n| n.to_string())
                            .collect::<Vec<_>>()
                            .join(", ")
                    ));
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
            if let Some(remind) = args.remind.as_deref() {
                patch.remind = Some(Some(parse_day(remind)?));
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
                    "remind" => patch.remind = Some(None),
                    other => {
                        return Err(format!(
                            "Cannot clear '{other}'. Clear assignee, due, estimate, labels, parent, cycle, milestone or remind."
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
            Ok(comment_view(issue.comments.len() - 1, comment))
        })
    }

    fn do_edit_comment(&self, args: EditCommentArgs) -> Result<CommentView, String> {
        let body = args.body.trim().to_string();
        if body.is_empty() {
            return Err("A comment needs a body.".into());
        }
        self.write(|workspace| {
            let number = resolve_issue(&workspace.store, &args.key)?.number;
            let at = workspace
                .store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            let comment = workspace.store.issues[at]
                .comments
                .get(args.index as usize)
                .ok_or_else(|| format!("There is no comment {} on {}.", args.index, args.key))?;
            if comment.author != workspace.store.me {
                return Err("Only the author can edit this comment.".into());
            }
            workspace.apply(Command::EditComment {
                number,
                index: args.index,
                body,
            });
            let comment = &workspace.store.issues[at].comments[args.index as usize];
            Ok(comment_view(args.index as usize, comment))
        })
    }

    fn do_delete_comment(&self, args: DeleteCommentArgs) -> Result<CommentView, String> {
        self.write(|workspace| {
            let number = resolve_issue(&workspace.store, &args.key)?.number;
            let at = workspace
                .store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            let comment = workspace.store.issues[at]
                .comments
                .get(args.index as usize)
                .ok_or_else(|| format!("There is no comment {} on {}.", args.index, args.key))?;
            if comment.author != workspace.store.me {
                return Err("Only the author can delete this comment.".into());
            }
            let removed = comment_view(args.index as usize, comment);
            workspace.apply(Command::DeleteComment {
                number,
                index: args.index,
            });
            Ok(removed)
        })
    }

    fn do_toggle_reaction(&self, args: ToggleReactionArgs) -> Result<CommentView, String> {
        let emoji = args.emoji.trim().to_string();
        if emoji.is_empty() {
            return Err("A reaction needs an emoji.".into());
        }
        self.write(|workspace| {
            let number = resolve_issue(&workspace.store, &args.key)?.number;
            let at = workspace
                .store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            if workspace.store.issues[at]
                .comments
                .get(args.index as usize)
                .is_none()
            {
                return Err(format!(
                    "There is no comment {} on {}.",
                    args.index, args.key
                ));
            }
            workspace.apply(Command::ToggleReaction {
                number,
                index: args.index,
                emoji,
            });
            let comment = &workspace.store.issues[at].comments[args.index as usize];
            Ok(comment_view(args.index as usize, comment))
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
            let labels = project_label_names(store, args.labels.unwrap_or_default())?;
            workspace.apply(Command::CreateProject {
                name: name.clone(),
                key: args.key.unwrap_or_default(),
                team,
                description: args.description.unwrap_or_default(),
                lead,
                start,
                target,
            });
            if !labels.is_empty() {
                workspace.apply(Command::UpdateProject {
                    name: name.clone(),
                    patch: ProjectPatch {
                        labels: Some(labels),
                        ..ProjectPatch::default()
                    },
                });
            }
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
            if let Some(lead) = args.lead {
                patch.lead = Some(match lead {
                    Some(v) => Some(resolve_member(store, &v)?.name.clone()),
                    None => None,
                });
            }
            if let Some(start) = args.start {
                patch.start = Some(match start {
                    Some(v) => Some(parse_day(&v)?),
                    None => None,
                });
            }
            if let Some(target) = args.target {
                patch.target = Some(match target {
                    Some(v) => Some(parse_day(&v)?),
                    None => None,
                });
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
            if let Some(health) = args.health {
                patch.health = Some(match health {
                    Some(v) => Some(parse_health(&v)?),
                    None => None,
                });
            }
            if let Some(priority) = args.priority.as_deref() {
                patch.priority = Some(parse_priority(priority)?);
            }
            if let Some(labels) = args.labels {
                patch.labels = Some(project_label_names(store, labels)?);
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

    fn do_list_initiatives(&self) -> Result<InitiativesView, String> {
        let store = self.store();
        Ok(InitiativesView {
            initiatives: store
                .initiatives
                .iter()
                .map(|i| initiative_view(&store, i))
                .collect(),
        })
    }

    fn find_initiative(
        &self,
        workspace: &Workspace,
        name: &str,
    ) -> Result<model::Initiative, String> {
        workspace
            .store
            .initiatives
            .iter()
            .find(|i| i.name == name)
            .cloned()
            .ok_or_else(|| format!("There is no initiative '{name}'."))
    }

    fn do_create_initiative(&self, args: CreateInitiativeArgs) -> Result<InitiativeView, String> {
        let name = args.name.trim().to_string();
        if name.is_empty() {
            return Err("An initiative needs a name.".into());
        }
        let target = args.target.as_deref().map(parse_day).transpose()?;
        self.write(|workspace| {
            let owner = args
                .owner
                .as_deref()
                .map(|v| resolve_member(&workspace.store, v).map(|m| m.name.clone()))
                .transpose()?;
            if workspace.store.initiatives.iter().any(|i| i.name == name) {
                return Err(format!("An initiative named '{name}' already exists."));
            }
            workspace.apply(Command::CreateInitiative {
                name: name.clone(),
                description: args.description.unwrap_or_default(),
                owner,
                status: None,
                target,
            });
            let ini = workspace
                .store
                .initiatives
                .iter()
                .find(|i| i.name == name)
                .ok_or_else(|| "The initiative was not created.".to_string())?;
            Ok(initiative_view(&workspace.store, ini))
        })
    }

    fn do_update_initiative(&self, args: UpdateInitiativeArgs) -> Result<InitiativeView, String> {
        self.write(|workspace| {
            let current = self.find_initiative(workspace, &args.name)?.name;
            let store = &workspace.store;
            let mut patch = hoopoe::commands::InitiativePatch::default();
            if let Some(rename) = args.rename {
                let rename = rename.trim().to_string();
                if rename.is_empty() {
                    return Err("An initiative needs a name.".into());
                }
                if rename != current && store.initiatives.iter().any(|i| i.name == rename) {
                    return Err(format!("An initiative named '{rename}' already exists."));
                }
                patch.name = Some(rename);
            }
            if let Some(description) = args.description {
                patch.description = Some(description);
            }
            if let Some(owner) = args.owner {
                patch.owner = Some(match owner {
                    Some(v) => Some(resolve_member(store, &v)?.name.clone()),
                    None => None,
                });
            }
            if let Some(status) = args.status {
                if status.trim().is_empty() {
                    return Err("An initiative needs a status.".into());
                }
                patch.status = Some(status);
            }
            if let Some(target) = args.target {
                patch.target = Some(match target {
                    Some(v) => Some(parse_day(&v)?),
                    None => None,
                });
            }
            for field in args.clear.unwrap_or_default() {
                match normalise(&field).as_str() {
                    "owner" => patch.owner = Some(None),
                    "target" => patch.target = Some(None),
                    other => return Err(format!("Cannot clear '{other}'. Clear owner or target.")),
                }
            }
            let next = patch.name.clone().unwrap_or_else(|| current.clone());
            workspace.apply(Command::UpdateInitiative {
                name: current,
                patch,
            });
            let ini = workspace
                .store
                .initiatives
                .iter()
                .find(|i| i.name == next)
                .ok_or_else(|| format!("There is no initiative '{next}'."))?;
            Ok(initiative_view(&workspace.store, ini))
        })
    }

    fn do_delete_initiative(&self, args: InitiativeNameArgs) -> Result<DeletedInitiative, String> {
        self.write(|workspace| {
            let name = self.find_initiative(workspace, &args.initiative)?.name;
            workspace.apply(Command::DeleteInitiative { name: name.clone() });
            Ok(DeletedInitiative { name })
        })
    }

    fn do_add_project_to_initiative(
        &self,
        args: InitiativeProjectArgs,
    ) -> Result<InitiativeView, String> {
        self.write(|workspace| {
            let ini = self.find_initiative(workspace, &args.initiative)?.name;
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            workspace.apply(Command::AddProjectToInitiative {
                initiative: ini.clone(),
                project,
            });
            let ini = workspace
                .store
                .initiatives
                .iter()
                .find(|i| i.name == ini)
                .ok_or_else(|| "There is no such initiative.".to_string())?;
            Ok(initiative_view(&workspace.store, ini))
        })
    }

    fn do_remove_project_from_initiative(
        &self,
        args: InitiativeProjectArgs,
    ) -> Result<InitiativeView, String> {
        self.write(|workspace| {
            let ini = self.find_initiative(workspace, &args.initiative)?.name;
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            workspace.apply(Command::RemoveProjectFromInitiative {
                initiative: ini.clone(),
                project,
            });
            let ini = workspace
                .store
                .initiatives
                .iter()
                .find(|i| i.name == ini)
                .ok_or_else(|| "There is no such initiative.".to_string())?;
            Ok(initiative_view(&workspace.store, ini))
        })
    }

    fn do_add_initiative_update(
        &self,
        args: InitiativeUpdateArgs,
    ) -> Result<InitiativeView, String> {
        let body = args.body.trim().to_string();
        if body.is_empty() {
            return Err("An update needs a body.".into());
        }
        self.write(|workspace| {
            let ini = self.find_initiative(workspace, &args.initiative)?.name;
            workspace.apply(Command::AddInitiativeUpdate {
                initiative: ini.clone(),
                body,
            });
            let ini = workspace
                .store
                .initiatives
                .iter()
                .find(|i| i.name == ini)
                .ok_or_else(|| "There is no such initiative.".to_string())?;
            Ok(initiative_view(&workspace.store, ini))
        })
    }

    fn do_list_workflow_states(&self) -> Result<WorkflowStatesView, String> {
        let store = self.store();
        Ok(WorkflowStatesView {
            workflow_states: store
                .workflow_states
                .iter()
                .map(workflow_state_view)
                .collect(),
        })
    }

    fn do_add_workflow_state(
        &self,
        args: AddWorkflowStateArgs,
    ) -> Result<WorkflowStateView, String> {
        let name = args.name.trim().to_string();
        if name.is_empty() {
            return Err("A workflow state needs a name.".into());
        }
        let group = parse_group(&args.group)?;
        let rgb = args
            .rgb
            .filter(|v| v.len() == 3)
            .map(|v| (v[0], v[1], v[2]));
        self.write(|workspace| {
            if workspace
                .store
                .workflow_states
                .iter()
                .any(|s| s.name == name)
            {
                return Err(format!("A workflow state '{name}' already exists."));
            }
            workspace.apply(Command::AddWorkflowState {
                group,
                name: name.clone(),
                rgb,
            });
            let def = workspace
                .store
                .workflow_states
                .iter()
                .find(|s| s.name == name)
                .ok_or_else(|| "The state was not created.".to_string())?;
            Ok(workflow_state_view(def))
        })
    }

    fn do_update_workflow_state(
        &self,
        args: UpdateWorkflowStateArgs,
    ) -> Result<WorkflowStateView, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            if !store.workflow_states.iter().any(|s| s.name == args.name) {
                return Err(format!("There is no workflow state '{}'.", args.name));
            }
            let mut patch = WorkflowStatePatch::default();
            if let Some(rename) = args.rename {
                let rename = rename.trim().to_string();
                if rename.is_empty() {
                    return Err("A workflow state needs a name.".into());
                }
                if rename != args.name && store.workflow_states.iter().any(|s| s.name == rename) {
                    return Err(format!("A workflow state '{rename}' already exists."));
                }
                patch.name = Some(rename);
            }
            if let Some(group) = args.group.as_deref() {
                patch.group = Some(parse_group(group)?);
            }
            if let Some(rgb) = args.rgb.filter(|v| v.len() == 3) {
                patch.rgb = Some((rgb[0], rgb[1], rgb[2]));
            }
            if let Some(position) = args.position {
                patch.position = Some(position);
            }
            if let Some(default) = args.default {
                patch.default = Some(default);
            }
            let next = patch.name.clone().unwrap_or_else(|| args.name.clone());
            workspace.apply(Command::UpdateWorkflowState {
                name: args.name,
                patch,
            });
            let def = workspace
                .store
                .workflow_states
                .iter()
                .find(|s| s.name == next)
                .ok_or_else(|| format!("There is no workflow state '{next}'."))?;
            Ok(workflow_state_view(def))
        })
    }

    fn do_delete_workflow_state(
        &self,
        args: DeleteWorkflowStateArgs,
    ) -> Result<WorkflowStatesView, String> {
        self.write(|workspace| {
            if !workspace
                .store
                .workflow_states
                .iter()
                .any(|s| s.name == args.name)
            {
                return Err(format!("There is no workflow state '{}'.", args.name));
            }
            workspace.apply(Command::DeleteWorkflowState { name: args.name });
            Ok(WorkflowStatesView {
                workflow_states: workspace
                    .store
                    .workflow_states
                    .iter()
                    .map(workflow_state_view)
                    .collect(),
            })
        })
    }

    fn do_list_project_labels(&self) -> Result<LabelsView, String> {
        let store = self.store();
        Ok(LabelsView {
            labels: store
                .project_labels
                .iter()
                .map(|l| LabelView {
                    name: l.name.clone(),
                    rgb: vec![l.rgb.0, l.rgb.1, l.rgb.2],
                })
                .collect(),
        })
    }

    fn do_save_project_label(&self, args: SaveProjectLabelArgs) -> Result<LabelView, String> {
        let name = args.name.trim().to_string();
        if name.is_empty() {
            return Err("A project label needs a name.".into());
        }
        let rgb = args.rgb.filter(|v| v.len() == 3);
        self.write(|workspace| {
            if workspace
                .store
                .project_labels
                .iter()
                .any(|l| l.name == name)
            {
                return Err(format!("A project label '{name}' already exists."));
            }
            let colour = rgb
                .as_ref()
                .map(|v| (v[0], v[1], v[2]))
                .unwrap_or((124, 108, 255));
            workspace.apply(Command::AddProjectLabel {
                name: name.clone(),
                rgb: Some(colour),
            });
            Ok(LabelView {
                name,
                rgb: vec![colour.0, colour.1, colour.2],
            })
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
            let moved = store
                .issues
                .iter()
                .filter(|i| i.project == name && !i.deleted)
                .count();
            workspace.apply(Command::DeleteProject { name: name.clone() });
            Ok(DeletedProject {
                name,
                issues_moved_to: fallback,
                issues_moved: moved,
            })
        })
    }

    // ---------- cycles ----------

    fn do_create_cycle(&self, args: CreateCycleArgs) -> Result<CycleView, String> {
        let name = args.name.trim().to_string();
        if name.is_empty() {
            return Err("A cycle needs a name.".into());
        }
        let start = parse_day(&args.start)?;
        let end = parse_day(&args.end)?;
        if end < start {
            return Err("A cycle cannot end before it starts.".into());
        }
        self.write(|workspace| {
            if workspace.store.cycles.iter().any(|c| c.name == name) {
                return Err(format!("A cycle named '{name}' already exists."));
            }
            workspace.apply(Command::CreateCycle {
                name: name.clone(),
                start,
                end,
            });
            let cycle = workspace
                .store
                .cycles
                .iter()
                .find(|c| c.name == name)
                .ok_or_else(|| "The cycle was not created.".to_string())?;
            Ok(cycle_view(&workspace.store, cycle))
        })
    }

    fn do_update_cycle(&self, args: UpdateCycleArgs) -> Result<CycleView, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let cycle = resolve_cycle(store, &args.name)?;
            let current = cycle.name.clone();
            let start = match args.start.as_deref() {
                Some(v) => parse_day(v)?,
                None => cycle.start,
            };
            let end = match args.end.as_deref() {
                Some(v) => parse_day(v)?,
                None => cycle.end,
            };
            if end < start {
                return Err("A cycle cannot end before it starts.".into());
            }
            let mut patch = CyclePatch::default();
            if let Some(rename) = args.rename {
                let rename = rename.trim().to_string();
                if rename.is_empty() {
                    return Err("A cycle needs a name.".into());
                }
                if rename != current && store.cycles.iter().any(|c| c.name == rename) {
                    return Err(format!("A cycle named '{rename}' already exists."));
                }
                patch.name = Some(rename);
            }
            if args.start.is_some() {
                patch.start = Some(start);
            }
            if args.end.is_some() {
                patch.end = Some(end);
            }
            if let Some(closed) = args.closed {
                patch.closed = Some(closed);
            }
            let next = patch.name.clone().unwrap_or_else(|| current.clone());
            workspace.apply(Command::UpdateCycle {
                name: current,
                patch,
            });
            let cycle = workspace
                .store
                .cycles
                .iter()
                .find(|c| c.name == next)
                .ok_or_else(|| format!("There is no cycle '{next}'."))?;
            Ok(cycle_view(&workspace.store, cycle))
        })
    }

    fn do_delete_cycle(&self, args: DeleteCycleArgs) -> Result<DeletedCycle, String> {
        self.write(|workspace| {
            let name = resolve_cycle(&workspace.store, &args.name)?.name.clone();
            let issues_cleared = workspace
                .store
                .issues
                .iter()
                .filter(|i| i.cycle.as_deref() == Some(name.as_str()) && !i.deleted)
                .count();
            workspace.apply(Command::DeleteCycle { name: name.clone() });
            Ok(DeletedCycle {
                name,
                issues_cleared,
            })
        })
    }

    // ---------- documents ----------

    fn do_create_document(&self, args: CreateDocumentArgs) -> Result<DocumentDetail, String> {
        let title = args.title.trim().to_string();
        if title.is_empty() {
            return Err("A document needs a title.".into());
        }
        self.write(|workspace| {
            let team = args
                .team
                .as_deref()
                .map(|v| resolve_team(&workspace.store, v).map(|t| t.name.clone()))
                .transpose()?;
            workspace.apply(Command::CreateDocument {
                title,
                body: args.body.unwrap_or_default(),
                team,
            });
            let document = workspace
                .store
                .documents
                .last()
                .ok_or_else(|| "The document was not created.".to_string())?;
            Ok(document_detail(&workspace.store, document))
        })
    }

    fn do_update_document(&self, args: UpdateDocumentArgs) -> Result<DocumentDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            if store.document(args.id).is_none() {
                return Err(format!("There is no document with id {}.", args.id));
            }
            let mut patch = DocumentPatch::default();
            if let Some(title) = args.title {
                if title.trim().is_empty() {
                    return Err("A document needs a title.".into());
                }
                patch.title = Some(title);
            }
            if let Some(body) = args.body {
                patch.body = Some(body);
            }
            if let Some(pinned) = args.pinned {
                patch.pinned = Some(pinned);
            }
            if let Some(team) = args.team {
                patch.team = Some(match team {
                    Some(v) => Some(resolve_team(store, &v)?.name.clone()),
                    None => None,
                });
            }
            workspace.apply(Command::UpdateDocument { id: args.id, patch });
            let document = workspace
                .store
                .document(args.id)
                .ok_or_else(|| format!("There is no document with id {}.", args.id))?;
            Ok(document_detail(&workspace.store, document))
        })
    }

    fn do_delete_document(&self, args: DeleteDocumentArgs) -> Result<DeletedDocument, String> {
        self.write(|workspace| {
            if workspace.store.document(args.id).is_none() {
                return Err(format!("There is no document with id {}.", args.id));
            }
            workspace.apply(Command::DeleteDocument { id: args.id });
            Ok(DeletedDocument { id: args.id })
        })
    }

    fn do_link_document(&self, args: LinkDocumentArgs) -> Result<DocumentDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            if store.document(args.document).is_none() {
                return Err(format!("There is no document with id {}.", args.document));
            }
            let issue = resolve_issue(store, &args.key)?;
            if issue.deleted {
                return Err(format!(
                    "{} is deleted. Restore it first.",
                    issue_key(store, issue)
                ));
            }
            let number = issue.number;
            workspace.apply(Command::LinkDocument {
                document: args.document,
                number,
            });
            let document = workspace
                .store
                .document(args.document)
                .ok_or_else(|| format!("There is no document with id {}.", args.document))?;
            Ok(document_detail(&workspace.store, document))
        })
    }

    fn do_unlink_document(&self, args: LinkDocumentArgs) -> Result<DocumentDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let document = store
                .document(args.document)
                .ok_or_else(|| format!("There is no document with id {}.", args.document))?;
            let issue = resolve_issue(store, &args.key)?;
            let key = issue_key(store, issue);
            let number = issue.number;
            if !document.issues.contains(&number) {
                return Err(format!(
                    "{key} is not linked to document {}.",
                    args.document
                ));
            }
            workspace.apply(Command::UnlinkDocument {
                document: args.document,
                number,
            });
            let document = workspace
                .store
                .document(args.document)
                .ok_or_else(|| format!("There is no document with id {}.", args.document))?;
            Ok(document_detail(&workspace.store, document))
        })
    }

    // ---------- milestones ----------

    fn do_create_milestone(&self, args: CreateMilestoneArgs) -> Result<MilestoneView, String> {
        let name = args.name.trim().to_string();
        if name.is_empty() {
            return Err("A milestone needs a name.".into());
        }
        let target = args.target.as_deref().map(parse_day).transpose()?;
        self.write(|workspace| {
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            if workspace
                .store
                .milestones
                .iter()
                .any(|m| m.project == project && m.name == name)
            {
                return Err(format!(
                    "Project {project} already has a milestone '{name}'."
                ));
            }
            workspace.apply(Command::CreateMilestone {
                project: project.clone(),
                name: name.clone(),
                target,
            });
            let milestone = workspace
                .store
                .milestones
                .iter()
                .find(|m| m.project == project && m.name == name)
                .ok_or_else(|| "The milestone was not created.".to_string())?;
            Ok(milestone_view(milestone))
        })
    }

    fn do_update_milestone(&self, args: UpdateMilestoneArgs) -> Result<MilestoneView, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let project = resolve_project(store, &args.project)?.name.clone();
            let current = store
                .milestones
                .iter()
                .find(|m| m.project == project && m.name == args.name)
                .ok_or_else(|| {
                    format!(
                        "There is no milestone '{}' in project {project}.",
                        args.name
                    )
                })?;
            let target = match args.target {
                Some(Some(v)) => Some(parse_day(&v)?),
                Some(None) => None,
                None => current.target,
            };
            workspace.apply(Command::UpdateMilestone {
                project: project.clone(),
                name: args.name.clone(),
                target,
            });
            let milestone = workspace
                .store
                .milestones
                .iter()
                .find(|m| m.project == project && m.name == args.name)
                .ok_or_else(|| "The milestone was not found.".to_string())?;
            Ok(milestone_view(milestone))
        })
    }

    fn do_delete_milestone(&self, args: DeleteMilestoneArgs) -> Result<DeletedMilestone, String> {
        self.write(|workspace| {
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            if !workspace
                .store
                .milestones
                .iter()
                .any(|m| m.project == project && m.name == args.name)
            {
                return Err(format!(
                    "There is no milestone '{}' in project {project}.",
                    args.name
                ));
            }
            workspace.apply(Command::DeleteMilestone {
                project: project.clone(),
                name: args.name.clone(),
            });
            Ok(DeletedMilestone {
                project,
                name: args.name,
            })
        })
    }

    // ---------- project updates and resources ----------

    fn do_add_project_update(&self, args: AddProjectUpdateArgs) -> Result<ProjectDetail, String> {
        let body = args.body.trim().to_string();
        if body.is_empty() {
            return Err("An update needs a body.".into());
        }
        self.write(|workspace| {
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            workspace.apply(Command::AddProjectUpdate {
                project: project.clone(),
                body,
                via: args.via,
            });
            let project = workspace
                .store
                .project(&project)
                .ok_or_else(|| format!("There is no project '{project}'."))?;
            Ok(project_detail(&workspace.store, project))
        })
    }

    fn do_add_project_resource(
        &self,
        args: AddProjectResourceArgs,
    ) -> Result<ProjectDetail, String> {
        let label = args.label.trim().to_string();
        if label.is_empty() {
            return Err("A resource needs a label.".into());
        }
        self.write(|workspace| {
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            let taken = workspace
                .store
                .project(&project)
                .is_some_and(|p| p.resources.iter().any(|r| r.label == label));
            if taken {
                return Err(format!(
                    "Project {project} already has a resource '{label}'."
                ));
            }
            workspace.apply(Command::AddProjectResource {
                project: project.clone(),
                label,
                url: args.url.unwrap_or_default(),
            });
            let project = workspace
                .store
                .project(&project)
                .ok_or_else(|| format!("There is no project '{project}'."))?;
            Ok(project_detail(&workspace.store, project))
        })
    }

    fn do_remove_project_resource(
        &self,
        args: RemoveProjectResourceArgs,
    ) -> Result<ProjectDetail, String> {
        self.write(|workspace| {
            let project = resolve_project(&workspace.store, &args.project)?
                .name
                .clone();
            let known = workspace
                .store
                .project(&project)
                .is_some_and(|p| p.resources.iter().any(|r| r.label == args.label));
            if !known {
                return Err(format!(
                    "Project {project} has no resource '{}'.",
                    args.label
                ));
            }
            workspace.apply(Command::RemoveProjectResource {
                project: project.clone(),
                label: args.label,
            });
            let project = workspace
                .store
                .project(&project)
                .ok_or_else(|| format!("There is no project '{project}'."))?;
            Ok(project_detail(&workspace.store, project))
        })
    }

    // ---------- issue relations and links ----------

    fn do_add_issue_relation(&self, args: IssueRelationArgs) -> Result<IssueDetail, String> {
        let kind = parse_relation_kind(&args.kind)?;
        self.write(|workspace| {
            let store = &workspace.store;
            let issue = resolve_issue(store, &args.key)?;
            if issue.deleted {
                return Err(format!(
                    "{} is deleted. Restore it first.",
                    issue_key(store, issue)
                ));
            }
            let number = issue.number;
            let other = resolve_issue(store, &args.other)?.number;
            if other == number {
                return Err("An issue cannot relate to itself.".into());
            }
            let index = store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            if store.issues[index]
                .relations
                .iter()
                .any(|r| r.kind == kind && r.other == other)
            {
                return Err(format!(
                    "{} already has that relation to {}.",
                    args.key, args.other
                ));
            }
            workspace.apply(Command::AddRelation {
                number,
                kind,
                other,
            });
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

    fn do_remove_issue_relation(&self, args: IssueRelationArgs) -> Result<IssueDetail, String> {
        let kind = parse_relation_kind(&args.kind)?;
        self.write(|workspace| {
            let store = &workspace.store;
            let issue = resolve_issue(store, &args.key)?;
            let number = issue.number;
            let other = resolve_issue(store, &args.other)?.number;
            let index = store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            if !store.issues[index]
                .relations
                .iter()
                .any(|r| r.kind == kind && r.other == other)
            {
                return Err(format!(
                    "{} has no such relation to {}.",
                    args.key, args.other
                ));
            }
            workspace.apply(Command::RemoveRelation {
                number,
                kind,
                other,
            });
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

    fn do_add_issue_link(&self, args: AddIssueLinkArgs) -> Result<IssueDetail, String> {
        let label = args.label.trim().to_string();
        if label.is_empty() {
            return Err("A link needs a label.".into());
        }
        let url = args.url.trim().to_string();
        if url.is_empty() {
            return Err("A link needs a URL.".into());
        }
        let kind = match args.kind.as_deref() {
            Some(v) => parse_link_kind(v)?,
            None => model::LinkKind::Url,
        };
        let state = args.state.as_deref().map(parse_link_state).transpose()?;
        self.write(|workspace| {
            let store = &workspace.store;
            let issue = resolve_issue(store, &args.key)?;
            if issue.deleted {
                return Err(format!(
                    "{} is deleted. Restore it first.",
                    issue_key(store, issue)
                ));
            }
            let number = issue.number;
            let index = store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            if store.issues[index].links.iter().any(|l| l.label == label) {
                return Err(format!("{} already has a link '{label}'.", args.key));
            }
            workspace.apply(Command::AddIssueLink {
                number,
                link: model::IssueLink {
                    kind,
                    label,
                    url,
                    state,
                },
            });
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

    fn do_remove_issue_link(&self, args: RemoveIssueLinkArgs) -> Result<IssueDetail, String> {
        self.write(|workspace| {
            let store = &workspace.store;
            let issue = resolve_issue(store, &args.key)?;
            let number = issue.number;
            let index = store
                .issue_index(number)
                .ok_or_else(|| format!("There is no issue #{number}."))?;
            if !store.issues[index]
                .links
                .iter()
                .any(|l| l.label == args.label)
            {
                return Err(format!("{} has no link '{}'.", args.key, args.label));
            }
            workspace.apply(Command::RemoveIssueLink {
                number,
                label: args.label,
            });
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
        description = "Change an issue's properties, title or description. Pass clear to empty assignee, due, estimate, labels, parent, cycle or milestone. A team argument moves the issue to that team. Returns the issue as it now is."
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
        description = "Rewrite one of your own comments on an issue. The index is its position in list_comments, oldest first. Returns the comment."
    )]
    fn edit_comment(
        &self,
        Parameters(args): Parameters<EditCommentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_edit_comment(args))
    }

    #[tool(
        description = "Delete one of your own comments from an issue. The index is its position in list_comments, oldest first. Returns the removed comment."
    )]
    fn delete_comment(
        &self,
        Parameters(args): Parameters<DeleteCommentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_comment(args))
    }

    #[tool(
        description = "Add or remove your own emoji reaction on a comment. Returns the comment."
    )]
    fn toggle_reaction(
        &self,
        Parameters(args): Parameters<ToggleReactionArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_toggle_reaction(args))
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

    #[tool(description = "List the workspace initiatives with their projects and progress.")]
    fn list_initiatives(&self) -> Result<CallToolResult, ErrorData> {
        run(self.do_list_initiatives())
    }

    #[tool(
        description = "Create an initiative grouping projects under one outcome. Returns the initiative."
    )]
    fn create_initiative(
        &self,
        Parameters(args): Parameters<CreateInitiativeArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_create_initiative(args))
    }

    #[tool(
        description = "Change an initiative name, description, owner, status or target. A rename moves its projects. Returns the initiative."
    )]
    fn update_initiative(
        &self,
        Parameters(args): Parameters<UpdateInitiativeArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_initiative(args))
    }

    #[tool(
        description = "Delete an initiative. Its projects stay and simply leave it. Returns the name."
    )]
    fn delete_initiative(
        &self,
        Parameters(args): Parameters<InitiativeNameArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_initiative(args))
    }

    #[tool(description = "Add a project to an initiative. Returns the initiative.")]
    fn add_project_to_initiative(
        &self,
        Parameters(args): Parameters<InitiativeProjectArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_project_to_initiative(args))
    }

    #[tool(description = "Remove a project from an initiative. Returns the initiative.")]
    fn remove_project_from_initiative(
        &self,
        Parameters(args): Parameters<InitiativeProjectArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_remove_project_from_initiative(args))
    }

    #[tool(description = "Post an update on an initiative. Returns the initiative.")]
    fn add_initiative_update(
        &self,
        Parameters(args): Parameters<InitiativeUpdateArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_initiative_update(args))
    }

    #[tool(
        description = "List the workspace's issue workflow states (name, group, colour, default)."
    )]
    fn list_workflow_states(&self) -> Result<CallToolResult, ErrorData> {
        run(self.do_list_workflow_states())
    }

    #[tool(
        description = "Add a workflow state to the issue pipeline. Needs a name and a group (backlog, unstarted, started, completed, canceled). Returns the state."
    )]
    fn add_workflow_state(
        &self,
        Parameters(args): Parameters<AddWorkflowStateArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_workflow_state(args))
    }

    #[tool(
        description = "Change a workflow state's name, group, colour, position or default flag. A rename moves issues and saved views with it. Returns the state."
    )]
    fn update_workflow_state(
        &self,
        Parameters(args): Parameters<UpdateWorkflowStateArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_workflow_state(args))
    }

    #[tool(
        description = "Delete a workflow state. Issues in it move to another state in its group. Returns the remaining states."
    )]
    fn delete_workflow_state(
        &self,
        Parameters(args): Parameters<DeleteWorkflowStateArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_workflow_state(args))
    }

    #[tool(description = "List the workspace project labels.")]
    fn list_project_labels(&self) -> Result<CallToolResult, ErrorData> {
        run(self.do_list_project_labels())
    }

    #[tool(description = "Create a project label with an optional RGB colour. Returns the label.")]
    fn save_project_label(
        &self,
        Parameters(args): Parameters<SaveProjectLabelArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_save_project_label(args))
    }

    #[tool(
        description = "Create a cycle with a name, a first day and a last day (YYYY-MM-DD). Returns the cycle."
    )]
    fn create_cycle(
        &self,
        Parameters(args): Parameters<CreateCycleArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_create_cycle(args))
    }

    #[tool(
        description = "Change a cycle's name, dates or closed state. A rename moves the cycle on every issue in it. Returns the cycle."
    )]
    fn update_cycle(
        &self,
        Parameters(args): Parameters<UpdateCycleArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_cycle(args))
    }

    #[tool(
        description = "Delete a cycle. Its issues stay, without a cycle. Returns how many were taken out."
    )]
    fn delete_cycle(
        &self,
        Parameters(args): Parameters<DeleteCycleArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_cycle(args))
    }

    #[tool(
        description = "Create a document with a title, an optional Markdown body and an optional team. Returns the document."
    )]
    fn create_document(
        &self,
        Parameters(args): Parameters<CreateDocumentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_create_document(args))
    }

    #[tool(
        description = "Change a document's title, body, pinned flag or team. A null team removes it. Returns the document."
    )]
    fn update_document(
        &self,
        Parameters(args): Parameters<UpdateDocumentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_document(args))
    }

    #[tool(description = "Delete a document and the links to it on its issues.")]
    fn delete_document(
        &self,
        Parameters(args): Parameters<DeleteDocumentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_document(args))
    }

    #[tool(
        description = "Link a document to an issue. The issue gains a link to it and the document lists it. Returns the document."
    )]
    fn link_document(
        &self,
        Parameters(args): Parameters<LinkDocumentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_link_document(args))
    }

    #[tool(description = "Remove a document's link to an issue. Returns the document.")]
    fn unlink_document(
        &self,
        Parameters(args): Parameters<LinkDocumentArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_unlink_document(args))
    }

    #[tool(
        description = "Create a milestone in a project, with an optional target date (YYYY-MM-DD). Returns the milestone."
    )]
    fn create_milestone(
        &self,
        Parameters(args): Parameters<CreateMilestoneArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_create_milestone(args))
    }

    #[tool(
        description = "Change a milestone's target date. A null target removes it. Returns the milestone."
    )]
    fn update_milestone(
        &self,
        Parameters(args): Parameters<UpdateMilestoneArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_update_milestone(args))
    }

    #[tool(
        description = "Delete a milestone. Issues that named it lose it. Returns the milestone."
    )]
    fn delete_milestone(
        &self,
        Parameters(args): Parameters<DeleteMilestoneArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_delete_milestone(args))
    }

    #[tool(description = "Post a project status update. Returns the project with its updates.")]
    fn add_project_update(
        &self,
        Parameters(args): Parameters<AddProjectUpdateArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_project_update(args))
    }

    #[tool(
        description = "Add a resource link to a project. Returns the project with its resources."
    )]
    fn add_project_resource(
        &self,
        Parameters(args): Parameters<AddProjectResourceArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_project_resource(args))
    }

    #[tool(
        description = "Remove a resource link from a project. Returns the project with its resources."
    )]
    fn remove_project_resource(
        &self,
        Parameters(args): Parameters<RemoveProjectResourceArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_remove_project_resource(args))
    }

    #[tool(
        description = "Relate two issues: blocks, blocked_by, related or duplicate_of. The other issue says it back, and duplicate_of also moves the issue to Duplicate. Returns the issue."
    )]
    fn add_issue_relation(
        &self,
        Parameters(args): Parameters<IssueRelationArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_issue_relation(args))
    }

    #[tool(
        description = "Remove a relation between two issues, in both directions. Returns the issue."
    )]
    fn remove_issue_relation(
        &self,
        Parameters(args): Parameters<IssueRelationArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_remove_issue_relation(args))
    }

    #[tool(
        description = "Add a link to an issue: a pull request, a URL or a document. A merged pull request also moves the issue to Done. Returns the issue."
    )]
    fn add_issue_link(
        &self,
        Parameters(args): Parameters<AddIssueLinkArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_add_issue_link(args))
    }

    #[tool(description = "Remove a link from an issue. Returns the issue.")]
    fn remove_issue_link(
        &self,
        Parameters(args): Parameters<RemoveIssueLinkArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        run(self.do_remove_issue_link(args))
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
            team: None,
            due: None,
            estimate: None,
            parent: None,
            cycle: None,
            milestone: None,
            triage: None,
            remind: None,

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

    fn project_args(name: &str) -> UpdateProjectArgs {
        UpdateProjectArgs {
            name: name.into(),
            rename: None,
            description: None,
            lead: None,
            start: None,
            target: None,
            status: None,
            health: None,
            priority: None,
            members: None,
            archived: None,
            labels: None,
            clear: None,
        }
    }

    fn issue_in(server: &HoopoeServer, project: &str, title: &str) -> IssueDetail {
        let store = server.store();
        server
            .do_create_issue(CreateIssueArgs {
                title: title.into(),
                description: None,
                project: project.into(),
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

    #[test]
    fn a_null_health_clears_it() {
        let server = scratch("health-null");
        let name = server.store().projects[0].name.clone();

        let mut args = project_args(&name);
        args.health = Some(Some("At risk".into()));
        let set = server.do_update_project(args).unwrap();
        assert_eq!(set.view.health.as_deref(), Some("AtRisk"));

        let mut args = project_args(&name);
        args.health = Some(None);
        let cleared = server.do_update_project(args).unwrap();
        assert_eq!(cleared.view.health, None, "a null health clears it");

        let mut args = project_args(&name);
        args.health = Some(Some("On track".into()));
        server.do_update_project(args).unwrap();
        let mut args = project_args(&name);
        args.description = Some("Still here".into());
        let kept = server.do_update_project(args).unwrap();
        assert_eq!(
            kept.view.health.as_deref(),
            Some("OnTrack"),
            "an omitted health leaves it alone"
        );
    }

    #[test]
    fn delete_project_counts_only_live_issues() {
        let server = scratch("delete-count");
        let team = server.store().teams[0].name.clone();
        let project = server
            .do_create_project(CreateProjectArgs {
                name: "Doomed".into(),
                key: Some("DMD".into()),
                team,
                description: None,
                lead: None,
                start: None,
                target: None,
                labels: None,
            })
            .unwrap();
        issue_in(&server, &project.view.name, "Live issue");
        let dead = issue_in(&server, &project.view.name, "Trashed issue");
        server
            .do_delete_issue(DeleteIssueArgs {
                key: dead.summary.key,
            })
            .unwrap();

        let deleted = server
            .do_delete_project(DeleteProjectArgs {
                name: project.view.name.clone(),
            })
            .unwrap();
        assert_eq!(deleted.issues_moved, 1, "trashed issues are not counted");
    }

    #[test]
    fn cycles_are_created_edited_and_deleted() {
        let server = scratch("cycles");
        let created = server
            .do_create_cycle(CreateCycleArgs {
                name: "Sprint 1".into(),
                start: "2026-12-01".into(),
                end: "2026-12-14".into(),
            })
            .unwrap();
        assert_eq!(created.name, "Sprint 1");
        assert!(!created.closed);

        let issue = create(&server, "Cycle issue");
        let mut args = update_args(&issue.summary.key);
        args.cycle = Some("Sprint 1".into());
        let scheduled = server.do_update_issue(args).unwrap();
        assert_eq!(scheduled.summary.cycle.as_deref(), Some("Sprint 1"));

        let updated = server
            .do_update_cycle(UpdateCycleArgs {
                name: "Sprint 1".into(),
                rename: Some("Sprint 1b".into()),
                start: None,
                end: Some("2026-12-20".into()),
                closed: Some(true),
            })
            .unwrap();
        assert_eq!(updated.name, "Sprint 1b");
        assert_eq!(updated.end, "2026-12-20");
        assert!(updated.closed);
        assert_eq!(updated.issues, 1, "the issue followed the rename");
        let read = server
            .do_get_issue(GetIssueArgs {
                key: issue.summary.key.clone(),
            })
            .unwrap();
        assert_eq!(read.summary.cycle.as_deref(), Some("Sprint 1b"));

        let deleted = server
            .do_delete_cycle(DeleteCycleArgs {
                name: "Sprint 1b".into(),
            })
            .unwrap();
        assert_eq!(deleted.issues_cleared, 1);
        let read = server
            .do_get_issue(GetIssueArgs {
                key: issue.summary.key,
            })
            .unwrap();
        assert_eq!(read.summary.cycle, None);

        let err = server
            .do_create_cycle(CreateCycleArgs {
                name: "Backwards".into(),
                start: "2026-12-20".into(),
                end: "2026-12-01".into(),
            })
            .unwrap_err();
        assert!(err.contains("end before it starts"), "unexpected: {err}");
    }

    #[test]
    fn documents_are_created_linked_and_deleted() {
        let server = scratch("documents");
        let team = server.store().teams[0].name.clone();
        let document = server
            .do_create_document(CreateDocumentArgs {
                title: "Runbook".into(),
                body: Some("# Runbook".into()),
                team: Some(team.clone()),
            })
            .unwrap();
        assert_eq!(document.summary.title, "Runbook");
        assert_eq!(document.summary.team.as_deref(), Some(team.as_str()));

        let issue = create(&server, "Documented issue");
        let linked = server
            .do_link_document(LinkDocumentArgs {
                document: document.summary.id,
                key: issue.summary.key.clone(),
            })
            .unwrap();
        assert_eq!(linked.summary.issues, vec![issue.summary.key.clone()]);
        let read = server
            .do_get_issue(GetIssueArgs {
                key: issue.summary.key.clone(),
            })
            .unwrap();
        assert!(read.links.iter().any(|l| l.label == "Runbook"));

        let updated = server
            .do_update_document(UpdateDocumentArgs {
                id: document.summary.id,
                title: Some("Runbook v2".into()),
                body: None,
                pinned: Some(true),
                team: Some(None),
            })
            .unwrap();
        assert_eq!(updated.summary.title, "Runbook v2");
        assert!(updated.summary.pinned);
        assert_eq!(updated.summary.team, None);

        let unlinked = server
            .do_unlink_document(LinkDocumentArgs {
                document: document.summary.id,
                key: issue.summary.key.clone(),
            })
            .unwrap();
        assert!(unlinked.summary.issues.is_empty());
        let read = server
            .do_get_issue(GetIssueArgs {
                key: issue.summary.key,
            })
            .unwrap();
        assert!(read.links.is_empty());

        server
            .do_delete_document(DeleteDocumentArgs {
                id: document.summary.id,
            })
            .unwrap();
        let err = server
            .do_get_document(GetDocumentArgs {
                id: Some(document.summary.id),
                title: None,
            })
            .unwrap_err();
        assert!(err.contains("no document"), "unexpected: {err}");
    }

    #[test]
    fn milestones_are_created_edited_and_deleted() {
        let server = scratch("milestones");
        let project = server.store().projects[0].name.clone();
        let created = server
            .do_create_milestone(CreateMilestoneArgs {
                project: project.clone(),
                name: "Launch".into(),
                target: Some("2027-01-15".into()),
            })
            .unwrap();
        assert_eq!(created.target.as_deref(), Some("2027-01-15"));

        let issue = create(&server, "Milestoned issue");
        let mut args = update_args(&issue.summary.key);
        args.milestone = Some("Launch".into());
        let set = server.do_update_issue(args).unwrap();
        assert_eq!(set.summary.milestone.as_deref(), Some("Launch"));

        let moved = server
            .do_update_milestone(UpdateMilestoneArgs {
                project: project.clone(),
                name: "Launch".into(),
                target: Some(Some("2027-02-01".into())),
            })
            .unwrap();
        assert_eq!(moved.target.as_deref(), Some("2027-02-01"));
        let cleared = server
            .do_update_milestone(UpdateMilestoneArgs {
                project: project.clone(),
                name: "Launch".into(),
                target: Some(None),
            })
            .unwrap();
        assert_eq!(cleared.target, None);

        server
            .do_delete_milestone(DeleteMilestoneArgs {
                project,
                name: "Launch".into(),
            })
            .unwrap();
        let read = server
            .do_get_issue(GetIssueArgs {
                key: issue.summary.key,
            })
            .unwrap();
        assert_eq!(
            read.summary.milestone, None,
            "a deleted milestone leaves the issue"
        );
    }

    #[test]
    fn relations_and_links_round_trip() {
        let server = scratch("relations");
        let a = create(&server, "Blocker");
        let b = create(&server, "Blocked");

        let related = server
            .do_add_issue_relation(IssueRelationArgs {
                key: a.summary.key.clone(),
                kind: "blocks".into(),
                other: b.summary.key.clone(),
            })
            .unwrap();
        assert!(related
            .relations
            .iter()
            .any(|r| r.kind == "Blocks" && r.issue == b.summary.key));
        let back = server
            .do_get_issue(GetIssueArgs {
                key: b.summary.key.clone(),
            })
            .unwrap();
        assert!(back
            .relations
            .iter()
            .any(|r| r.kind == "BlockedBy" && r.issue == a.summary.key));

        let removed = server
            .do_remove_issue_relation(IssueRelationArgs {
                key: a.summary.key.clone(),
                kind: "blocks".into(),
                other: b.summary.key.clone(),
            })
            .unwrap();
        assert!(removed.relations.is_empty());
        let back = server
            .do_get_issue(GetIssueArgs {
                key: b.summary.key.clone(),
            })
            .unwrap();
        assert!(back.relations.is_empty());

        let linked = server
            .do_add_issue_link(AddIssueLinkArgs {
                key: b.summary.key.clone(),
                label: "PR #12".into(),
                url: "https://example.com/pr/12".into(),
                kind: Some("pull_request".into()),
                state: Some("merged".into()),
            })
            .unwrap();
        assert!(linked.links.iter().any(|l| l.label == "PR #12"));
        assert_eq!(
            linked.summary.status, "Done",
            "a merged pull request closes the issue"
        );

        let unlinked = server
            .do_remove_issue_link(RemoveIssueLinkArgs {
                key: b.summary.key,
                label: "PR #12".into(),
            })
            .unwrap();
        assert!(unlinked.links.is_empty());
    }

    #[test]
    fn estimates_are_validated_against_the_team_scale() {
        let server = scratch("estimate-scale");
        let team = server.store().teams[0].name.clone();
        server
            .write(|workspace| {
                workspace.apply(Command::UpdateTeam {
                    name: team.clone(),
                    estimate_scale: Some("tshirt".into()),
                });
                Ok(())
            })
            .unwrap();
        let issue = create(&server, "Sized issue");
        let mut args = update_args(&issue.summary.key);
        args.estimate = Some(3);
        let sized = server.do_update_issue(args).unwrap();
        assert_eq!(sized.summary.estimate, Some(3), "a T-shirt scale takes 1-5");

        let mut args = update_args(&issue.summary.key);
        args.estimate = Some(8);
        let err = server.do_update_issue(args).unwrap_err();
        assert!(err.contains("must be one of"), "unexpected: {err}");
    }

    #[test]
    fn initiatives_group_projects() {
        let server = scratch("initiatives");
        let project = server.store().projects[0].name.clone();
        let ini = server
            .do_create_initiative(CreateInitiativeArgs {
                name: "Ship v1".into(),
                description: Some("First release".into()),
                owner: Some("me".into()),
                target: Some("2027-03-01".into()),
            })
            .unwrap();
        assert_eq!(ini.name, "Ship v1");
        assert_eq!(ini.target.as_deref(), Some("2027-03-01"));
        assert!(ini.owner.is_some());

        let with_project = server
            .do_add_project_to_initiative(InitiativeProjectArgs {
                initiative: "Ship v1".into(),
                project,
            })
            .unwrap();
        assert_eq!(with_project.projects.len(), 1);

        let updated = server
            .do_add_initiative_update(InitiativeUpdateArgs {
                initiative: "Ship v1".into(),
                body: "Kicked off".into(),
            })
            .unwrap();
        assert_eq!(
            updated.updates.last().map(|u| u.body.as_str()),
            Some("Kicked off")
        );

        let renamed = server
            .do_update_initiative(UpdateInitiativeArgs {
                name: "Ship v1".into(),
                rename: Some("Ship v2".into()),
                description: None,
                owner: Some(None),
                status: None,
                target: None,
                clear: None,
            })
            .unwrap();
        assert_eq!(renamed.name, "Ship v2");
        assert_eq!(renamed.owner, None);

        let err = server
            .do_update_initiative(UpdateInitiativeArgs {
                name: "Ship v2".into(),
                rename: None,
                description: None,
                owner: None,
                status: None,
                target: None,
                clear: Some(vec!["bogus".into()]),
            })
            .unwrap_err();
        assert!(err.contains("Cannot clear"), "unexpected: {err}");

        let deleted = server
            .do_delete_initiative(InitiativeNameArgs {
                initiative: "Ship v2".into(),
            })
            .unwrap();
        assert_eq!(deleted.name, "Ship v2");
        assert!(server.do_list_initiatives().unwrap().initiatives.is_empty());
    }

    #[test]
    fn custom_workflow_states_flow_through_issues() {
        let server = scratch("workflow-states");
        let states = server.do_list_workflow_states().unwrap();
        assert_eq!(
            states.workflow_states.len(),
            7,
            "the seven built-ins seed the set"
        );
        assert!(states
            .workflow_states
            .iter()
            .any(|s| s.name == "Todo" && s.default));

        let qa = server
            .do_add_workflow_state(AddWorkflowStateArgs {
                name: "QA".into(),
                group: "started".into(),
                rgb: None,
            })
            .unwrap();
        assert_eq!(qa.group, "Started");
        let rename = server
            .do_update_workflow_state(UpdateWorkflowStateArgs {
                name: "QA".into(),
                rename: Some("Quality".into()),
                group: None,
                rgb: None,
                position: None,
                default: None,
            })
            .unwrap();
        assert_eq!(rename.name, "Quality");

        let team = server.store().teams[0].name.clone();
        let project = server.store().projects[0].name.clone();
        let issue = server
            .do_create_issue(CreateIssueArgs {
                title: "Custom status issue".into(),
                description: None,
                project,
                team,
                status: Some("Quality".into()),
                priority: None,
                labels: None,
                assignee: None,
                parent: None,
                triage: None,
            })
            .unwrap();
        assert_eq!(issue.summary.status, "Quality");

        let listed = server
            .do_list_issues(ListIssuesArgs {
                status: Some("Quality".into()),
                ..list_args(None)
            })
            .unwrap();
        assert!(listed.iter().any(|i| i.status == "Quality"));

        let err = server
            .do_update_issue(UpdateIssueArgs {
                status: Some("Nonexistent".into()),
                ..update_args(&issue.summary.key)
            })
            .unwrap_err();
        assert!(err.contains("Unknown status"), "unexpected: {err}");
    }

    #[test]
    fn project_labels_are_created_and_applied() {
        let server = scratch("project-labels");
        let team = server.store().teams[0].name.clone();
        let label = server
            .do_save_project_label(SaveProjectLabelArgs {
                name: "Q4".into(),
                rgb: Some(vec![20, 30, 40]),
            })
            .unwrap();
        assert_eq!(label.name, "Q4");
        let err = server
            .do_save_project_label(SaveProjectLabelArgs {
                name: "Q4".into(),
                rgb: None,
            })
            .unwrap_err();
        assert!(err.contains("already exists"), "unexpected: {err}");

        let project = server
            .do_create_project(CreateProjectArgs {
                name: "Labelled".into(),
                key: Some("LB".into()),
                team,
                description: None,
                lead: None,
                start: None,
                target: None,
                labels: Some(vec!["Q4".into()]),
            })
            .unwrap();
        assert_eq!(project.view.labels, vec!["Q4".to_string()]);

        let bad = server
            .do_update_project(UpdateProjectArgs {
                labels: Some(vec!["Nope".into()]),
                ..project_args(&project.view.name)
            })
            .unwrap_err();
        assert!(bad.contains("Unknown project label"), "unexpected: {bad}");
    }

    #[test]
    fn an_issue_moves_to_another_team() {
        let server = scratch("move-team");
        server
            .write(|workspace| {
                workspace.apply(Command::CreateTeam {
                    name: "Platform".into(),
                    key: "PLT".into(),
                    rgb: Some((120, 90, 200)),
                });
                Ok(())
            })
            .unwrap();
        let issue = create(&server, "Movable issue");
        assert!(issue.summary.key.starts_with("DSN-") || !issue.summary.key.contains("-"));
        let mut args = update_args(&issue.summary.key);
        args.team = Some("Platform".into());
        let moved = server.do_update_issue(args).unwrap();
        assert_eq!(moved.summary.team, "Platform");
        assert_eq!(
            moved.summary.key,
            format!("PLT-{}", moved.summary.number),
            "the key takes the new team's prefix"
        );

        let err = server
            .do_update_issue(UpdateIssueArgs {
                team: Some("No Such Team".into()),
                ..update_args(&moved.summary.key)
            })
            .unwrap_err();
        assert!(err.contains("Unknown team"), "unexpected: {err}");
    }

    #[test]
    fn a_comment_is_edited_and_deleted() {
        let server = scratch("edit-comment");
        let issue = create(&server, "Commented issue");
        let added = server
            .do_add_comment(AddCommentArgs {
                key: issue.summary.key.clone(),
                body: "First".into(),
            })
            .unwrap();
        assert_eq!(added.index, 0);

        let edited = server
            .do_edit_comment(EditCommentArgs {
                key: issue.summary.key.clone(),
                index: 0,
                body: "Rewritten".into(),
            })
            .unwrap();
        assert_eq!(edited.body, "Rewritten");

        let listed = server
            .do_list_comments(ListCommentsArgs {
                key: issue.summary.key.clone(),
            })
            .unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].body, "Rewritten");

        let key = issue.summary.key.clone();
        server
            .do_delete_comment(DeleteCommentArgs {
                key: key.clone(),
                index: 0,
            })
            .unwrap();
        let listed = server
            .do_list_comments(ListCommentsArgs { key: key.clone() })
            .unwrap();
        assert!(listed.is_empty());

        let err = server
            .do_edit_comment(EditCommentArgs {
                key,
                index: 0,
                body: "Gone".into(),
            })
            .unwrap_err();
        assert!(err.contains("no comment"), "unexpected: {err}");
    }

    #[test]
    fn project_updates_and_resources_round_trip() {
        let server = scratch("project-detail");
        let project = server.store().projects[0].name.clone();

        let updated = server
            .do_add_project_update(AddProjectUpdateArgs {
                project: project.clone(),
                body: "First update".into(),
                via: Some("MCP".into()),
            })
            .unwrap();
        assert_eq!(
            updated.updates.last().map(|u| u.body.as_str()),
            Some("First update")
        );
        assert_eq!(
            updated.updates.last().and_then(|u| u.via.as_deref()),
            Some("MCP")
        );

        let with_resource = server
            .do_add_project_resource(AddProjectResourceArgs {
                project: project.clone(),
                label: "Figma".into(),
                url: Some("https://figma.com/x".into()),
            })
            .unwrap();
        assert!(with_resource.resources.iter().any(|r| r.label == "Figma"));

        let err = server
            .do_add_project_resource(AddProjectResourceArgs {
                project: project.clone(),
                label: "Figma".into(),
                url: None,
            })
            .unwrap_err();
        assert!(err.contains("already has a resource"), "unexpected: {err}");

        let removed = server
            .do_remove_project_resource(RemoveProjectResourceArgs {
                project,
                label: "Figma".into(),
            })
            .unwrap();
        assert!(!removed.resources.iter().any(|r| r.label == "Figma"));
    }
}
