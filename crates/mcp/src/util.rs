//! Turning the workspace's own types into small, stable JSON shapes for a
//! client, and reading the names a person would type back into them.

use crate::views::*;
use hoopoe::model::{self, Cycle, Document, Issue, Member, Priority, Project, Store, Team};

/// Status and priority names are written the way the app shows them, so the
/// same spelling works whether the space is there or not.
fn normalise(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// A status name resolved against the workspace's own workflow states.
pub fn resolve_status(store: &Store, value: &str) -> Result<String, String> {
    let wanted = normalise(value);
    store
        .workflow_states
        .iter()
        .find(|s| normalise(&s.name) == wanted)
        .map(|s| s.name.clone())
        .ok_or_else(|| {
            format!(
                "Unknown status '{value}'. Use one of: {}.",
                store
                    .workflow_states
                    .iter()
                    .map(|s| s.name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        })
}

pub fn parse_priority(value: &str) -> Result<Priority, String> {
    let wanted = normalise(value);
    Priority::ALL
        .into_iter()
        .find(|p| normalise(p.label()) == wanted)
        .ok_or_else(|| {
            format!(
                "Unknown priority '{value}'. Use one of: {}.",
                Priority::ALL
                    .iter()
                    .map(|p| p.label())
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        })
}

pub fn parse_health(value: &str) -> Result<model::ProjectHealth, String> {
    match normalise(value).as_str() {
        "ontrack" => Ok(model::ProjectHealth::OnTrack),
        "atrisk" => Ok(model::ProjectHealth::AtRisk),
        "offtrack" => Ok(model::ProjectHealth::OffTrack),
        _ => Err(format!(
            "Unknown health '{value}'. Use On track, At risk or Off track."
        )),
    }
}

pub fn parse_relation_kind(value: &str) -> Result<model::RelationKind, String> {
    match normalise(value).as_str() {
        "blocks" => Ok(model::RelationKind::Blocks),
        "blockedby" => Ok(model::RelationKind::BlockedBy),
        "related" => Ok(model::RelationKind::Related),
        "duplicateof" | "duplicate" => Ok(model::RelationKind::DuplicateOf),
        _ => Err(format!(
            "Unknown relation kind '{value}'. Use blocks, blocked_by, related or duplicate_of."
        )),
    }
}

pub fn parse_link_kind(value: &str) -> Result<model::LinkKind, String> {
    match normalise(value).as_str() {
        "pullrequest" | "pr" | "pull" => Ok(model::LinkKind::PullRequest),
        "url" | "link" | "web" => Ok(model::LinkKind::Url),
        "document" | "doc" => Ok(model::LinkKind::Document),
        _ => Err(format!(
            "Unknown link kind '{value}'. Use pull_request, url or document."
        )),
    }
}

pub fn parse_link_state(value: &str) -> Result<model::LinkState, String> {
    match normalise(value).as_str() {
        "open" => Ok(model::LinkState::Open),
        "merged" => Ok(model::LinkState::Merged),
        "closed" => Ok(model::LinkState::Closed),
        _ => Err(format!(
            "Unknown link state '{value}'. Use open, merged or closed."
        )),
    }
}

/// A due date as `YYYY-MM-DD`, or the day number the store uses.
pub fn parse_day(value: &str) -> Result<i64, String> {
    let text = value.trim();
    if let Ok(number) = text.parse::<i64>() {
        return Ok(number);
    }
    let parts: Vec<&str> = text.split('-').collect();
    if parts.len() == 3 {
        let (Ok(year), Ok(month), Ok(day)) = (
            parts[0].parse::<i32>(),
            parts[1].parse::<u32>(),
            parts[2].parse::<u32>(),
        ) else {
            return Err(format!("'{value}' is not a date. Use YYYY-MM-DD."));
        };
        if (1..=12).contains(&month) && (1..=model::days_in_month(year, month)).contains(&day) {
            return Ok(model::days_from_civil(year, month, day));
        }
    }
    Err(format!("'{value}' is not a date. Use YYYY-MM-DD."))
}

pub fn iso(days: i64) -> String {
    model::iso_day(days)
}

pub fn resolve_team<'a>(store: &'a Store, value: &str) -> Result<&'a Team, String> {
    let wanted = normalise(value);
    store
        .teams
        .iter()
        .find(|t| normalise(&t.name) == wanted || normalise(&t.key) == wanted)
        .ok_or_else(|| {
            format!(
                "Unknown team '{value}'. Teams: {}.",
                store
                    .teams
                    .iter()
                    .map(|t| format!("{} ({})", t.name, t.key))
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        })
}

pub fn resolve_project<'a>(store: &'a Store, value: &str) -> Result<&'a Project, String> {
    let wanted = normalise(value);
    store
        .projects
        .iter()
        .find(|p| normalise(&p.name) == wanted || normalise(&p.key) == wanted)
        .ok_or_else(|| {
            format!(
                "Unknown project '{value}'. Projects: {}.",
                store
                    .projects
                    .iter()
                    .map(|p| p.name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        })
}

pub fn resolve_member<'a>(store: &'a Store, value: &str) -> Result<&'a Member, String> {
    if normalise(value) == "me" {
        return resolve_member(store, &store.me.clone());
    }
    let wanted = normalise(value);
    store
        .members
        .iter()
        .find(|m| {
            normalise(&m.name) == wanted
                || normalise(&m.initials) == wanted
                || normalise(&m.handle) == wanted
        })
        .ok_or_else(|| {
            format!(
                "Unknown member '{value}'. Members: {}.",
                store
                    .members
                    .iter()
                    .map(|m| m.name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        })
}

pub fn resolve_cycle<'a>(store: &'a Store, value: &str) -> Result<&'a Cycle, String> {
    let wanted = normalise(value);
    store
        .cycles
        .iter()
        .find(|c| normalise(&c.name) == wanted)
        .ok_or_else(|| {
            let names: Vec<&str> = store.cycles.iter().map(|c| c.name.as_str()).collect();
            if names.is_empty() {
                "There are no cycles in this workspace.".to_string()
            } else {
                format!("Unknown cycle '{value}'. Cycles: {}.", names.join(", "))
            }
        })
}

pub fn team_key(store: &Store, issue: &Issue) -> String {
    store
        .teams
        .iter()
        .find(|t| t.name == issue.team)
        .map(|t| t.key.clone())
        .unwrap_or_default()
}

pub fn issue_key(store: &Store, issue: &Issue) -> String {
    let key = team_key(store, issue);
    if key.is_empty() {
        format!("#{}", issue.number)
    } else {
        issue.key(&key)
    }
}

/// `DSN-2`, `#2` or `2`; a prefix that names a different team is refused so a
/// typo cannot edit the wrong issue.
pub fn resolve_issue<'a>(store: &'a Store, value: &str) -> Result<&'a Issue, String> {
    let text = value.trim().trim_start_matches('#');
    let (prefix, number) = match text.rsplit_once('-') {
        Some((prefix, number)) => (Some(prefix), number),
        None => (None, text),
    };
    let number: u32 = number
        .parse()
        .map_err(|_| format!("'{value}' is not an issue key. Use a key like DSN-2."))?;
    let issue = store
        .issues
        .iter()
        .find(|i| i.number == number)
        .ok_or_else(|| format!("There is no issue #{number}."))?;
    if let Some(prefix) = prefix {
        let team = resolve_team(store, prefix)?;
        if team.name != issue.team {
            return Err(format!(
                "{} belongs to team {}, not {}.",
                issue_key(store, issue),
                issue.team,
                team.name
            ));
        }
    }
    Ok(issue)
}

pub fn issue_summary(store: &Store, issue: &Issue) -> IssueSummary {
    IssueSummary {
        key: issue_key(store, issue),
        number: issue.number,
        title: issue.title.clone(),
        description: issue.description.clone(),
        status: issue.status.clone(),
        priority: issue.priority.label().into(),
        team: issue.team.clone(),
        project: issue.project.clone(),
        assignee: issue.assignee.clone(),
        labels: issue.labels.clone(),
        parent: issue.parent.map(|number| {
            store
                .issue_index(number)
                .map(|i| issue_key(store, &store.issues[i]))
                .unwrap_or_else(|| format!("#{number}"))
        }),
        cycle: issue.cycle.clone(),
        milestone: issue.milestone.clone(),
        remind: issue.remind.map(iso),
        due: issue.due.map(iso),
        estimate: issue.estimate,
        created: iso(issue.created),
        updated: iso(issue.updated),
        deleted: issue.deleted,
        triage: issue.triage,
        comment_count: issue.comments.len(),
    }
}

pub fn issue_detail(store: &Store, issue: &Issue) -> IssueDetail {
    IssueDetail {
        summary: issue_summary(store, issue),
        creator: issue.creator.clone(),
        subscribers: issue.subscribers.clone(),
        links: issue
            .links
            .iter()
            .map(|l| LinkView {
                kind: format!("{:?}", l.kind),
                label: l.label.clone(),
                url: l.url.clone(),
                state: l.state.map(|s| format!("{s:?}")),
            })
            .collect(),
        relations: issue
            .relations
            .iter()
            .map(|r| RelationView {
                kind: format!("{:?}", r.kind),
                issue: store
                    .issue_index(r.other)
                    .map(|i| issue_key(store, &store.issues[i]))
                    .unwrap_or_else(|| format!("#{}", r.other)),
            })
            .collect(),
        comments: issue
            .comments
            .iter()
            .enumerate()
            .map(|(index, c)| CommentView {
                index,
                author: c.author.clone(),
                body: c.body.clone(),
                day: iso(c.day),
                attachment: c.attachment.as_ref().map(|a| a.name.clone()),
                reactions: c
                    .reactions
                    .iter()
                    .map(|r| ReactionView {
                        emoji: r.emoji.clone(),
                        people: r.people.clone(),
                    })
                    .collect(),
            })
            .collect(),
    }
}

pub fn project_view(store: &Store, project: &Project) -> ProjectView {
    let issues: Vec<&Issue> = store
        .issues
        .iter()
        .filter(|i| i.project == project.name && !i.deleted)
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
                            hoopoe::model::StatusGroup::Completed
                                | hoopoe::model::StatusGroup::Canceled
                        )
                    })
        })
        .count();
    ProjectView {
        name: project.name.clone(),
        key: project.key.clone(),
        description: project.description.clone(),
        status: project.status.clone(),
        health: project.health.map(|h| format!("{h:?}")),
        priority: project.priority.label().into(),
        lead: project.lead.clone(),
        team: project.team.clone(),
        start: project.start.map(iso),
        target: project.target.map(iso),
        issues: issues.len(),
        completed,
        archived: project.archived,
        labels: project.labels.clone(),
    }
}

pub fn project_detail(store: &Store, project: &Project) -> ProjectDetail {
    ProjectDetail {
        view: project_view(store, project),
        members: project.members.clone(),
        milestones: store
            .milestones
            .iter()
            .filter(|m| m.project == project.name)
            .map(|m| MilestoneView {
                name: m.name.clone(),
                target: m.target.map(iso),
            })
            .collect(),
        resources: project
            .resources
            .iter()
            .map(|r| ResourceView {
                label: r.label.clone(),
                url: r.url.clone(),
            })
            .collect(),
        updates: project
            .updates
            .iter()
            .map(|u| UpdateView {
                author: u.author.clone(),
                body: u.body.clone(),
                day: iso(u.day),
                via: u.via.clone(),
            })
            .collect(),
    }
}

pub fn milestone_view(milestone: &model::Milestone) -> MilestoneView {
    MilestoneView {
        name: milestone.name.clone(),
        target: milestone.target.map(iso),
    }
}

pub fn cycle_view(store: &Store, cycle: &Cycle) -> CycleView {
    CycleView {
        name: cycle.name.clone(),
        start: iso(cycle.start),
        end: iso(cycle.end),
        closed: cycle.closed,
        state: cycle.status_label(),
        issues: store
            .issues
            .iter()
            .filter(|i| i.cycle.as_deref() == Some(cycle.name.as_str()) && !i.deleted)
            .count(),
    }
}

pub fn document_summary(store: &Store, document: &Document) -> DocumentSummary {
    DocumentSummary {
        id: document.id,
        title: document.title.clone(),
        author: document.author.clone(),
        created: iso(document.created),
        updated: iso(document.updated),
        pinned: document.pinned,
        team: document.team.clone(),
        issues: document
            .issues
            .iter()
            .filter_map(|number| {
                store
                    .issue_index(*number)
                    .map(|i| issue_key(store, &store.issues[i]))
            })
            .collect(),
    }
}

pub fn document_detail(store: &Store, document: &Document) -> DocumentDetail {
    DocumentDetail {
        summary: document_summary(store, document),
        body: document.body.clone(),
    }
}
