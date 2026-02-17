# Agent Guide — xblock-pyide

## Overview

**xblock-pyide** is an Open edX XBlock that provides a full-featured, browser-based Python IDE. Students get a three-panel layout (file tree, code editor, console) with in-browser Python execution via [Pyodide](https://pyodide.org/) (CPython compiled to WebAssembly). No server-side code execution is required.

## Tech Stack

- **Backend**: Python (Open edX XBlock framework)
- **Frontend**: Vanilla JavaScript + jQuery (no build step, no bundler)
- **Editor**: CodeMirror 5.65.16 (loaded from CDN)
- **Python Runtime**: Pyodide 0.25.1 (loaded from CDN)
- **Studio HTML Editor**: TinyMCE 6.8.2 (loaded from CDN)
- **Persistence**: IndexedDB (primary, browser-local) + XBlock user_state fields (server backup)
- **Styling**: Plain CSS, Catppuccin-inspired dark theme, Dracula theme for CodeMirror

## Project Structure

```
xblock-pyide/
├── setup.py                          # Package setup, entry point: pyide = pyide:PythonIDEBlock
├── stubs.py                          # Stub code placeholder
├── README.md                         # User-facing documentation
├── .gitignore
└── pyide/                            # Main Python package
    ├── __init__.py                   # Exports PythonIDEBlock
    ├── fields.py                     # XBlock field definitions (PythonIDEFields mixin)
    ├── pyide.py                      # Core XBlock class with views and handlers
    ├── templates/
    │   └── html/
    │       ├── pyide.html            # Student view template (three-panel IDE)
    │       └── pyide_edit.html       # Studio editor template (settings form)
    └── public/
        ├── css/
        │   ├── pyide.css             # Student view styles (~786 lines)
        │   └── pyide_edit.css        # Studio view styles (~87 lines)
        └── js/
            ├── pyide.js              # Student view JS — IDE logic (~1192 lines)
            └── pyide_edit.js         # Studio view JS — settings editor (~181 lines)
```

## Architecture

### Backend (Python)

- **`pyide/fields.py`** — `PythonIDEFields` mixin class. Defines all XBlock fields:
  - `Scope.settings` (author-configured): `display_name`, `instructions`, `starter_code`, `starter_files`, `max_exec_time`
  - `Scope.user_state` (per-student): `student_code`, `student_files`
  - `starter_files` and `student_files` are JSON-serialized strings of `{ "path": "content" }` dicts

- **`pyide/pyide.py`** — `PythonIDEBlock` class. Key methods:
  - `student_view()` — Renders the IDE. Loads CodeMirror + Pyodide from CDNs. Seeds filesystem from `student_files` (if saved) or `starter_files`
  - `studio_view()` — Renders the Studio settings form with TinyMCE + CodeMirror editors
  - `save_code` (JSON handler) — Saves single file content
  - `save_files` (JSON handler) — Saves entire filesystem as JSON dict
  - `load_files` (JSON handler) — Returns saved student files
  - `reset_code` (JSON handler) — Clears student state and returns starter files
  - `studio_submit` (handler) — Saves Studio settings

### Frontend — Student View (`pyide.js`)

The JS is a single function `PythonIDEBlock(runtime, element)` (XBlock initialization pattern). Key subsystems:

1. **IndexedDB layer** — Functions: `openIDB`, `idbPut`, `idbDelete`, `idbGetAll`, `idbClear`, `idbSaveAll`. Database name is `pyide_fs_{blockId}` to isolate per XBlock instance.

2. **Virtual Filesystem (VFS)** — In-memory `vfs` object (`{ path: content }`). Functions: `vfsSet`, `vfsDelete`, `vfsRename`, `vfsGetContent`, `vfsListAll`, `vfsIsDir`, `vfsGetDirs`, `buildTree`.

3. **File Tree UI** — `renderFileTree` builds a collapsible tree from `vfs`. Supports click-to-open, right-click context menu (rename, delete, set entry point, download).

4. **Editor Tabs** — Multi-tab system using CodeMirror `Doc` objects. Functions: `openFile`, `switchToTab`, `closeTab`, `syncEditorToVfs`, `renderTabs`. Each tab has its own `CodeMirror.Doc` instance; `editor.swapDoc()` switches between them.

5. **Pyodide Integration**:
   - `loadPyodide()` — Loads Pyodide from CDN
   - `syncVfsToPyodide()` — Writes all VFS files into Pyodide's emscripten filesystem (`pyodide.FS.mkdirTree`, `pyodide.FS.writeFile`)
   - `syncPyodideToVfs()` — After execution, reads back files that Python may have created/modified
   - `runCode()` — Sets up stdout/stderr capture via custom `_PyideOutput` class, clears cached user modules, then `exec()`s the entry point file via `pyodide.runPythonAsync()`

6. **Toolbar** — Run, Stop, Save All, Reset buttons. Status indicator.

7. **Resizable Panels** — Drag handles between file tree / editor / console panels.

### Frontend — Studio View (`pyide_edit.js`)

Function `PythonIDEBlockStudio(runtime, element)`:
- Initializes TinyMCE on the instructions textarea
- Initializes CodeMirror (Python mode) on the starter code textarea
- Initializes CodeMirror (JSON mode) on the starter files textarea
- Save button collects all values, validates JSON, POSTs to `studio_submit`

### Data Flow

```
IndexedDB (browser) ←→ In-Memory VFS (JS) ←→ Pyodide FS (WASM)
        ↓                      ↓
        └──────→ XBlock Server (backup) ←────┘
```

- **IndexedDB** is the primary persistent store (survives reloads)
- **VFS** (`vfs` object) is the working copy
- Before run: VFS → Pyodide FS
- After run: Pyodide FS → VFS → IndexedDB
- On "Save All": VFS → IndexedDB + XBlock server

## Key Patterns & Conventions

- **No build system**: All JS/CSS is written directly, no transpilation, no npm
- **CDN dependencies**: CodeMirror, Pyodide, TinyMCE are loaded from CDNs at runtime
- **XBlock patterns**: Uses `ResourceLoader` for templates, `@XBlock.json_handler` and `@XBlock.handler` decorators, `Fragment` for assembling HTML/CSS/JS
- **Compatibility shims**: Try/except imports for `xblock.utils` vs `xblockutils` to support both newer (Quince+) and older Open edX releases
- **JSON-in-String fields**: `starter_files` and `student_files` are stored as JSON strings in `String` fields (not `Dict` fields), parsed/serialized in handlers
- **Block-scoped IDB**: IndexedDB database name includes the XBlock usage ID to prevent collisions between multiple IDE blocks on the same page

## XBlock Entry Point

Registered in `setup.py`:
```
xblock.v1 = pyide = pyide:PythonIDEBlock
```

## Development Notes

- Install in editable mode: `pip install -e .`
- The XBlock is designed for the Open edX LMS/Studio runtime
- All frontend logic lives in two JS files — no framework, no components
- CSS uses class prefixes `pyide-` to avoid style collisions with the LMS
- The `stubs.py` file at the root is a placeholder for instructor stub code

## Installing with Tutor (Dev Mode)

This section covers mounting and installing the XBlock in a **Tutor dev** environment. The local Tutor setup uses version **20.0.5** with `tutor dev` commands.

### Prerequisites

- Tutor installed and running in dev mode (`tutor dev start`)
- The XBlock source lives on the host at a known path, e.g. `/path/to/xblock-pyide`

### Step 1 — Mount the XBlock into the containers

Use Tutor's explicit mount syntax to bind-mount the XBlock source into both the **LMS** and **CMS** containers. This makes the source code available inside the container at runtime (and enables live edits without rebuilding).

```bash
tutor mounts add lms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor mounts add cms:/path/to/xblock-pyide:/openedx/xblock-pyide
```

> Replace `/path/to/xblock-pyide` with the actual absolute path on your host, e.g. `/Users/farhaanbukhsh/edx-devstack/xblocks_dev/xblock-pyide`.

Verify the mount was added:

```bash
tutor mounts list
```

You should see entries for both `lms` and `cms` pointing to `/openedx/xblock-pyide`.

### Step 2 — Restart the dev environment

After adding mounts, restart so the new volumes take effect:

```bash
tutor dev restart lms cms
```

### Step 3 — Install the XBlock (editable mode)

Shell into the **LMS** container and pip-install in editable mode:

```bash
tutor dev exec lms pip install -e /openedx/xblock-pyide
```

Do the same for **CMS** (Studio):

```bash
tutor dev exec cms pip install -e /openedx/xblock-pyide
```

> Because the mount is a bind-mount and install is editable (`-e`), any changes you make to the Python/JS/CSS/HTML source on the host are reflected immediately (restart the service if you change Python code).

### Step 4 — Restart LMS and CMS to pick up the new XBlock

```bash
tutor dev restart lms cms
```

### Step 5 — Enable the XBlock in Studio

1. Go to Studio → your course → **Settings** → **Advanced Settings**
2. In the **Advanced Module List** field, add `"pyide"` to the JSON array:
   ```json
   ["pyide"]
   ```
3. Click **Save Changes**
4. Now you can add the **Python IDE** component from **Advanced** in any unit

### Quick Reference (copy-paste)

```bash
# One-time setup (mount + install)
tutor mounts add lms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor mounts add cms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor dev restart lms cms
tutor dev exec lms pip install -e /openedx/xblock-pyide
tutor dev exec cms pip install -e /openedx/xblock-pyide
tutor dev restart lms cms

# After Python code changes (JS/CSS/HTML don't need this)
tutor dev restart lms cms
```

### Removing the Mount

If you want to remove the XBlock mount later:

```bash
tutor mounts remove lms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor mounts remove cms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor dev restart lms cms
```

### Troubleshooting

| Symptom | Fix |
|---|---|
| XBlock not appearing in Advanced components | Ensure `"pyide"` is in the Advanced Module List in Studio settings |
| `ModuleNotFoundError: No module named 'pyide'` | Re-run `pip install -e` in both LMS and CMS containers |
| Changes to Python not reflected | Restart: `tutor dev restart lms cms` |
| Changes to JS/CSS/HTML not reflected | Hard-refresh browser (`Ctrl+Shift+R`); static files are served directly from the mounted source |
| Mount not visible inside container | Check `tutor mounts list`, then `tutor dev exec lms ls /openedx/xblock-pyide` |
| Permission errors | Ensure the host directory is readable; check `OPENEDX_USER_ID` in dev compose config |

## Common Modification Points

| Task | File(s) |
|---|---|
| Add/change XBlock fields | `pyide/fields.py` |
| Modify backend logic / add handlers | `pyide/pyide.py` |
| Change IDE behavior / add features | `pyide/public/js/pyide.js` |
| Change Studio editor behavior | `pyide/public/js/pyide_edit.js` |
| Update student view layout | `pyide/templates/html/pyide.html` |
| Update Studio form layout | `pyide/templates/html/pyide_edit.html` |
| Change IDE appearance / theme | `pyide/public/css/pyide.css` |
| Change Studio editor appearance | `pyide/public/css/pyide_edit.css` |
