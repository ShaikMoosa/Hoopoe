"""Writes the sample workspace the app opens with on a fresh machine.

It is deliberately made up: no real issue titles, names or links. The shape is
the one the Rust core and the browser fixture both read.
"""
import json
import pathlib

TODAY = 20800  # days since the Unix epoch, a fixed date so the file is stable

members = [
    {"name": "Avery Quinn", "handle": "avery", "initials": "AQ", "rgb": [226, 62, 130]},
    {"name": "Sam Rivera", "handle": "sam", "initials": "SR", "rgb": [49, 182, 201]},
    {"name": "Jo Okafor", "handle": "jo", "initials": "JO", "rgb": [73, 179, 130]},
]

labels = [
    {"name": "Design", "rgb": [232, 82, 152]},
    {"name": "Bug", "rgb": [255, 91, 99]},
    {"name": "Feature", "rgb": [182, 134, 255]},
    {"name": "Epic", "rgb": [92, 106, 211]},
    {"name": "Testing", "rgb": [73, 179, 130]},
    {"name": "Backend", "rgb": [248, 154, 67]},
    {"name": "Frontend", "rgb": [49, 182, 201]},
]

projects = [
    {
        "name": "Font preview",
        "key": "FNT",
        "description": "The canvas that shows a typeface at any size.",
        "rgb": [124, 108, 255],
        "lead": "Avery Quinn",
        "target": TODAY + 30,
        "start": TODAY - 20,
        "team": "Design",
        "status": "InProgress",
        "health": "OnTrack",
        "priority": "High",
        "members": ["Avery Quinn", "Sam Rivera"],
        "resources": [],
        "updates": [],
        "archived": False,
    },
    {
        "name": "Export pipeline",
        "key": "EXP",
        "description": "Turning a drawing into a font file.",
        "rgb": [49, 182, 201],
        "lead": "Sam Rivera",
        "target": TODAY + 60,
        "start": TODAY - 10,
        "team": "Design",
        "status": "Planned",
        "health": None,
        "priority": "Medium",
        "members": ["Sam Rivera"],
        "resources": [],
        "updates": [],
        "archived": False,
    },
    {
        "name": "Design system",
        "key": "DSY",
        "description": "The tokens and components the app is drawn with.",
        "rgb": [232, 82, 152],
        "lead": None,
        "target": None,
        "start": None,
        "team": "Design",
        "status": "Backlog",
        "health": None,
        "priority": "Low",
        "members": [],
        "resources": [],
        "updates": [],
        "archived": False,
    },
    {
        "name": "Docs",
        "key": "DOC",
        "description": "The handbook that ships with the app.",
        "rgb": [73, 179, 130],
        "lead": "Jo Okafor",
        "target": None,
        "start": None,
        "team": "Design",
        "status": "Backlog",
        "health": None,
        "priority": "None",
        "members": ["Jo Okafor"],
        "resources": [],
        "updates": [],
        "archived": False,
    },
]


def issue(number, title, project, status, priority="None", labels_=None, assignee=None,
          parent=None, description="", due=None, created=TODAY - 12):
    return {
        "number": number,
        "title": title,
        "description": description,
        "status": status,
        "priority": priority,
        "assignee": assignee,
        "labels": labels_ or [],
        "project": project,
        "due": due,
        "estimate": None,
        "created": created,
        "updated": created,
        "comments": [],
        "parent": parent,
        "cycle": None,
        "team": "Design",
        "creator": "Avery Quinn",
        "links": [],
        "subscribers": ["Avery Quinn"],
        "relations": [],
    }


issues = [
    issue(1, "Epic: glyph preview at every size", "Font preview", "InProgress", "High",
          ["Epic"], "Avery Quinn",
          description="The preview has to stay sharp from 8 px to 400 px."),
    issue(2, "Draw the glyph outline with the pen tool", "Font preview", "Todo", "High",
          ["Feature"], "Avery Quinn", parent=1),
    issue(3, "Keep the glyph grid aligned while zooming", "Font preview", "Todo", "Medium",
          ["Bug"], "Sam Rivera", parent=1),
    issue(4, "Show the glyph metrics in the side panel", "Font preview", "Backlog", "Medium",
          ["Feature"], None, parent=1),
    issue(5, "Export a font file from the drawing", "Export pipeline", "InProgress", "Urgent",
          ["Epic", "Backend"], "Sam Rivera"),
    issue(6, "Round the coordinates before writing the file", "Export pipeline", "Todo", "High",
          ["Backend"], "Sam Rivera", parent=5),
    issue(7, "Check the file opens in a second tool", "Export pipeline", "Backlog", "Medium",
          ["Testing"], "Jo Okafor", parent=5),
    issue(8, "Pick the colour tokens for the dark theme", "Design system", "Todo", "Medium",
          ["Design"], "Avery Quinn"),
    issue(9, "Write the spacing scale down in one place", "Design system", "Backlog", "Low",
          ["Design"], None),
    issue(10, "Document the keyboard shortcuts", "Docs", "Todo", "Low", ["Feature"], "Jo Okafor"),
    issue(11, "Add a first-run guide", "Docs", "Backlog", "None", [], None),
    issue(12, "Fix the toolbar wrapping on a narrow window", "Design system", "Done", "Medium",
          ["Bug", "Frontend"], "Sam Rivera"),
    issue(13, "Cache the outline so redraws are instant", "Font preview", "Done", "High",
          ["Feature", "Backend"], "Sam Rivera"),
    issue(14, "Name the layers after the glyph they hold", "Font preview", "Done", "Low",
          ["Design"], "Avery Quinn"),
    issue(15, "Handle a missing font file without crashing", "Export pipeline", "Done", "High",
          ["Bug", "Backend"], "Jo Okafor"),
    issue(16, "Keep the window title in step with the open tab", "Design system", "Done", "Low",
          ["Frontend"], "Avery Quinn"),
    issue(17, "Spell-check the handbook", "Docs", "Done", "None", ["Testing"], "Jo Okafor"),
    issue(18, "Support undo for a glyph move", "Font preview", "Backlog", "Medium",
          ["Feature"], None),
    issue(19, "Warn when two glyphs share a name", "Font preview", "Backlog", "Medium",
          ["Bug"], None),
    issue(20, "Save the window size between runs", "Design system", "Backlog", "Low",
          ["Frontend"], None),
    issue(21, "Let a project carry a target date", "Export pipeline", "Backlog", "Low",
          ["Feature"], None),
    issue(22, "Show a progress ring on an epic", "Font preview", "Todo", "Medium",
          ["Feature", "Frontend"], "Avery Quinn", parent=1),
    issue(101, "Tidy the sample workspace", "Docs", "Backlog", "None", ["Design"], None),
]

store = {
    "workspace": "Hoopoe",
    "me": "Avery Quinn",
    "teams": [{"name": "Design", "key": "DSN", "rgb": [226, 62, 130]}],
    "members": members,
    "labels": labels,
    "projects": projects,
    "issues": issues,
    "views": [],
    "cycles": [],
    "milestones": [],
    "notifications": [],
    "next_number": 102,
    "inbox_seen": TODAY,
    "favourites": [],
}

ui = {
    "tabs": [
        {
            "id": "issues:Design:all",
            "kind": "issues",
            "team": "Design",
            "target": None,
            "view": "all",
            "title": "All issues",
        }
    ],
    "active": 0,
    "sidebarOpen": True,
    "railOpen": True,
    "display": {},
}

path = pathlib.Path("seed/workspace.json")
path.write_text(json.dumps({"store": store, "ui": ui}, indent=2) + "\n", encoding="utf-8")
print(f"wrote {path} with {len(issues)} issues and {len(projects)} projects")
