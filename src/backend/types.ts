// The shape the Rust core hands to the window. Field names follow the store's
// own serialisation, so there is no translation layer between the two.

/** The built-in status spellings, kept as the seed for a workspace's states.
 *  An issue's `status` is a string naming one of the workspace workflow
 *  states, so a team can add its own. */
export type Status =
  | "Backlog"
  | "Todo"
  | "InProgress"
  | "InReview"
  | "Done"
  | "Canceled"
  | "Duplicate";

export type StatusGroup = "Backlog" | "Unstarted" | "Started" | "Completed" | "Canceled";

export interface WorkflowState {
  name: string;
  group: StatusGroup;
  rgb: Rgb;
  position: number;
  default: boolean;
}

export type Priority = "None" | "Urgent" | "High" | "Medium" | "Low";

export type Rgb = [number, number, number];

export interface Member {
  name: string;
  handle: string;
  initials: string;
  rgb: Rgb;
}

export interface Label {
  name: string;
  rgb: Rgb;
  description: string;
  group: string | null;
  created: number;
}

export interface Attachment {
  name: string;
  size: number;
}

export interface Reaction {
  emoji: string;
  people: string[];
}

export interface Comment {
  author: string;
  body: string;
  day: number;
  /** Order within the day across comments and events; 0 (or missing) in a
   *  file written before it existed. */
  seq?: number;
  /** The file attached to the comment: its name and size, not its bytes. */
  attachment: Attachment | null;
  reactions: Reaction[];
}

export type IssueEventKind =
  | "Created"
  | "Status"
  | "Assigned"
  | "Priority"
  | "Title"
  | "Project"
  | "Due"
  | "Estimate"
  | "Cycle"
  | "Milestone"
  | "Labels"
  | "Restored";

export interface IssueEvent {
  kind: IssueEventKind;
  actor: string;
  day: number;
  /** Order within the day across comments and events; 0 (or missing) in a
   *  file written before it existed. */
  seq?: number;
  from: string | null;
  to: string | null;
}

export interface IssueLink {
  kind: "PullRequest" | "Url" | "Document";
  label: string;
  url: string;
  state?: "Open" | "Merged" | "Closed" | null;
}

export interface IssueRelation {
  kind: "Blocks" | "BlockedBy" | "Related" | "DuplicateOf";
  other: number;
}

export type LinkKind = IssueLink["kind"];
export type LinkState = NonNullable<IssueLink["state"]>;
export type RelationKind = IssueRelation["kind"];

export interface Issue {
  number: number;
  title: string;
  description: string;
  /** The name of a workspace workflow state. */
  status: string;
  priority: Priority;
  assignee: string | null;
  labels: string[];
  project: string;
  due: number | null;
  estimate: number | null;
  created: number;
  updated: number;
  comments: Comment[];
  parent: number | null;
  cycle: string | null;
  milestone: string | null;
  team: string;
  /** A new issue waits in triage until someone accepts or declines it. */
  triage: boolean;
  /** The day a reminder is due, if one is set. */
  remind: number | null;
  /** The day a snoozed triage issue returns to the queue. */
  snoozed_until?: number | null;
  /** Where the issue was dragged to under Manual ordering. */
  sort_order?: number | null;
  creator: string;
  links: IssueLink[];
  subscribers: string[];
  relations: IssueRelation[];
  /** The day the issue entered its current status. */
  status_since: number;
  /** What happened to the issue, oldest first. */
  events: IssueEvent[];
  /** A deleted issue stays in the file so it can be restored. */
  deleted: boolean;
}

export type ProjectStatus = "Backlog" | "Planned" | "InProgress" | "Completed" | "Canceled";

/** A named project status inside one of the five groups. */
export interface ProjectStatusDef {
  name: string;
  group: ProjectStatus;
  rgb: Rgb;
}

/** A reusable issue body and set of properties. */
export interface Template {
  id: number;
  name: string;
  title: string;
  description: string;
  project: string | null;
  team: string | null;
  status: Status | null;
  priority: Priority | null;
  labels: string[];
  assignee: string | null;
}
export type ProjectHealth = "OnTrack" | "AtRisk" | "OffTrack" | null;

export interface ProjectResource {
  label: string;
  url: string;
}

export interface ProjectUpdate {
  author: string;
  body: string;
  day: number;
  via: string | null;
}

export interface Initiative {
  name: string;
  description: string;
  owner: string | null;
  status: string;
  target: number | null;
  projects: string[];
  updates: ProjectUpdate[];
}

export interface Project {
  name: string;
  key: string;
  description: string;
  rgb: Rgb;
  lead: string | null;
  target: number | null;
  start: number | null;
  team: string;
  /** The name of a status in `store.project_statuses`. */
  status: string;
  health: ProjectHealth;
  priority: Priority;
  members: string[];
  resources: ProjectResource[];
  updates: ProjectUpdate[];
  archived: boolean;
  labels: string[];
  initiative: string | null;
}

export interface CustomEmoji {
  name: string;
  glyph: string;
}

export interface Team {
  name: string;
  key: string;
  rgb: Rgb;
  /** none | fibonacci | exponential | linear | tshirt */
  estimate_scale: EstimateScale;
}

export type EstimateScale = "none" | "fibonacci" | "exponential" | "linear" | "tshirt";

/** A long-form page: title, body, author, dates, a pin and linked issues. */
export interface Document {
  id: number;
  title: string;
  body: string;
  author: string;
  created: number;
  updated: number;
  pinned: boolean;
  team: string | null;
  issues: number[];
  comments?: DocumentComment[];
  /** Earlier bodies, oldest first. */
  versions?: { body: string; author: string; day: number }[];
}

export interface DocumentComment {
  author: string;
  body: string;
  /** The passage it is about; empty for the whole page. */
  quote: string;
  day: number;
  resolved: boolean;
}

/** A composer closed before it was filed. */
export interface Draft {
  id: number;
  title: string;
  description: string;
  project: string;
  team: string;
  labels: string[];
  parent: number | null;
  day: number;
}

export interface Milestone {
  name: string;
  project: string;
  target: number | null;
}

export interface Cycle {
  name: string;
  start: number;
  end: number;
  closed: boolean;
}

export interface SavedView {
  name: string;
  filter_label: string | null;
  filter_status: string[];
  project: string | null;
  mine: boolean;
  filter_assignee?: string | null;
  filter_text?: string;
  filter_priority?: string | null;
  filter_creator?: string | null;
  filter_due?: string | null;
  filter_created?: string | null;
  filter_updated?: string | null;
}

/** What a view narrows its issues by; an empty field shows everything. */
export interface ViewFilter {
  label: string | null;
  statuses: string[];
  assignee: string | null;
  project: string | null;
  text: string;
  priority?: string | null;
  creator?: string | null;
  /** One of DUE_WINDOWS. */
  due?: string | null;
  /** One of AGE_WINDOWS. */
  created?: string | null;
  updated?: string | null;
}

export type NotificationKind =
  | "Comment"
  | "Mention"
  | "Assigned"
  | "StatusChange"
  | "Review"
  | "Reminder";

export interface Notification {
  id: number;
  kind: NotificationKind;
  issue: number;
  actor: string;
  body: string;
  day: number;
  /** Who it is for; empty in a file written before this field existed. */
  to: string;
  read: boolean;
  archived: boolean;
  /** The day a snoozed notification comes back. */
  snoozed_until?: number | null;
}

export interface Store {
  workspace: string;
  workspace_description: string;
  me: string;
  teams: Team[];
  members: Member[];
  labels: Label[];
  /** The workspace project label set, separate from issue labels. */
  project_labels: Label[];
  /** The issue workflow states, seeded from the built-in seven. */
  workflow_states: WorkflowState[];
  /** Initiatives, groups of projects under a larger outcome. */
  initiatives: Initiative[];
  /** Custom emoji for the reaction picker: a name and its character. */
  custom_emojis: CustomEmoji[];
  projects: Project[];
  issues: Issue[];
  views: SavedView[];
  cycles: Cycle[];
  milestones: Milestone[];
  notifications: Notification[];
  label_groups: string[];
  next_number: number;
  /** The last sequence number given to an event or comment. */
  seq?: number;
  inbox_seen: number;
  favourites: number[];
  favourite_projects: string[];
  favourite_views: string[];
  /** The issue deleted last, so `#` can bring it back. */
  last_deleted: number | null;
  documents: Document[];
  next_document: number;
  drafts: Draft[];
  next_draft: number;
  project_statuses: ProjectStatusDef[];
  templates: Template[];
  next_template: number;
  initiatives_enabled: boolean;
  initiative_update_schedule: string;
  /** Weeks a repeating cycle lasts; 0 or missing means cycles are made by hand. */
  cycle_weeks?: number;
  setup_done: string[];
}

export type ScreenKind =
  | "inbox"
  | "issues"
  | "projects"
  | "views"
  | "view"
  | "cycles"
  | "cycle"
  | "documents"
  | "document"
  | "reviews"
  | "agent"
  | "automations"
  | "initiatives"
  | "archive"
  | "dashboards"
  | "customers"
  | "triage"
  | "search"
  | "drafts"
  | "members"
  | "teams"
  | "customize"
  | "settings"
  | "issue"
  | "project"
  | "home";

export interface Tab {
  /** Stable identity so a tab keeps its place when the same screen opens twice. */
  id: string;
  kind: ScreenKind;
  /** The team the screen belongs to, when it is a team screen. */
  team: string | null;
  /** Issue number for an issue tab, project name for a project tab. */
  target: string | null;
  /** Which view tab is selected, e.g. Active / Backlog / All issues. */
  view: string | null;
  title: string;
}

export interface DisplayOptions {
  layout: "list" | "board";
  group: string;
  subGroup: string;
  order: string;
  orderCompletedByRecency: boolean;
  completed: string;
  showSubIssues: boolean;
  nested: string;
  showEmptyGroups: boolean;
  showEmptyColumns: boolean;
  properties: string[];
  /** Group keys the person has folded away in this view. */
  collapsed: string[];
  /** Column keys the person hid from the board's column menus. */
  hidden: string[];
}

export interface UiState {
  tabs: Tab[];
  active: number;
  sidebarOpen: boolean;
  railOpen: boolean;
  /** Which of the views screen's two tabs was last open. */
  viewsTab: "issues" | "projects";
  /** Issues whose sub-issues block is folded away. */
  foldedSubIssues: number[];
  /** Sidebar sections the person hid from Customize sidebar. */
  sidebarHidden: string[];
  /** Display options per view, keyed by the view's own key. Only what was set
   *  is stored, so the window fills the rest from its own defaults. */
  display: Record<string, Partial<DisplayOptions>>;
  /** Display options a view of a kind starts from until it saves its own. */
  displayDefaults: Record<string, Partial<DisplayOptions>>;
  /** Filters each view has in force, keyed like the display options. */
  filters: Record<string, ViewFilter>;
  /** The view each screen opens first, keyed "issues" or "projects". */
  defaultView: Record<string, string>;
  /** Which inbox filter is in force: "all" or "unread". */
  inboxFilter: "all" | "unread";
  /** When set, a second tab pane shows this tab beside the active one. */
  splitTab: string | null;
}

export interface Snapshot {
  store: Store;
  ui: UiState;
}

export type Command =
  | { type: "UpdateIssue"; number: number; patch: Partial<Issue> }
  /** The same change over several picked issues, applied and saved once. */
  | {
      type: "UpdateIssues";
      numbers: number[];
      patch: Partial<Issue>;
      /** Labels to add to every picked issue, without touching the others. */
      labels_add?: string[];
    }
  | {
      type: "CreateIssue";
      title: string;
      description: string;
      project: string;
      team: string;
      status: string;
      priority: Priority;
      labels: string[];
      parent: number | null;
      assignee: string | null;
      triage?: boolean;
      /** Kept as the new issue's first comment. */
      attachment?: Attachment | null;
    }
  | { type: "DeleteIssue"; number: number }
  | { type: "SnoozeNotification"; id: number; until: number | null }
  | { type: "AddDocumentComment"; id: number; body: string; quote: string }
  | { type: "ResolveDocumentComment"; id: number; index: number; resolved: boolean }
  | { type: "RestoreDocumentVersion"; id: number; index: number }
  | { type: "ReorderIssues"; numbers: number[] }
  | { type: "RestoreIssue"; number: number }
  | { type: "SetIssueSubscribers"; number: number; subscribers: string[] }
  | { type: "UpdateWorkspace"; name: string; description?: string }
  | { type: "AddMember"; name: string; handle?: string }
  | { type: "RemoveMember"; name: string }
  | { type: "DeleteTeam"; name: string }
  | { type: "CreateDocument"; title: string; body?: string; team?: string | null }
  | {
      type: "UpdateDocument";
      id: number;
      patch: { title?: string; body?: string; pinned?: boolean; team?: string | null };
    }
  | { type: "DeleteDocument"; id: number }
  | { type: "LinkDocument"; document: number; number: number }
  | { type: "UnlinkDocument"; document: number; number: number }
  | {
      type: "SaveDraft";
      title: string;
      description?: string;
      project?: string;
      team?: string;
      labels?: string[];
      parent?: number | null;
    }
  | { type: "DeleteDraft"; id: number }
  | {
      type: "SaveTemplate";
      id?: number | null;
      name: string;
      title?: string;
      description?: string;
      project?: string | null;
      team?: string | null;
      status?: Status | null;
      priority?: Priority | null;
      labels?: string[];
      assignee?: string | null;
    }
  | { type: "DeleteTemplate"; id: number }
  | { type: "AddProjectStatus"; group: ProjectStatus; name: string; rgb?: Rgb | null }
  | {
      type: "UpdateProjectStatus";
      name: string;
      patch: { name?: string; rgb?: Rgb };
    }
  | { type: "DeleteProjectStatus"; name: string }
  | {
      type: "AddWorkflowState";
      group: StatusGroup;
      name: string;
      rgb?: Rgb | null;
    }
  | {
      type: "UpdateWorkflowState";
      name: string;
      patch: {
        name?: string;
        group?: StatusGroup;
        rgb?: Rgb;
        position?: number;
        default?: boolean;
      };
    }
  | { type: "DeleteWorkflowState"; name: string }
  | {
      type: "CreateInitiative";
      name: string;
      description?: string;
      owner?: string | null;
      status?: string;
      target?: number | null;
    }
  | {
      type: "UpdateInitiative";
      name: string;
      patch: {
        name?: string;
        description?: string;
        owner?: string | null;
        status?: string;
        target?: number | null;
      };
    }
  | { type: "DeleteInitiative"; name: string }
  | { type: "AddProjectToInitiative"; initiative: string; project: string }
  | { type: "RemoveProjectFromInitiative"; initiative: string; project: string }
  | { type: "AddInitiativeUpdate"; initiative: string; body: string }
  | {
      type: "UpdateFeatures";
      initiatives_enabled?: boolean;
      initiative_update_schedule?: string;
      cycle_weeks?: number;
    }
  | { type: "SetSetupDone"; id: string; done: boolean }
  | { type: "CreateTeam"; name: string; key: string; rgb?: Rgb | null }
  | { type: "UpdateTeam"; name: string; estimate_scale?: EstimateScale }
  | { type: "AddRelation"; number: number; kind: IssueRelation["kind"]; other: number }
  | { type: "RemoveRelation"; number: number; kind: IssueRelation["kind"]; other: number }
  | { type: "AddIssueLink"; number: number; link: IssueLink }
  | { type: "RemoveIssueLink"; number: number; label: string }
  | { type: "CreateMilestone"; project: string; name: string; target?: number | null }
  | { type: "UpdateMilestone"; project: string; name: string; target?: number | null }
  | { type: "DeleteMilestone"; project: string; name: string }
  | {
      type: "AddComment";
      number: number;
      body: string;
      attachment?: Attachment | null;
    }
  | { type: "SetIssueSubscribed"; number: number; subscribed: boolean }
  | { type: "SetIssueFavourite"; number: number; favourite: boolean }
  | { type: "UpdateProject"; name: string; patch: Partial<Project> }
  | { type: "AddProjectUpdate"; project: string; body: string; via: string | null }
  | { type: "AddProjectResource"; project: string; label: string; url: string }
  | { type: "RemoveProjectResource"; project: string; label: string }
  | {
      type: "CreateProject";
      name: string;
      key: string;
      team: string;
      description: string;
      lead: string | null;
      start: number | null;
      target: number | null;
    }
  | { type: "DeleteProject"; name: string }
  | {
      type: "AddLabel";
      name: string;
      rgb: Rgb;
      description: string;
      group: string | null;
    }
  | {
      type: "UpdateLabel";
      name: string;
      patch: {
        name?: string;
        description?: string;
        group?: string | null;
        rgb?: Rgb;
      };
    }
  | { type: "AddLabelGroup"; name: string }
  | { type: "RemoveLabelGroup"; name: string }
  | { type: "DeleteLabel"; name: string }
  | { type: "AddProjectLabel"; name: string; rgb?: Rgb | null }
  | { type: "DeleteProjectLabel"; name: string }
  | { type: "AddCustomEmoji"; name: string; glyph: string }
  | { type: "DeleteCustomEmoji"; name: string }
  | { type: "CreateView"; name: string; view: SavedView }
  | { type: "DeleteView"; name: string }
  | { type: "RenameView"; name: string; new_name: string }
  | { type: "UpdateView"; name: string; view: SavedView }
  | { type: "DuplicateView"; name: string; new_name?: string }
  | { type: "SetProjectFavourite"; name: string; favourite: boolean }
  | { type: "SetViewFavourite"; name: string; favourite: boolean }
  | { type: "CreateCycle"; name: string; start: number; end: number }
  | {
      type: "UpdateCycle";
      name: string;
      patch: { name?: string; start?: number; end?: number; closed?: boolean };
    }
  | { type: "CloseCycle"; name: string; closed: boolean }
  | { type: "DeleteCycle"; name: string }
  | { type: "MarkNotificationsRead" }
  | { type: "SetNotificationRead"; id: number }
  | { type: "SetReminder"; number: number; day: number | null }
  | { type: "ArchiveNotification"; id: number; archived: boolean }
  | { type: "ArchiveReadNotifications" }
  | { type: "EditComment"; number: number; index: number; body: string }
  | { type: "DeleteComment"; number: number; index: number }
  | { type: "ToggleReaction"; number: number; index: number; emoji: string }
  | { type: "SetUi"; patch: Partial<UiState> };
