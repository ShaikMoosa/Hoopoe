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
        }
    }
    pub fn color(self) -> egui::Color32 {
        match self {
            Status::Backlog => egui::Color32::from_rgb(120, 122, 128),
            Status::Todo => egui::Color32::from_rgb(150, 152, 158),
            Status::InProgress => egui::Color32::from_rgb(240, 186, 64),
            Status::InReview => egui::Color32::from_rgb(90, 168, 230),
            Status::Done => egui::Color32::from_rgb(120, 110, 235),
            Status::Canceled => egui::Color32::from_rgb(110, 112, 118),
        }
    }
    pub const ALL: [Status; 6] = [
        Status::Backlog,
        Status::Todo,
        Status::InProgress,
        Status::InReview,
        Status::Done,
        Status::Canceled,
    ];
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Priority {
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

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Label {
    pub name: String,
    pub rgb: (u8, u8, u8),
}

impl Label {
    pub fn color(&self) -> egui::Color32 {
        egui::Color32::from_rgb(self.rgb.0, self.rgb.1, self.rgb.2)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Member {
    pub name: String,
    pub initials: String,
    pub rgb: (u8, u8, u8),
}

impl Member {
    pub fn color(&self) -> egui::Color32 {
        egui::Color32::from_rgb(self.rgb.0, self.rgb.1, self.rgb.2)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Comment {
    pub author: String,
    pub body: String,
    pub day: i64,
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
    pub status: Status,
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
    pub lead: String,
    pub target: i64,
    pub start: i64,
}

impl Project {
    pub fn color(&self) -> egui::Color32 {
        egui::Color32::from_rgb(self.rgb.0, self.rgb.1, self.rgb.2)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SavedView {
    pub name: String,
    pub filter_label: Option<String>,
    pub filter_status: Vec<Status>,
    /// A view can also be pinned to one project.
    #[serde(default)]
    pub project: Option<String>,
    /// A view can be limited to issues assigned to the current person.
    #[serde(default)]
    pub mine: bool,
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
    pub me: String,
    pub projects: Vec<Project>,
    pub members: Vec<Member>,
    pub labels: Vec<Label>,
    pub issues: Vec<Issue>,
    pub views: Vec<SavedView>,
    pub next_number: u32,
    /// The day the inbox was last opened; comments after it count as unread.
    #[serde(default)]
    pub inbox_seen: i64,
    /// Time boxes the team works in. Missing from older files, so it defaults
    /// to none rather than failing to load.
    #[serde(default)]
    pub cycles: Vec<Cycle>,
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
        let mut seen = 0;
        let mut stack = vec![number];
        while let Some(n) = stack.pop() {
            for i in &self.issues {
                if i.parent == Some(n) {
                    seen += 1;
                    stack.push(i.number);
                }
            }
        }
        seen
    }

    /// Removes an issue together with everything under it, so a parent never
    /// leaves orphans behind. Returns how many issues went.
    pub fn remove_issue_tree(&mut self, number: u32) -> usize {
        let mut gone = vec![number];
        let mut i = 0;
        while i < gone.len() {
            let n = gone[i];
            for issue in &self.issues {
                if issue.parent == Some(n) && !gone.contains(&issue.number) {
                    gone.push(issue.number);
                }
            }
            i += 1;
        }
        let before = self.issues.len();
        self.issues.retain(|i| !gone.contains(&i.number));
        before - self.issues.len()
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
            if k.len() < 2 {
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
            key = format!("{}{}", &key[..key.len().min(2)], bump);
            bump += 1;
        }
        let today = today_days();
        self.projects.push(Project {
            name: name.to_string(),
            key,
            description: String::new(),
            rgb,
            lead: self.me.clone(),
            target: today + 30,
            start: today,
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
        });
        true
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
        for issue in &mut self.issues {
            if issue.project == name {
                issue.project = fallback.to_string();
            }
        }
        self.views.retain(|v| v.project.as_deref() != Some(name));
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

    pub fn seed() -> Self {
        let today = today_days();
        let me = "Shaik Moosa".to_string();

        let members = vec![
            Member { name: me.clone(), initials: "SM".into(), rgb: (124, 107, 245) },
            Member { name: "Priya Raghavan".into(), initials: "PR".into(), rgb: (38, 181, 206) },
            Member { name: "Tomas Weber".into(), initials: "TW".into(), rgb: (76, 183, 130) },
            Member { name: "Ines Duarte".into(), initials: "ID".into(), rgb: (235, 87, 87) },
            Member { name: "Kai Lindqvist".into(), initials: "KL".into(), rgb: (242, 153, 74) },
            Member { name: "Noor Haddad".into(), initials: "NH".into(), rgb: (226, 178, 3) },
        ];

        let labels = vec![
            Label { name: "Design".into(), rgb: (124, 107, 245) },
            Label { name: "Bug".into(), rgb: (235, 87, 87) },
            Label { name: "Spec".into(), rgb: (94, 106, 210) },
            Label { name: "Type".into(), rgb: (38, 181, 206) },
            Label { name: "Handoff".into(), rgb: (242, 153, 74) },
            Label { name: "Docs".into(), rgb: (76, 183, 130) },
            Label { name: "A11y".into(), rgb: (226, 178, 3) },
        ];

        let projects = vec![
            Project {
                name: "Glyphs Handbook parity".into(),
                key: "GLY".into(),
                description: "Bring the glyph handbook up to the same structure as the type specimen set, so the two read as one library.".into(),
                rgb: (124, 107, 245),
                lead: "Priya Raghavan".into(),
                target: today + 26,
                start: today - 34,
            },
            Project {
                name: "Design system v3".into(),
                key: "DS3".into(),
                description: "Consolidate tokens, tighten the type scale and ship the component audit.".into(),
                rgb: (38, 181, 206),
                lead: me.clone(),
                target: today + 58,
                start: today - 12,
            },
            Project {
                name: "Marketing site".into(),
                key: "MKT".into(),
                description: "New landing page, pricing table and case study templates.".into(),
                rgb: (242, 153, 74),
                lead: "Kai Lindqvist".into(),
                target: today + 12,
                start: today - 46,
            },
            Project {
                name: "Mobile onboarding".into(),
                key: "MOB".into(),
                description: "Three step setup flow with progress saved across sessions.".into(),
                rgb: (76, 183, 130),
                lead: "Ines Duarte".into(),
                target: today + 40,
                start: today - 5,
            },
        ];

        let mut issues: Vec<Issue> = Vec::new();
        let mut n = 100u32;
        let mut push = |title: &str,
                        description: &str,
                        status: Status,
                        priority: Priority,
                        assignee: Option<&str>,
                        labels: &[&str],
                        project: &str,
                        due: Option<i64>,
                        estimate: Option<u8>,
                        age: i64| {
            n += 1;
            issues.push(Issue {
                number: n,
                title: title.to_string(),
                description: description.to_string(),
                status,
                priority,
                assignee: assignee.map(|s| s.to_string()),
                labels: labels.iter().map(|s| s.to_string()).collect(),
                project: project.to_string(),
                due,
                estimate,
                created: today - age,
                updated: today - (age / 3).max(0),
                comments: Vec::new(),
                parent: None,
                cycle: None,
            });
        };

        push(
            "Glyph grid does not match the specimen set at 14 px",
            "The handbook draws its baseline grid at 21 px while the specimen set uses 22 px. Every glyph page drifts by a few tenths after the third line, which shows up worst in the ligature samples.",
            Status::InProgress,
            Priority::Urgent,
            Some("Priya Raghavan"),
            &["Bug", "Type"],
            "Glyphs Handbook parity",
            Some(today + 2),
            Some(3),
            6,
        );
        push(
            "Rebuild the glyph page template as a shared component",
            "One template for every glyph page: specimen, notes, alternates, and the metrics table. The handbook currently has four near-identical templates that have already drifted apart.",
            Status::InProgress,
            Priority::High,
            Some("Shaik Moosa"),
            &["Design", "Spec"],
            "Glyphs Handbook parity",
            Some(today + 5),
            Some(8),
            9,
        );
        push(
            "Alternates are cut off on narrow windows",
            "Below about 900 px the alternates strip clips its last two glyphs instead of wrapping. Needs a responsive rule.",
            Status::InProgress,
            Priority::Medium,
            Some("Tomas Weber"),
            &["Bug"],
            "Glyphs Handbook parity",
            Some(today + 8),
            Some(2),
            4,
        );
        push(
            "Audit the metrics table against the specimen data",
            "Compare every row of the metrics table with the source specimen data and note the mismatches in the parity sheet.",
            Status::InReview,
            Priority::High,
            Some("Ines Duarte"),
            &["Type", "Docs"],
            "Glyphs Handbook parity",
            Some(today + 3),
            Some(5),
            11,
        );
        push(
            "Decide on the terminology for glyph families",
            "The handbook says family, the specimen set says group, the older notes say series. Pick one and apply it everywhere.",
            Status::InReview,
            Priority::Medium,
            Some("Noor Haddad"),
            &["Spec"],
            "Glyphs Handbook parity",
            None,
            Some(2),
            7,
        );
        push(
            "Add a search field to the glyph index",
            "Typing a name, a unicode point or a language should narrow the index as you type.",
            Status::Todo,
            Priority::High,
            Some("Shaik Moosa"),
            &["Design"],
            "Glyphs Handbook parity",
            Some(today + 10),
            Some(5),
            3,
        );
        push(
            "Write the parity notes for the handbook intro",
            "Short introduction explaining what changed and why the handbook now follows the specimen set.",
            Status::Todo,
            Priority::Medium,
            Some("Priya Raghavan"),
            &["Docs"],
            "Glyphs Handbook parity",
            Some(today + 14),
            Some(3),
            3,
        );
        push(
            "Contrast pass on the specimen captions",
            "Captions sit at 3.1:1 on the dark surface. Bring them to at least 4.5:1 without flattening the hierarchy.",
            Status::Todo,
            Priority::High,
            Some("Noor Haddad"),
            &["A11y", "Design"],
            "Glyphs Handbook parity",
            Some(today + 6),
            Some(2),
            5,
        );
        push(
            "Hand off the glyph page template to engineering",
            "Once the template is stable, package it with tokens and a short usage note.",
            Status::Todo,
            Priority::Medium,
            Some("Kai Lindqvist"),
            &["Handoff"],
            "Glyphs Handbook parity",
            Some(today + 21),
            Some(4),
            2,
        );
        push(
            "Print stylesheet for the handbook",
            "A print layout that keeps specimen pages on one sheet each.",
            Status::Backlog,
            Priority::Low,
            None,
            &["Design"],
            "Glyphs Handbook parity",
            None,
            None,
            12,
        );
        push(
            "Old glyph pages still use the deprecated spacing token",
            "Roughly forty pages still reference the spacing token that was retired in the last release.",
            Status::Backlog,
            Priority::Medium,
            None,
            &["Bug"],
            "Glyphs Handbook parity",
            None,
            None,
            15,
        );
        push(
            "Localise the specimen captions",
            "German and Japanese captions are still placeholders.",
            Status::Backlog,
            Priority::Low,
            Some("Ines Duarte"),
            &["Docs"],
            "Glyphs Handbook parity",
            None,
            None,
            18,
        );
        push(
            "Move the handbook onto the shared type scale",
            "The handbook uses six sizes, the system uses eight. Align them so a page can be assembled from tokens only.",
            Status::Done,
            Priority::High,
            Some("Shaik Moosa"),
            &["Design", "Type"],
            "Glyphs Handbook parity",
            Some(today - 4),
            Some(5),
            22,
        );
        push(
            "Fix the broken link on the alternates page",
            "One anchor pointed at a section that had been renamed.",
            Status::Done,
            Priority::Low,
            Some("Tomas Weber"),
            &["Bug"],
            "Glyphs Handbook parity",
            Some(today - 9),
            Some(1),
            19,
        );
        push(
            "Retire the duplicated specimen header",
            "Two headers had grown apart; kept the one that follows the system and deleted the copy.",
            Status::Done,
            Priority::Medium,
            Some("Priya Raghavan"),
            &["Design"],
            "Glyphs Handbook parity",
            Some(today - 6),
            Some(2),
            16,
        );
        push(
            "Rewrite the introduction as a single page",
            "Three short pages collapsed into one.",
            Status::Canceled,
            Priority::Low,
            None,
            &["Docs"],
            "Glyphs Handbook parity",
            None,
            None,
            20,
        );
        // Issues belonging to the other projects.
        push(
            "Type scale tokens are one step too tight on small screens",
            "The compact scale collapses body and caption into the same size below 480 px.",
            Status::InProgress,
            Priority::High,
            Some("Shaik Moosa"),
            &["Design", "Type"],
            "Design system v3",
            Some(today + 4),
            Some(3),
            7,
        );
        push(
            "Component audit spreadsheet",
            "Inventory every component, its states and where it is used.",
            Status::Todo,
            Priority::Medium,
            Some("Noor Haddad"),
            &["Spec"],
            "Design system v3",
            Some(today + 12),
            Some(8),
            5,
        );
        push(
            "Pricing table jumps when the currency changes",
            "The table re-flows and the page scrolls back to the top.",
            Status::InReview,
            Priority::Urgent,
            Some("Tomas Weber"),
            &["Bug"],
            "Marketing site",
            Some(today + 1),
            Some(2),
            3,
        );
        push(
            "Case study template",
            "One template with a fixed hero, a results block and a pull quote.",
            Status::Todo,
            Priority::Medium,
            Some("Kai Lindqvist"),
            &["Design"],
            "Marketing site",
            Some(today + 9),
            Some(5),
            4,
        );
        push(
            "Progress should survive a closed app",
            "If setup is interrupted halfway, reopening should land on the same step.",
            Status::Todo,
            Priority::High,
            Some("Ines Duarte"),
            &["Spec"],
            "Mobile onboarding",
            Some(today + 7),
            Some(3),
            2,
        );
        push(
            "Illustrations for the three setup steps",
            "Neutral placeholder art until the real set lands.",
            Status::Backlog,
            Priority::Low,
            None,
            &["Design"],
            "Mobile onboarding",
            None,
            None,
            6,
        );

        // Two sub-issues under the first one, so the panel has a real parent
        // with real children the moment the app opens.
        for (n, title, status) in [
            (130u32, "Compare the 14 px grid on three glyph pages", Status::InReview),
            (131, "Re-measure the ligature samples after the fix", Status::Todo),
        ] {
            issues.push(Issue {
                number: n,
                title: title.into(),
                description: String::new(),
                status,
                priority: Priority::Medium,
                assignee: Some("Priya Raghavan".into()),
                labels: vec!["Type".into()],
                project: "Glyphs Handbook parity".into(),
                due: Some(today + 4),
                estimate: Some(2),
                created: today - 3,
                updated: today - 1,
                comments: Vec::new(),
                parent: Some(101),
                cycle: Some("Cycle 12".into()),
            });
        }

        // Commit the live work to the cycle in flight, the way a team does at
        // the start of a sprint.
        for issue in issues.iter_mut() {
            if matches!(
                issue.status,
                Status::InProgress | Status::InReview | Status::Todo
            ) {
                issue.cycle = Some("Cycle 12".into());
            }
        }

        // A couple of comments so the detail view has history.
        if let Some(first) = issues.first_mut() {
            first.comments.push(Comment {
                author: "Priya Raghavan".into(),
                body: "Measured it on three pages: the drift starts after line three, so it is the line height rather than the font size.".into(),
                day: today - 2,
            });
            first.comments.push(Comment {
                author: "Shaik Moosa".into(),
                body: "Agreed. I will align the grid to 22 px and re-check the ligature samples.".into(),
                day: today - 1,
            });
        }

        // Two week cycles, the one in flight and the next one, so the sidebar
        // has something real to show on a fresh workspace.
        let cycles = vec![
            Cycle {
                name: "Cycle 12".into(),
                start: today - 9,
                end: today + 5,
                closed: false,
            },
            Cycle {
                name: "Cycle 13".into(),
                start: today + 5,
                end: today + 19,
                closed: false,
            },
            Cycle {
                name: "Cycle 11".into(),
                start: today - 23,
                end: today - 9,
                closed: true,
            },
        ];

        let views = vec![
            SavedView {
                name: "Design review".into(),
                filter_label: Some("Design".into()),
                filter_status: vec![],
                project: None,
                mine: false,
            },
            SavedView {
                name: "Bugs".into(),
                filter_label: Some("Bug".into()),
                filter_status: vec![],
                project: None,
                mine: false,
            },
            SavedView {
                name: "Active".into(),
                filter_label: None,
                filter_status: vec![Status::InProgress, Status::InReview],
                project: None,
                mine: false,
            },
            SavedView {
                name: "My work".into(),
                filter_label: None,
                filter_status: vec![],
                project: None,
                mine: true,
            },
        ];

        Store {
            workspace: "Hoopoe".into(),
            me,
            projects,
            members,
            labels,
            issues,
            views,
            next_number: 132,
            inbox_seen: today - 3,
            cycles,
        }
    }
}

// ---------- persistence ----------

fn store_path() -> Option<std::path::PathBuf> {
    // A dedicated folder, so nothing else on the machine that happens to be
    // called Hoopoe shares this file.
    let base = std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("APPDATA"))
        .ok()?;
    Some(
        std::path::PathBuf::from(base)
            .join("Hoopoe Workspace")
            .join("store.json"),
    )
}

pub fn load() -> Option<Store> {
    let path = store_path()?;
    let text = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn save(store: &Store) {
    let Some(path) = store_path() else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(store) {
        let _ = std::fs::write(path, text);
    }
}
