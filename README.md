# XBlock Python IDE

A full-featured Python IDE XBlock for Open edX with a **browser-based virtual filesystem**, multi-file editing, and in-browser Python execution.

![Python IDE XBlock — three-panel layout with file tree, code editor, and console](docs/pyide-screenshot.png)

## Features

### Core IDE
- **Three-panel layout**: File tree | Code editor (with tabs) | Console output
- **In-browser Python execution**: Uses [Pyodide](https://pyodide.org/) — no server-side execution needed
- **CodeMirror editor**: Full-featured code editor with syntax highlighting for Python, JavaScript, HTML, CSS, JSON, Markdown, and more
- **Keyboard shortcuts**:
  - `Ctrl+Enter` / `Cmd+Enter` — Run code
  - `Ctrl+S` / `Cmd+S` — Save all files

### Browser-Based Virtual Filesystem
- **IndexedDB persistence**: Files survive page reloads and browser restarts — stored entirely in the browser
- **Server-side backup**: Files are also saved to the Open edX user state for cross-device access
- **File tree panel**: Collapsible directory tree with icons per file type
- **Create / Rename / Delete**: Right-click context menu on files and folders
- **Multi-tab editing**: Open multiple files simultaneously with CodeMirror tabs
- **Folder support**: Create nested directory structures
- **Entry point selection**: Right-click any `.py` file to set it as the run entry point
- **File download**: Download any file from the context menu
- **Pyodide FS integration**: All files are mounted into Pyodide's virtual filesystem before execution, so Python code can `import` modules, `open()` files, and write output files
- **Two-way sync**: Files created or modified by Python code are detected and synced back to the browser filesystem

### Studio (Author) Features
- **TinyMCE for instructions**: Rich HTML instructions with code formatting
- **Starter code editor**: CodeMirror-powered Python editor for `main.py`
- **Starter files (JSON)**: Define additional files that are seeded when a student first opens the IDE
- **Configurable timeout**: Max execution time to prevent infinite loops

### Other
- **Resizable panels**: Drag the dividers to resize file tree, editor, and console
- **Dark theme**: Catppuccin-inspired dark theme (Dracula for CodeMirror)
- **Responsive**: Stacks vertically on mobile/narrow screens
- **File type icons**: Color-coded icons for `.py`, `.js`, `.html`, `.css`, `.json`, `.md`, `.txt`, `.csv`

## Architecture

```
┌───────────────────────────────────────────────────────────────┐
│  Instructions (HTML)                                          │
├──────────┬──┬───────────────────────┬──┬──────────────────────┤
│  Files   │  │  [main.py] [utils.py] │  │                      │
│          │  ├───────────────────────┤  │  Console Output       │
│  📁 lib/ │↔ │                       │↔ │  (stdout / stderr)    │
│  📄 main │  │   Code Editor         │  │                      │
│  📄 data │  │   (CodeMirror)        │  │                      │
│          │  │                       │  │                      │
├──────────┴──┴───────────────────────┴──┴──────────────────────┤
│  [▶ Run] [■ Stop]  ▶ main.py         Ready  [💾 Save All]     │
└───────────────────────────────────────────────────────────────┘
```

### Data Flow

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│  IndexedDB   │←───→│  In-Memory   │←───→│  Pyodide FS  │
│  (browser)   │     │  VFS (JS)    │     │  (WASM)      │
└──────┬───────┘     └──────┬───────┘     └──────────────┘
       │                    │
       │              ┌─────┴──────┐
       │              │  XBlock    │
       └─────────────→│  Server    │
                      │  (backup)  │
                      └────────────┘
```

1. **IndexedDB** is the primary persistent store (per-block, per-browser)
2. **In-memory VFS** (`vfs` object) is the working copy used by the editor
3. Before execution, all files are synced into **Pyodide's virtual filesystem**
4. After execution, new/modified files are synced back from Pyodide → VFS → IndexedDB
5. On explicit "Save All", files are also sent to the **XBlock server** as user state

## Installation

```bash
pip install -e /path/to/xblock-pyide
```

Or add to your Open edX requirements.

## Testing

The XBlock includes a comprehensive test suite with **69 tests** and **94% code coverage**.

### Quick Start

```bash
# Install with test dependencies
pip install -e ".[test]"

# Run all tests
pytest

# Run with coverage report
pytest --cov=pyide --cov-report=term-missing
```

### Test Structure

| File | Tests | Coverage |
|---|---|---|
| `test_fields.py` | 14 | Field defaults and scope assignments |
| `test_handlers.py` | 18 | `save_code`, `save_files`, `load_files`, `reset_code` |
| `test_studio_submit.py` | 4 | Studio settings handler |
| `test_student_view.py` | 14 | Filesystem seeding logic |
| `test_studio_view.py` | 7 | Studio view rendering |
| `test_edge_cases.py` | 12 | Round-trips, unicode, corrupted data |

Tests use the XBlock SDK's `TestRuntime` — no Django or LMS required.

## Studio Configuration

| Field | Description | Default |
|---|---|---|
| Display Name | Name shown in the course outline | "Python IDE" |
| Instructions (HTML) | Rich text instructions above the IDE | Basic instructions |
| Starter Code | Default Python code for `main.py` | `print("Hello, World!")` |
| Starter Files (JSON) | Additional files seeded for students | `{}` |
| Max Execution Time | Timeout in seconds | 30 |

### Starter Files Example

In the Studio editor, you can define additional starter files as JSON:

```json
{
    "data.txt": "Alice,95\nBob,87\nCharlie,92",
    "lib/helpers.py": "def greet(name):\n    return f'Hello, {name}!'",
    "lib/__init__.py": "",
    "README.md": "# My Project\nThis is a sample project."
}
```

Students will see these files in the file tree when they first open the IDE. Folders are created automatically from the file paths.

## How It Works

1. When a student opens the component, the filesystem is loaded from **IndexedDB** (or seeded from starter files on first visit)
2. The file tree renders all files and folders; clicking a file opens it in a new editor tab
3. **Pyodide** (Python + WebAssembly) is loaded from a CDN in the background
4. Clicking "Run" syncs all files into Pyodide's virtual filesystem, then executes the entry point file
5. Python code can `import` other files, `open()` data files, and write new files
6. After execution, any files created/modified by Python are synced back to the browser filesystem
7. "Save All" persists to both IndexedDB and the Open edX server

## Dependencies

All JavaScript dependencies are loaded from CDNs:

- [CodeMirror 5.65.16](https://codemirror.net/5/) — editor with modes for Python, JS, HTML, CSS, JSON, Markdown, XML
- [Pyodide 0.25.1](https://pyodide.org/) — CPython compiled to WebAssembly
- [TinyMCE 6.8.2](https://www.tiny.cloud/) — HTML editor (Studio only)

No server-side Python execution or Docker containers needed.

## Development

### Project Structure

```
xblock-pyide/
├── pyide/                    # Main Python package
│   ├── pyide.py              # XBlock class, views, handlers
│   ├── fields.py             # Field definitions
│   ├── templates/html/       # Django templates
│   └── public/               # JS, CSS assets
├── tests/                    # Pytest test suite
├── docs/                     # Screenshots, assets
├── setup.py                  # Package configuration
├── pytest.ini                # Test configuration
└── agents.md                 # Detailed guide for AI agents / developers
```

### Running Tests

```bash
pip install -e ".[test]"
pytest --cov=pyide
```

### Tutor Dev Setup

See [`agents.md`](agents.md) for detailed Tutor mount and install instructions.

Quick reference:
```bash
tutor mounts add lms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor mounts add cms:/path/to/xblock-pyide:/openedx/xblock-pyide
tutor dev restart lms cms
tutor dev exec lms pip install -e /openedx/xblock-pyide
tutor dev exec cms pip install -e /openedx/xblock-pyide
tutor dev restart lms cms
```

Then add `"pyide"` to the Advanced Module List in Studio.

## License

MIT
