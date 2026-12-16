use serde::{Deserialize, Serialize};

// ---------- date helpers (no chrono dependency) ----------

pub fn today_days() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| (d.as_secs() / 86_400) as i64)
        .unwrap_or(20_000)
}

/// Howard Hinnant's civil_from_days.
fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = if m <= 2 { y + 1 } else { y };
    (y as i32, m, d)
}

const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

pub const MONTH_NAMES: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

/// Howard Hinnant's days_from_civil: the inverse of `civil_from_days`, used by
/// the due-date calendar to turn a clicked day back into a day number.
pub fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y as i64 - 1 } else { y as i64 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = if m > 2 { m as i64 - 3 } else { m as i64 + 9 };
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// 0 = Monday … 6 = Sunday.
pub fn weekday(days: i64) -> u32 {
    (((days + 3) % 7 + 7) % 7) as u32
}

pub fn year_month(days: i64) -> (i32, u32) {
    let (y, m, _) = civil_from_days(days);
    (y, m)
}

pub fn day_of_month(days: i64) -> u32 {
    civil_from_days(days).2
}

/// Number of days in a month.
pub fn days_in_month(y: i32, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ => {
            let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
            if leap {
                29
            } else {
                28
            }
        }
    }
}

/// The day as `YYYY-MM-DD`, so a date can leave the app and come back.
pub fn iso_day(days: i64) -> String {
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn format_day(days: i64) -> String {
    let (_, m, d) = civil_from_days(days);
    format!("{} {}", MONTHS[(m as usize - 1).min(11)], d)
}

pub fn short_day(days: i64) -> String {
    let today = today_days();
    match days - today {
        0 => "Today".into(),
        1 => "Tomorrow".into(),
        -1 => "Yesterday".into(),
        n if (2..=6).contains(&n) => format!("In {} days", n),
        _ => format_day(days),
    }
}

/// One label for a whole due-date column: a word inside the week, a date
/// beyond it, so the column reads as one kind of thing rather than a mix.
pub fn due_label(days: i64) -> String {
    let today = today_days();
    let n = days - today;
    match n {
        0 => "Today".into(),
        1 => "Tomorrow".into(),
        -1 => "Yesterday".into(),
        n if (2..=7).contains(&n) => format!("In {} days", n),
        n if (-7..0).contains(&n) => format!("{} days ago", -n),
        _ => format_day(days),
    }
}

// ---------- domain ----------

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Status {
    Backlog,
    Todo,
    InProgress,
    InReview,
    Done,
    Canceled,
    Duplicate,
}

impl Status {
    pub fn label(self) -> &'static str {
        match self {
            Status::Backlog => "Backlog",
            Status::Todo => "Todo",
            Status::InProgress => "In Progress",
            Status::InReview => "In Review",
            Status::Done => "Done",
            Status::Canceled => "Canceled",
            Status::Duplicate => "Duplicate",
        }
    }
    pub fn order(self) -> u8 {
        match self {
            Status::InProgress => 0,
            Status::InReview => 1,
            Status::Todo => 2,
            Status::Backlog => 3,
            Status::Done => 4,
            Status::Canceled => 5,
            Status::Duplicate => 6,
        }
    }
    pub fn rgb(self) -> (u8, u8, u8) {
        match self {
            Status::Backlog => (120, 122, 128),
            Status::Todo => (150, 152, 158),
            Status::InProgress => (240, 186, 64),
            Status::InReview => (90, 168, 230),
            Status::Done => (120, 110, 235),
            Status::Canceled => (110, 112, 118),
            Status::Duplicate => (110, 112, 118),
        }
    }
    pub const ALL: [Status; 7] = [
        Status::Backlog,
        Status::Todo,
        Status::InProgress,
        Status::InReview,
        Status::Done,
        Status::Canceled,
        Status::Duplicate,
    ];
    /// The workflow group the built-in status belongs to.
    pub fn group(self) -> StatusGroup {
        match self {
            Status::Backlog => StatusGroup::Backlog,
            Status::Todo => StatusGroup::Unstarted,
            Status::InProgress | Status::InReview => StatusGroup::Started,
            Status::Done => StatusGroup::Completed,
            Status::Canceled | Status::Duplicate => StatusGroup::Canceled,
        }
    }
}

/// The five groups every workflow state falls into, which is what a board's
/// "status type" grouping and completion counts read.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum StatusGroup {
    Backlog,
    Unstarted,
    Started,
    Completed,
    Canceled,
}

impl StatusGroup {
    pub fn label(self) -> &'static str {
        match self {
            StatusGroup::Backlog => "Backlog",
            StatusGroup::Unstarted => "Unstarted",
            StatusGroup::Started => "Started",
            StatusGroup::Completed => "Completed",
            StatusGroup::Canceled => "Canceled",
        }
    }
    pub const ALL: [StatusGroup; 5] = [
        StatusGroup::Backlog,
        StatusGroup::Unstarted,
        StatusGroup::Started,
        StatusGroup::Completed,
        StatusGroup::Canceled,
    ];
}

/// One workflow state a team works with: a name in one of the five groups, its
/// own colour and board position, and whether it is the state a new issue
/// starts in. The built-in seven ship as the default set; a workspace can add,
/// rename, recolour, reorder and delete them.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct WorkflowState {
    pub name: String,
    pub group: StatusGroup,
    #[serde(default)]
    pub rgb: (u8, u8, u8),
    #[serde(default)]
    pub position: u32,
    #[serde(default)]
    pub default: bool,
}

impl WorkflowState {
    /// The default set a new workspace starts with: the built-in seven, in
    /// list order, with Todo as the state a new issue opens in.
    pub fn defaults() -> Vec<WorkflowState> {
        Status::ALL
            .iter()
            .enumerate()
            .map(|(at, s)| WorkflowState {
                name: s.label().to_string(),
                group: s.group(),
                rgb: s.rgb(),
                position: at as u32,
                default: *s == Status::Todo,
            })
            .collect()
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug, Default)]
pub enum Priority {
    #[default]
    None,
    Urgent,
    High,
    Medium,
    Low,
}

impl Priority {
    pub fn label(self) -> &'static str {
        match self {
            Priority::None => "No priority",
            Priority::Urgent => "Urgent",
            Priority::High => "High",
            Priority::Medium => "Medium",
            Priority::Low => "Low",
        }
    }
    pub fn order(self) -> u8 {
        match self {
            Priority::Urgent => 0,
            Priority::High => 1,
            Priority::Medium => 2,
            Priority::Low => 3,
            Priority::None => 4,
        }
    }
    pub const ALL: [Priority; 5] = [
        Priority::None,
        Priority::Urgent,
        Priority::High,
        Priority::Medium,
        Priority::Low,
    ];
}

/// A custom emoji: a name and the character shown for it.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct CustomEmoji {
    pub name: String,
    pub glyph: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Label {
    pub name: String,
    pub rgb: (u8, u8, u8),
    /// What the label is for, shown in the settings table.
    #[serde(default)]
    pub description: String,
    /// The group the label sits under, when it has one.
    #[serde(default)]
    pub group: Option<String>,
    /// The day the label was made.
    #[serde(default)]
    pub created: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Member {
    pub name: String,
    pub initials: String,
    pub rgb: (u8, u8, u8),
    /// The handle the sidebar switcher shows, e.g. `s.moosa`.
    #[serde(default)]
    pub handle: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Team {
    pub name: String,
    pub key: String,
    pub rgb: (u8, u8, u8),
    /// The estimate scale the team uses: none, fibonacci, exponential, linear
    /// or tshirt.
    #[serde(default = "default_estimate_scale")]
    pub estimate_scale: String,
}

pub fn default_estimate_scale() -> String {
    "fibonacci".into()
}

/// The points a scale offers, in order. A scale the store does not know falls
/// back to Fibonacci so an old file still opens with working menus.
pub fn estimate_scale_values(scale: &str) -> Vec<u8> {
    match scale {
        "none" => Vec::new(),
        "linear" | "tshirt" => vec![1, 2, 3, 4, 5],
        "exponential" => vec![1, 2, 4, 8, 16],
        _ => vec![1, 2, 3, 5, 8],
    }
}

/// A T-shirt scale shows sizes rather than numbers.
pub fn estimate_label(scale: &str, points: u8) -> String {
    if scale == "tshirt" {
        const SIZES: [&str; 5] = ["XS", "S", "M", "L", "XL"];
        return SIZES
            .get(points.saturating_sub(1) as usize)
            .map(|s| s.to_string())
            .unwrap_or_else(|| points.to_string());
    }
    format!("{points} {}", if points == 1 { "Point" } else { "Points" })
}

/// A long-form page: a title, a body, an author, dates, a pin and the issues
/// it is linked to.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Document {
    pub id: u32,
    pub title: String,
    #[serde(default)]
    pub body: String,
    pub author: String,
    pub created: i64,
    pub updated: i64,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub team: Option<String>,
    #[serde(default)]
    pub issues: Vec<u32>,
    /// Remarks on the page, each about a quoted passage or the whole.
    #[serde(default)]
    pub comments: Vec<DocumentComment>,
    /// Earlier bodies, oldest first.
    #[serde(default)]
    pub versions: Vec<DocumentVersion>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DocumentComment {
    pub author: String,
    pub body: String,
    #[serde(default)]
    pub quote: String,
    pub day: i64,
    #[serde(default)]
    pub resolved: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DocumentVersion {
    pub body: String,
    pub author: String,
    pub day: i64,
}

/// How many earlier versions a document keeps.
pub const DOCUMENT_VERSIONS: usize = 20;

/// A composer that was closed before it was filed, so the text is not lost.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Draft {
    pub id: u32,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub project: String,
    #[serde(default)]
    pub team: String,
    #[serde(default)]
    pub labels: Vec<String>,
    #[serde(default)]
    pub parent: Option<u32>,
    pub day: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Milestone {
    pub name: String,
    pub project: String,
    #[serde(default)]
    pub target: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum LinkKind {
    PullRequest,
    Url,
    Document,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum LinkState {
    Open,
    Merged,
    Closed,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct IssueLink {
    pub kind: LinkKind,
    pub label: String,
    pub url: String,
    #[serde(default)]
    pub state: Option<LinkState>,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum RelationKind {
    Blocks,
    BlockedBy,
    Related,
    DuplicateOf,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct IssueRelation {
    pub kind: RelationKind,
    pub other: u32,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum NotificationKind {
    Comment,
    Mention,
    Assigned,
    StatusChange,
    Review,
    Reminder,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Notification {
    /// The day a snoozed notification comes back to the inbox.
    #[serde(default)]
    pub snoozed_until: Option<i64>,
    pub id: u32,
    pub kind: NotificationKind,
    pub issue: u32,
    pub actor: String,
    pub body: String,
    pub day: i64,
    /// Who the notification is for. A file written before this field existed
    /// has none, and those are read as the current person's.
    #[serde(default)]
    pub to: String,
    #[serde(default)]
    pub read: bool,
    /// Archived notifications stay in the file but leave the inbox.
    #[serde(default)]
    pub archived: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ProjectResource {
    pub label: String,
    pub url: String,
}

/// A group of projects under a larger outcome, with its own owner, status,
/// target date and updates. Projects name their initiative by name.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Initiative {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub owner: Option<String>,
    #[serde(default = "default_initiative_status")]
    pub status: String,
    #[serde(default)]
    pub target: Option<i64>,
    #[serde(default)]
    pub projects: Vec<String>,
    #[serde(default)]
    pub updates: Vec<ProjectUpdate>,
}

fn default_initiative_status() -> String {
    "Planned".into()
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ProjectUpdate {
    pub author: String,
    pub body: String,
    pub day: i64,
    #[serde(default)]
    pub via: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum ProjectStatus {
    Backlog,
    Planned,
    InProgress,
    Completed,
    Canceled,
}

impl ProjectStatus {
    /// The label the reference shows for a group.
    pub fn label(self) -> &'static str {
        match self {
            ProjectStatus::Backlog => "Backlog",
            ProjectStatus::Planned => "Planned",
            ProjectStatus::InProgress => "In Progress",
            ProjectStatus::Completed => "Completed",
            ProjectStatus::Canceled => "Canceled",
        }
    }

    pub fn all() -> [ProjectStatus; 5] {
        [
            ProjectStatus::Backlog,
            ProjectStatus::Planned,
            ProjectStatus::InProgress,
            ProjectStatus::Completed,
            ProjectStatus::Canceled,
        ]
    }
}

/// One project status: a name inside a group, with its own colour.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ProjectStatusDef {
    pub name: String,
    pub group: ProjectStatus,
    #[serde(default)]
    pub rgb: (u8, u8, u8),
}

/// A reusable issue body and set of properties.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Template {
    pub id: u32,
    pub name: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub project: Option<String>,
    #[serde(default)]
    pub team: Option<String>,
    #[serde(default)]
    pub status: Option<Status>,
    #[serde(default)]
    pub priority: Option<Priority>,
    #[serde(default)]
    pub labels: Vec<String>,
    #[serde(default)]
    pub assignee: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum ProjectHealth {
    OnTrack,
    AtRisk,
    OffTrack,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Comment {
    pub author: String,
    pub body: String,
    pub day: i64,
    /// Order within the day across comments and events (`Store::take_seq`);
    /// 0 in a file written before it existed.
    #[serde(default)]
    pub seq: u64,
    /// The file attached to the comment. The store keeps its name and size;
    /// the file itself stays where the person picked it from.
    #[serde(default)]
    pub attachment: Option<Attachment>,
    /// Emoji reactions, one entry per emoji with everyone who picked it.
    #[serde(default)]
    pub reactions: Vec<Reaction>,
}

/// One emoji on a comment and the people who reacted with it.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Reaction {
    pub emoji: String,
    #[serde(default)]
    pub people: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Attachment {
    pub name: String,
    #[serde(default)]
    pub size: u64,
}

/// One thing that happened to an issue, with who did it and when.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum IssueEventKind {
    Created,
    Status,
    Assigned,
    Priority,
    Title,
    Project,
    Due,
    Estimate,
    Cycle,
    Milestone,
    Labels,
    Restored,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct IssueEvent {
    pub kind: IssueEventKind,
    pub actor: String,
    pub day: i64,
    /// Order within the day across comments and events (`Store::take_seq`);
    /// 0 in a file written before it existed.
    #[serde(default)]
    pub seq: u64,
    #[serde(default)]
    pub from: Option<String>,
    #[serde(default)]
    pub to: Option<String>,
}

/// One line of the inbox: a comment on some issue, with enough context to read
/// it without opening the issue.
#[derive(Clone, Debug)]
pub struct Activity {
    pub number: u32,
    pub title: String,
    pub project: String,
    pub author: String,
    pub body: String,
    pub day: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Issue {
    pub number: u32,
    pub title: String,
    pub description: String,
    /// The name of a workspace workflow state. A string rather than an enum so
    /// a team can add its own.
    #[serde(default = "default_issue_status")]
    pub status: String,
    pub priority: Priority,
    pub assignee: Option<String>,
    pub labels: Vec<String>,
    pub project: String,
    pub due: Option<i64>,
    pub estimate: Option<u8>,
    pub created: i64,
    pub updated: i64,
    pub comments: Vec<Comment>,
    /// The issue this one sits under, if any. Sub-issues are ordinary issues
    /// that name a parent, so every list, filter and menu treats them the same
    /// way and only the detail panel and the row indent differ.
    #[serde(default)]
    pub parent: Option<u32>,
    /// The cycle this issue is committed to, if any.
    #[serde(default)]
    pub cycle: Option<String>,
    /// The milestone inside the issue's project this one is part of, if any.
    #[serde(default)]
    pub milestone: Option<String>,
    #[serde(default)]
    pub team: String,
    /// A new issue can wait in triage until someone accepts or declines it.
    #[serde(default)]
    pub triage: bool,
    #[serde(default)]
    pub creator: String,
    #[serde(default)]
    pub links: Vec<IssueLink>,
    #[serde(default)]
    pub subscribers: Vec<String>,
    #[serde(default)]
    pub relations: Vec<IssueRelation>,
    /// The day the issue entered its current status, so "time in status"
    /// measures something the store actually knows.
    #[serde(default)]
    pub status_since: i64,
    /// The day a reminder is due, if one was set. A due reminder becomes an
    /// inbox notification the next time the app opens.
    #[serde(default)]
    pub remind: Option<i64>,
    /// The day a snoozed triage issue comes back to the queue.
    #[serde(default)]
    pub snoozed_until: Option<i64>,
    /// Where the issue was dragged to under Manual ordering.
    #[serde(default)]
    pub sort_order: Option<u32>,
    /// What happened to the issue, oldest first.
    #[serde(default)]
    pub events: Vec<IssueEvent>,
    /// A deleted issue stays in the file so it can be restored.
    #[serde(default)]
    pub deleted: bool,
}

impl Issue {
    pub fn key(&self, prefix: &str) -> String {
        format!("{}-{}", prefix, self.number)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Project {
    pub name: String,
    pub key: String,
    pub description: String,
    pub rgb: (u8, u8, u8),
    #[serde(default)]
    pub lead: Option<String>,
    #[serde(default)]
    pub target: Option<i64>,
    #[serde(default)]
    pub start: Option<i64>,
    #[serde(default)]
    pub team: String,
    #[serde(default = "default_project_status")]
    pub status: String,
    #[serde(default)]
    pub health: Option<ProjectHealth>,
    #[serde(default)]
    pub priority: Priority,
    #[serde(default)]
    pub members: Vec<String>,
    #[serde(default)]
    pub resources: Vec<ProjectResource>,
    #[serde(default)]
    pub updates: Vec<ProjectUpdate>,
    #[serde(default)]
    pub archived: bool,
    /// The project's own labels, drawn from the workspace project label set.
    #[serde(default)]
    pub labels: Vec<String>,
    /// The initiative this project belongs to, by name.
    #[serde(default)]
    pub initiative: Option<String>,
}

fn default_project_status() -> String {
    "Backlog".into()
}

fn default_issue_status() -> String {
    "Todo".into()
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SavedView {
    pub name: String,
    pub filter_label: Option<String>,
    #[serde(default)]
    pub filter_status: Vec<String>,
    /// A view can also be pinned to one project.
    #[serde(default)]
    pub project: Option<String>,
    /// A view can be limited to issues assigned to the current person.
    #[serde(default)]
    pub mine: bool,
    /// A view can also keep one assignee and some search text.
    #[serde(default)]
    pub filter_assignee: Option<String>,
    #[serde(default)]
    pub filter_text: String,
    /// Priority, creator and date windows, kept like the other filters.
    #[serde(default)]
    pub filter_priority: Option<String>,
    #[serde(default)]
    pub filter_creator: Option<String>,
    #[serde(default)]
    pub filter_due: Option<String>,
    #[serde(default)]
    pub filter_created: Option<String>,
    #[serde(default)]
    pub filter_updated: Option<String>,
}

/// A time box the team commits issues into, e.g. a two week sprint. Cycles are
/// named, have a start and an end, and every issue may name one.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Cycle {
    pub name: String,
    pub start: i64,
    pub end: i64,
    /// The state a cycle ends in, so a closed cycle keeps its dates.
    #[serde(default)]
    pub closed: bool,
}

impl Cycle {
    pub fn days_left(&self) -> i64 {
        self.end - today_days()
    }
    pub fn is_current(&self) -> bool {
        let t = today_days();
        self.start <= t && t <= self.end
    }
    pub fn status_label(&self) -> String {
        let left = self.days_left();
        if self.closed {
            "Completed".into()
        } else if left < 0 {
            "Overdue".into()
        } else if left == 0 {
            "Ends today".into()
        } else {
            format!("{} days left", left)
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Store {
    pub workspace: String,
    /// The sentence under the workspace name on its home.
    #[serde(default)]
    pub workspace_description: String,
    pub me: String,
    #[serde(default)]
    pub teams: Vec<Team>,
    pub projects: Vec<Project>,
    pub members: Vec<Member>,
    pub labels: Vec<Label>,
    /// The workspace's project labels, a separate set from issue labels.
    #[serde(default)]
    pub project_labels: Vec<Label>,
    /// Custom emoji (a name and the character it stands for) for the picker.
    #[serde(default)]
    pub custom_emojis: Vec<CustomEmoji>,
    pub issues: Vec<Issue>,
    pub views: Vec<SavedView>,
    pub next_number: u32,
    /// The last sequence number handed to an issue event or comment. Days
    /// alone cannot order two things that happened on the same day.
    #[serde(default)]
    pub seq: u64,
    /// The day the inbox was last opened; comments after it count as unread.
    #[serde(default)]
    pub inbox_seen: i64,
    /// The issues the person has starred, so the star survives a restart.
    #[serde(default)]
    pub favourites: Vec<u32>,
    /// Projects and views starred the same way.
    #[serde(default)]
    pub favourite_projects: Vec<String>,
    #[serde(default)]
    pub favourite_views: Vec<String>,
    /// Time boxes the team works in. Missing from older files, so it defaults
    /// to none rather than failing to load.
    #[serde(default)]
    pub cycles: Vec<Cycle>,
    #[serde(default)]
    pub milestones: Vec<Milestone>,
    #[serde(default)]
    pub notifications: Vec<Notification>,
    /// Label groups, so a group exists before it holds any label.
    #[serde(default)]
    pub label_groups: Vec<String>,
    /// The issue deleted last, so `#` can bring it back.
    #[serde(default)]
    pub last_deleted: Option<u32>,
    #[serde(default)]
    pub documents: Vec<Document>,
    #[serde(default)]
    pub next_document: u32,
    #[serde(default)]
    pub drafts: Vec<Draft>,
    #[serde(default)]
    pub next_draft: u32,
    /// Project statuses, a name inside one of the five groups.
    #[serde(default)]
    pub project_statuses: Vec<ProjectStatusDef>,
    /// The workspace's issue workflow states, seeded from the built-in seven.
    #[serde(default)]
    pub workflow_states: Vec<WorkflowState>,
    /// Initiatives, groups of projects under a larger outcome.
    #[serde(default)]
    pub initiatives: Vec<Initiative>,
    /// Reusable issue bodies and properties.
    #[serde(default)]
    pub templates: Vec<Template>,
    #[serde(default)]
    pub next_template: u32,
    /// Feature switches and the overview's setup progress.
    #[serde(default)]
    pub initiatives_enabled: bool,
    #[serde(default)]
    pub initiative_update_schedule: String,
    /// Weeks a repeating cycle lasts; 0 means cycles are made by hand.
    #[serde(default)]
    pub cycle_weeks: u8,
    #[serde(default)]
    pub setup_done: Vec<String>,
}

impl Store {
    pub fn project(&self, name: &str) -> Option<&Project> {
        self.projects.iter().find(|p| p.name == name)
    }
    pub fn member(&self, name: &str) -> Option<&Member> {
        self.members.iter().find(|m| m.name == name)
    }
    pub fn label(&self, name: &str) -> Option<&Label> {
        self.labels.iter().find(|l| l.name == name)
    }
    pub fn issue_index(&self, number: u32) -> Option<usize> {
        self.issues.iter().position(|i| i.number == number)
    }

    /// The issues that sit directly under `number`.
    pub fn children(&self, number: u32) -> Vec<Issue> {
        self.issues
            .iter()
            .filter(|i| i.parent == Some(number))
            .cloned()
            .collect()
    }

    /// How many issues sit under `number`, at any depth.
    pub fn child_count(&self, number: u32) -> usize {
        let mut seen = vec![number];
        let mut stack = vec![number];
        while let Some(n) = stack.pop() {
            for i in &self.issues {
                if i.parent == Some(n) && !seen.contains(&i.number) {
                    seen.push(i.number);
                    stack.push(i.number);
                }
            }
        }
        seen.len() - 1
    }

    /// True when `candidate` sits under `of` at any depth. Guarded against a
    /// parent loop in a hand-edited store, so it always answers.
    pub fn under(&self, candidate: u32, of: u32) -> bool {
        let mut current = Some(candidate);
        let mut seen = Vec::new();
        while let Some(n) = current {
            if n == of {
                return true;
            }
            if seen.contains(&n) {
                return false;
            }
            seen.push(n);
            current = self.issue_index(n).and_then(|i| self.issues[i].parent);
        }
        false
    }

    /// The issue and everything under it, at any depth.
    pub fn issue_tree(&self, number: u32) -> Vec<u32> {
        let mut seen = vec![number];
        let mut i = 0;
        while i < seen.len() {
            let n = seen[i];
            for issue in &self.issues {
                if issue.parent == Some(n) && !seen.contains(&issue.number) {
                    seen.push(issue.number);
                }
            }
            i += 1;
        }
        seen
    }

    /// Marks an issue and everything under it deleted. Returns how many.
    pub fn mark_deleted_tree(&mut self, number: u32) -> usize {
        let tree = self.issue_tree(number);
        let mut gone = 0;
        for issue in self.issues.iter_mut() {
            if tree.contains(&issue.number) && !issue.deleted {
                issue.deleted = true;
                gone += 1;
            }
        }
        gone
    }

    /// Brings a deleted issue and everything under it back.
    pub fn restore_issue_tree(&mut self, number: u32) -> usize {
        let tree = self.issue_tree(number);
        let mut back = 0;
        for issue in self.issues.iter_mut() {
            if tree.contains(&issue.number) && issue.deleted {
                issue.deleted = false;
                back += 1;
            }
        }
        back
    }

    pub fn cycle(&self, name: &str) -> Option<&Cycle> {
        self.cycles.iter().find(|c| c.name == name)
    }

    /// Adds a cycle, rejecting an empty or already used name.
    pub fn add_cycle(&mut self, name: &str, start: i64, end: i64) -> bool {
        let name = name.trim();
        if name.is_empty() || self.cycles.iter().any(|c| c.name == name) {
            return false;
        }
        self.cycles.push(Cycle {
            name: name.to_string(),
            start,
            end,
            closed: false,
        });
        true
    }

    /// Drops a cycle and takes it off every issue that was in it.
    pub fn remove_cycle(&mut self, name: &str) -> bool {
        let before = self.cycles.len();
        self.cycles.retain(|c| c.name != name);
        for issue in self.issues.iter_mut() {
            if issue.cycle.as_deref() == Some(name) {
                issue.cycle = None;
            }
        }
        self.cycles.len() != before
    }

    /// Takes the next issue number, so a new issue never reuses one.
    pub fn take_number(&mut self) -> u32 {
        let n = self.next_number;
        self.next_number += 1;
        n
    }

    /// The next sequence number for an event or comment: later things get
    /// larger numbers, so the activity thread can order a single day.
    pub fn take_seq(&mut self) -> u64 {
        self.seq += 1;
        self.seq
    }

    /// Removes an issue. Returns false when there is no such issue.
    pub fn remove_issue(&mut self, number: u32) -> bool {
        match self.issue_index(number) {
            Some(i) => {
                self.issues.remove(i);
                true
            }
            None => false,
        }
    }

    /// Adds a project, rejecting an empty name and a name already in use.
    pub fn add_project(&mut self, name: &str, key: &str, rgb: (u8, u8, u8)) -> bool {
        let name = name.trim();
        if name.is_empty() || self.projects.iter().any(|p| p.name == name) {
            return false;
        }
        let key = key.trim().to_uppercase();
        let key = if key.is_empty() {
            let mut k: String = name
                .chars()
                .filter(|c| c.is_alphanumeric())
                .take(3)
                .collect::<String>()
                .to_uppercase();
            if k.chars().count() < 2 {
                k = "PRJ".into();
            }
            k
        } else {
            key
        };
        // keys stay unique so issue numbers never collide across projects
        let mut key = key;
        let mut bump = 2;
        while self.projects.iter().any(|p| p.key == key) {
            // by characters, so a key with an accent in it cannot split a
            // character in half
            let head: String = key.chars().take(2).collect();
            key = format!("{}{}", head, bump);
            bump += 1;
        }
        let today = today_days();
        self.projects.push(Project {
            name: name.to_string(),
            key,
            description: String::new(),
            rgb,
            lead: Some(self.me.clone()),
            target: Some(today + 30),
            start: Some(today),
            team: self
                .teams
                .first()
                .map(|t| t.name.clone())
                .unwrap_or_default(),
            status: self
                .project_statuses
                .iter()
                .find(|s| s.group == ProjectStatus::Planned)
                .map(|s| s.name.clone())
                .unwrap_or_else(|| "Planned".to_string()),
            health: None,
            priority: Priority::None,
            members: vec![self.me.clone()],
            resources: Vec::new(),
            updates: Vec::new(),
            archived: false,

            labels: Vec::new(),
            initiative: None,
        });
        true
    }

    /// Adds a label, rejecting an empty name and one already in use.
    pub fn add_label(&mut self, name: &str, rgb: (u8, u8, u8)) -> bool {
        let name = name.trim();
        if name.is_empty() || self.labels.iter().any(|l| l.name == name) {
            return false;
        }
        self.labels.push(Label {
            name: name.to_string(),
            rgb,
            description: String::new(),
            group: None,
            created: today_days(),
        });
        true
    }

    /// Adds a label group, rejecting an empty or already used name.
    pub fn add_label_group(&mut self, name: &str) -> bool {
        let name = name.trim();
        if name.is_empty() || self.label_groups.iter().any(|g| g == name) {
            return false;
        }
        self.label_groups.push(name.to_string());
        true
    }

    /// Drops a group and takes every label out of it.
    pub fn remove_label_group(&mut self, name: &str) -> bool {
        let before = self.label_groups.len();
        self.label_groups.retain(|g| g != name);
        for l in self.labels.iter_mut() {
            if l.group.as_deref() == Some(name) {
                l.group = None;
            }
        }
        self.label_groups.len() != before
    }

    pub fn add_view(&mut self, view: SavedView) -> bool {
        let name = view.name.trim().to_string();
        if name.is_empty() || self.views.iter().any(|v| v.name == name) {
            return false;
        }
        let mut view = view;
        view.name = name;
        self.views.push(view);
        true
    }

    /// Saves a view's filters back under its own name.
    pub fn update_view(&mut self, name: &str, view: SavedView) -> bool {
        let Some(existing) = self.views.iter_mut().find(|v| v.name == name) else {
            return false;
        };
        let mut view = view;
        view.name = name.to_string();
        *existing = view;
        true
    }

    /// Copies a view under a name that is not taken yet.
    pub fn duplicate_view(&mut self, name: &str, new_name: &str) -> bool {
        let Some(source) = self.views.iter().find(|v| v.name == name).cloned() else {
            return false;
        };
        let mut copy = source;
        copy.name = new_name.trim().to_string();
        if copy.name.is_empty() {
            // "Copy of X", then "Copy of X 2" and so on.
            let base = format!("Copy of {}", name);
            let mut candidate = base.clone();
            let mut n = 2;
            while self.views.iter().any(|v| v.name == candidate) {
                candidate = format!("{base} {n}");
                n += 1;
            }
            copy.name = candidate;
        }
        self.add_view(copy)
    }

    /// The five statuses a fresh workspace starts with, one per group.
    pub fn default_statuses() -> Vec<ProjectStatusDef> {
        ProjectStatus::all()
            .iter()
            .map(|g| ProjectStatusDef {
                name: g.label().to_string(),
                group: *g,
                rgb: match g {
                    ProjectStatus::Backlog => (138, 143, 152),
                    ProjectStatus::Planned => (94, 106, 210),
                    ProjectStatus::InProgress => (242, 201, 76),
                    ProjectStatus::Completed => (94, 106, 210),
                    ProjectStatus::Canceled => (107, 107, 107),
                },
            })
            .collect()
    }

    /// Brings an older file up to date: statuses exist, and a project's
    /// status names one of them.
    pub fn migrate(&mut self) {
        if self.project_statuses.is_empty() {
            self.project_statuses = Store::default_statuses();
        }
        // Older files held the group enum's name, e.g. "InProgress".
        for p in &mut self.projects {
            if self.project_statuses.iter().any(|s| s.name == p.status) {
                continue;
            }
            let group = match p.status.as_str() {
                "InProgress" => Some(ProjectStatus::InProgress),
                "Planned" => Some(ProjectStatus::Planned),
                "Completed" => Some(ProjectStatus::Completed),
                "Canceled" => Some(ProjectStatus::Canceled),
                "Backlog" => Some(ProjectStatus::Backlog),
                _ => None,
            };
            // The status the old name stood for, or that group's first status,
            // or whatever the workspace starts with.
            p.status = group
                .and_then(|g| self.project_statuses.iter().find(|s| s.group == g))
                .or_else(|| self.project_statuses.first())
                .map(|s| s.name.clone())
                .unwrap_or_else(|| "Backlog".to_string());
        }
        const SCHEDULES: [&str; 4] = ["Daily", "Weekly on Monday", "Every two weeks", "Monthly"];
        if !SCHEDULES.contains(&self.initiative_update_schedule.as_str()) {
            self.initiative_update_schedule = "Weekly on Monday".into();
        }
    }

    pub fn project_status(&self, name: &str) -> Option<&ProjectStatusDef> {
        self.project_statuses.iter().find(|s| s.name == name)
    }

    pub fn template(&self, id: u32) -> Option<&Template> {
        self.templates.iter().find(|t| t.id == id)
    }

    pub fn document(&self, id: u32) -> Option<&Document> {
        self.documents.iter().find(|d| d.id == id)
    }

    /// Adds a document and returns its id.
    pub fn add_document(&mut self, title: &str, body: &str, author: &str, day: i64) -> u32 {
        if self.next_document == 0 {
            self.next_document = 1;
        }
        let id = self.next_document;
        self.next_document += 1;
        self.documents.push(Document {
            id,
            title: title.trim().to_string(),
            body: body.to_string(),
            author: author.to_string(),
            created: day,
            updated: day,
            pinned: false,
            team: None,
            issues: Vec::new(),
            comments: Vec::new(),
            versions: Vec::new(),
        });
        id
    }

    /// Saves a closed composer's text and returns the draft's id.
    pub fn add_draft(&mut self, draft: Draft) -> u32 {
        if self.next_draft == 0 {
            self.next_draft = 1;
        }
        let id = self.next_draft;
        self.next_draft += 1;
        self.drafts.push(Draft { id, ..draft });
        id
    }

    /// Renames a project, moving its issues with it so nothing is orphaned.
    pub fn rename_project(&mut self, old: &str, new: &str) -> bool {
        let new = new.trim();
        if new.is_empty() || new == old || self.projects.iter().any(|p| p.name == new) {
            return false;
        }
        let Some(p) = self.projects.iter_mut().find(|p| p.name == old) else {
            return false;
        };
        p.name = new.to_string();
        for i in &mut self.issues {
            if i.project == old {
                i.project = new.to_string();
            }
        }
        for v in &mut self.views {
            if v.project.as_deref() == Some(old) {
                v.project = Some(new.to_string());
            }
        }
        for m in &mut self.milestones {
            if m.project == old {
                m.project = new.to_string();
            }
        }
        // A starred project stays starred under its new name.
        for p in self.favourite_projects.iter_mut() {
            if p == old {
                *p = new.to_string();
            }
        }
        true
    }

    /// Deletes a project. Its issues stay, moved to `fallback`.
    pub fn remove_project(&mut self, name: &str, fallback: &str) -> bool {
        let Some(i) = self.projects.iter().position(|p| p.name == name) else {
            return false;
        };
        if self.projects.len() <= 1 {
            return false;
        }
        self.projects.remove(i);
        // Milestones belong to a project, so they go with it, and an issue
        // that named one loses it rather than pointing at something gone.
        let gone: Vec<String> = self
            .milestones
            .iter()
            .filter(|m| m.project == name)
            .map(|m| m.name.clone())
            .collect();
        self.milestones.retain(|m| m.project != name);
        for issue in &mut self.issues {
            if issue.project == name {
                issue.project = fallback.to_string();
            }
            if issue.milestone.as_ref().is_some_and(|m| gone.contains(m)) {
                issue.milestone = None;
            }
        }
        let gone_views: Vec<String> = self
            .views
            .iter()
            .filter(|v| v.project.as_deref() == Some(name))
            .map(|v| v.name.clone())
            .collect();
        self.views.retain(|v| v.project.as_deref() != Some(name));
        self.favourite_views.retain(|v| !gone_views.contains(v));
        self.favourite_projects.retain(|p| p != name);
        true
    }

    /// Renames a label, moving it onto the issues that carried it.
    pub fn rename_label(&mut self, old: &str, new: &str) -> bool {
        let new = new.trim();
        if new.is_empty() || new == old || self.labels.iter().any(|l| l.name == new) {
            return false;
        }
        let Some(l) = self.labels.iter_mut().find(|l| l.name == old) else {
            return false;
        };
        l.name = new.to_string();
        for i in &mut self.issues {
            for name in i.labels.iter_mut() {
                if name == old {
                    *name = new.to_string();
                }
            }
        }
        for v in &mut self.views {
            if v.filter_label.as_deref() == Some(old) {
                v.filter_label = Some(new.to_string());
            }
        }
        true
    }

    /// Deletes a label and takes it off every issue.
    pub fn remove_label(&mut self, name: &str) -> bool {
        let Some(i) = self.labels.iter().position(|l| l.name == name) else {
            return false;
        };
        self.labels.remove(i);
        for issue in &mut self.issues {
            issue.labels.retain(|l| l != name);
        }
        for v in &mut self.views {
            if v.filter_label.as_deref() == Some(name) {
                v.filter_label = None;
            }
        }
        true
    }

    pub fn remove_view(&mut self, name: &str) -> bool {
        let before = self.views.len();
        self.views.retain(|v| v.name != name);
        self.favourite_views.retain(|v| v != name);
        self.views.len() != before
    }

    /// Every comment across the workspace, newest first, for the inbox.
    pub fn activity(&self) -> Vec<Activity> {
        let mut out: Vec<Activity> = Vec::new();
        for issue in &self.issues {
            for c in &issue.comments {
                out.push(Activity {
                    number: issue.number,
                    title: issue.title.clone(),
                    project: issue.project.clone(),
                    author: c.author.clone(),
                    body: c.body.clone(),
                    day: c.day,
                });
            }
        }
        out.sort_by(|a, b| b.day.cmp(&a.day).then(b.number.cmp(&a.number)));
        out
    }

    /// The workspace the app opens with, read from the one seed file the
    /// window also renders in a browser.
    pub fn seed() -> Self {
        let value: serde_json::Value =
            serde_json::from_str(include_str!("../../../seed/workspace.json"))
                .expect("the seed workspace is valid JSON");
        serde_json::from_value(value["store"].clone())
            .expect("the seed workspace matches the store")
    }
}

/// The window state the seed ships with, so a first run opens exactly where
/// the reference capture was taken.
pub fn seed_ui() -> Option<serde_json::Value> {
    let value: serde_json::Value =
        serde_json::from_str(include_str!("../../../seed/workspace.json")).ok()?;
    value.get("ui").cloned()
}

// ---------- persistence ----------

/// The folder the workspace lives in, so anything else the app stores sits
/// beside it rather than somewhere else on the machine.
pub fn workspace_dir() -> Option<std::path::PathBuf> {
    // The shell resolves the real local-data folder and sets it here, because
    // an app started without the user's environment has no LOCALAPPDATA.
    if let Some(base) = WORKSPACE_BASE.get() {
        return Some(base.join("Hoopoe Workspace"));
    }
    // A dedicated folder, so nothing else on the machine that happens to be
    // called Hoopoe shares this file.
    let base = std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("APPDATA"))
        .ok()?;
    Some(std::path::PathBuf::from(base).join("Hoopoe Workspace"))
}

static WORKSPACE_BASE: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

/// Points the workspace at a folder the shell resolved for us.
pub fn set_workspace_base(path: std::path::PathBuf) {
    let _ = WORKSPACE_BASE.set(path);
}

/// Writes text so that a crash cannot leave half a file behind: the text lands
/// in a sibling temp file first and is then moved into place, which replaces
/// the old file in one step. A failed move leaves the temp file, so what was
/// being saved can still be recovered by hand.
pub fn write_atomic(path: &std::path::Path, text: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, path)
}

/// An exclusive lock on a workspace folder. The app and any other process
/// that edits the same workspace (the MCP server) take it for the whole
/// read-modify-write, so the last save always starts from what the other
/// process wrote rather than overwriting it.
pub struct WorkspaceLock {
    file: std::fs::File,
}

/// Waits until this process may edit the workspace in `dir`, creating the
/// folder and the lock file when they are not there yet.
pub fn lock_workspace(dir: &std::path::Path) -> std::io::Result<WorkspaceLock> {
    std::fs::create_dir_all(dir)?;
    let file = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .open(dir.join("workspace.lock"))?;
    file.lock()?;
    Ok(WorkspaceLock { file })
}

impl Drop for WorkspaceLock {
    fn drop(&mut self) {
        let _ = self.file.unlock();
    }
}

fn store_file(dir: &std::path::Path) -> std::path::PathBuf {
    dir.join("store.json")
}

/// Reads the workspace kept in `dir`, when it has one that still parses.
pub fn load_from(dir: &std::path::Path) -> Option<Store> {
    let text = std::fs::read_to_string(store_file(dir)).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn save_to(dir: &std::path::Path, store: &Store) -> std::io::Result<()> {
    let text = serde_json::to_string_pretty(store).map_err(std::io::Error::other)?;
    write_atomic(&store_file(dir), &text)
}

/// Keeps a workspace written by an earlier version beside the current one
/// rather than opening it into a window that needs fields it does not have.
pub fn archive_legacy_in(dir: &std::path::Path, store: &Store) {
    let _ = std::fs::create_dir_all(dir);
    if let Ok(text) = serde_json::to_string(store) {
        let _ = std::fs::write(dir.join("store.legacy.json"), text);
    }
}

/// Keeps a store file that no longer parses beside the current one, so the
/// save that follows cannot destroy whatever was still in it.
pub fn archive_damaged(dir: &std::path::Path) {
    let Ok(text) = std::fs::read_to_string(store_file(dir)) else {
        return;
    };
    if serde_json::from_str::<Store>(&text).is_ok() {
        return;
    }
    let _ = std::fs::create_dir_all(dir);
    let _ = std::fs::write(dir.join("store.damaged.json"), text);
}
