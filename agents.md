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
├── pytest.ini                        # Pytest configuration
├── .coveragerc                       # Coverage settings (source=pyide, fail_under=80)
├── .gitignore
├── tests/                            # Python unit tests (pytest)
│   ├── __init__.py
│   ├── conftest.py                   # Shared fixtures (runtime, block, make_json_request)
│   ├── test_fields.py                # Field defaults and scope assignments
│   ├── test_handlers.py              # save_code, save_files, load_files, reset_code handlers
│   ├── test_studio_submit.py         # studio_submit handler
│   ├── test_student_view.py          # Filesystem seeding logic and template context
│   ├── test_studio_view.py           # Studio view template context
│   └── test_edge_cases.py            # Round-trips, corrupted data, boundary conditions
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

## Testing

### Setup

Tests use **pytest** with the XBlock SDK's `TestRuntime`. Install test dependencies:

```bash
pip install -e ".[test]"
```

This pulls in `pytest` and `pytest-cov`. The XBlock SDK (`XBlock` package) provides `xblock.test.tools.TestRuntime` and `xblock.field_data.DictFieldData` used by the test fixtures.

### Running Tests

```bash
# Run all tests
pytest

# With coverage
pytest --cov=pyide --cov-report=term-missing

# Single test file
pytest tests/test_handlers.py

# Single test
pytest tests/test_handlers.py::TestSaveFiles::test_syncs_student_code_with_main_py -v
```

### Test Structure

| File | Tests | What it covers |
|---|---|---|
| `tests/conftest.py` | — | Shared fixtures: `runtime`, `block`, `make_json_request()` |
| `tests/test_fields.py` | 14 | Field defaults (7) and scope assignments (7) |
| `tests/test_handlers.py` | 18 | `save_code` (4), `save_files` (6), `load_files` (3), `reset_code` (5) |
| `tests/test_studio_submit.py` | 4 | `studio_submit` handler: saves settings, casts types, preserves defaults |
| `tests/test_student_view.py` | 14 | Filesystem seeding logic: fresh vs returning student, main.py injection, corrupted JSON, template context |
| `tests/test_studio_view.py` | 7 | Studio view template context and corrupted JSON handling |
| `tests/test_edge_cases.py` | 12 | Round-trip save→load, reset→load, unicode, large file counts, `None` fields |
| **Total** | **69** | **94% branch coverage** of `pyide/` package |

### Test Fixtures (`conftest.py`)

- **`runtime`** — `TestRuntime` with `DictFieldData`, stubbed `handler_url`, `local_resource_url`, and `publish`
- **`block`** — Fresh `PythonIDEBlock` instance constructed via `runtime.construct_xblock_from_class()`
- **`make_json_request(data)`** — Builds a `webob.Request` POST with JSON body (used to call `@XBlock.json_handler` and `@XBlock.handler` methods directly)

### Testing Patterns

- **Handler tests** call the handler method directly with a `webob.Request`, then parse the JSON response body. No HTTP server needed.
- **View tests** mock `render_django_template` to capture the template context dict without requiring Django's template engine. This lets us test the seeding logic in isolation.
- **Field tests** are pure assertions against class-level `PythonIDEBlock.fields` metadata (no block instance needed for scope checks).

### Coverage

Current coverage: **94%** (127 statements, 10 branches). The uncovered 6% is the compatibility `try/except` import shims at the top of `pyide.py` (lines 15–16, 20–21) and `resource_string()` which is unused by the tests.

```
Name                Stmts   Miss Branch BrPart  Cover
-------------------------------------------------------
pyide/__init__.py       1      0      0      0   100%
pyide/fields.py        10      0      0      0   100%
pyide/pyide.py        116      8     10      0    94%
-------------------------------------------------------
TOTAL                 127      8     10      0    94%
```

### Adding New Tests

1. Create a new `tests/test_<area>.py` file or add to an existing one
2. Use the `block` fixture from `conftest.py` for a fresh XBlock instance
3. For handler tests, use `make_json_request(data)` and call the handler directly
4. For view tests, mock `block.loader.render_django_template` to capture context
5. Run `pytest --cov=pyide --cov-report=term-missing` to verify coverage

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
| Add/change XBlock fields | `pyide/fields.py` + add tests in `tests/test_fields.py` |
| Modify backend logic / add handlers | `pyide/pyide.py` + add tests in `tests/test_handlers.py` |
| Change IDE behavior / add features | `pyide/public/js/pyide.js` |
| Change Studio editor behavior | `pyide/public/js/pyide_edit.js` |
| Update student view layout | `pyide/templates/html/pyide.html` |
| Update Studio form layout | `pyide/templates/html/pyide_edit.html` |
| Change IDE appearance / theme | `pyide/public/css/pyide.css` |
| Change Studio editor appearance | `pyide/public/css/pyide_edit.css` |
| Add Python backend tests | `tests/test_*.py` using fixtures from `tests/conftest.py` |
