/* ============================================================
   Python IDE XBlock — Student View JavaScript
   ============================================================
   Features:
   - Browser-based virtual filesystem (IndexedDB-backed)
   - File tree with create/rename/delete
   - Multi-tab code editor (CodeMirror)
   - Pyodide integration with virtual FS mounting
   ============================================================ */

function PythonIDEBlock(runtime, element) {
    'use strict';

    // ==========================================================
    // DOM References
    // ==========================================================
    var $wrapper       = $(element).find('.pyide-xblock-wrapper');
    var $editorTextarea = $(element).find('.pyide-code-editor');
    var $consoleOutput = $(element).find('.pyide-console-output');
    var $consoleBody   = $(element).find('.pyide-console-body');
    var $runBtn        = $(element).find('.pyide-run-btn');
    var $stopBtn       = $(element).find('.pyide-stop-btn');
    var $saveBtn       = $(element).find('.pyide-save-btn');
    var $resetBtn      = $(element).find('.pyide-reset-btn');
    var $clearBtn      = $(element).find('.pyide-clear-btn');
    var $loadingOverlay = $(element).find('.pyide-loading-overlay');
    var $statusIndicator = $(element).find('.pyide-status-indicator');
    var $statusText    = $(element).find('.pyide-status-text');
    var $container     = $(element).find('.pyide-container');
    var $editorPanel   = $(element).find('.pyide-editor-panel');
    var $consolePanel  = $(element).find('.pyide-console-panel');
    var $filetreePanel = $(element).find('.pyide-filetree-panel');
    var $filetreeRoot  = $(element).find('.pyide-filetree-root');
    var $tabsContainer = $(element).find('.pyide-tabs-container');
    var $editorBody    = $(element).find('.pyide-editor-body');
    var $editorEmpty   = $(element).find('.pyide-editor-empty');
    var $newFileBtn    = $(element).find('.pyide-new-file-btn');
    var $newFolderBtn  = $(element).find('.pyide-new-folder-btn');
    var $contextMenu   = $(element).find('.pyide-context-menu');
    var $runFileName   = $(element).find('.pyide-run-file-name');
    var $resizeLeft    = $(element).find('.pyide-resize-handle-left');
    var $resizeRight   = $(element).find('.pyide-resize-handle-right');

    // ==========================================================
    // Config
    // ==========================================================
    var maxExecTime = parseInt($wrapper.data('max-exec-time')) || 30;
    var starterCode = $wrapper.data('starter-code') || '';
    var initialFiles, starterFiles;

    // Read filesystem data from embedded script tags (safer than data attributes for JSON)
    try {
        initialFiles = JSON.parse($(element).find('.pyide-initial-files-data').text() || '{}');
    } catch(e) { initialFiles = {}; }
    try {
        starterFiles = JSON.parse($(element).find('.pyide-starter-files-data').text() || '{}');
    } catch(e) { starterFiles = {}; }

    // ==========================================================
    // Handler URLs
    // ==========================================================
    var saveCodeUrl  = runtime.handlerUrl(element, 'save_code');
    var saveFilesUrl = runtime.handlerUrl(element, 'save_files');
    var loadFilesUrl = runtime.handlerUrl(element, 'load_files');
    var resetUrl     = runtime.handlerUrl(element, 'reset_code');

    // ==========================================================
    // State
    // ==========================================================
    var editor = null;
    var pyodide = null;
    var isRunning = false;
    var execTimeout = null;
    var pyodideReady = false;
    var entryPoint = 'main.py';

    // Virtual filesystem state: { path: content }
    // Paths are relative, use '/' separator, no leading slash
    var vfs = {};
    // Open editor tabs: [ { path: string, doc: CodeMirror.Doc } ]
    var openTabs = [];
    var activeTabPath = null;
    // IndexedDB handle
    var idb = null;
    var DB_NAME = 'pyide_fs';
    var DB_VERSION = 1;
    var STORE_NAME = 'files';

    // Unique key for this block instance (so multiple blocks don't collide)
    var blockId = $wrapper.closest('[data-usage-id]').data('usage-id') ||
                  $wrapper.closest('[data-usage]').data('usage') ||
                  'default';

    // ==========================================================
    // IndexedDB — Browser Filesystem Persistence
    // ==========================================================
    function openIDB(callback) {
        var request = indexedDB.open(DB_NAME + '_' + blockId, DB_VERSION);

        request.onupgradeneeded = function(event) {
            var db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'path' });
            }
        };

        request.onsuccess = function(event) {
            idb = event.target.result;
            if (callback) callback(null, idb);
        };

        request.onerror = function(event) {
            console.error('IndexedDB error:', event.target.error);
            if (callback) callback(event.target.error);
        };
    }

    function idbPut(path, content, callback) {
        if (!idb) { if (callback) callback(new Error('DB not open')); return; }
        var tx = idb.transaction([STORE_NAME], 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        store.put({ path: path, content: content });
        tx.oncomplete = function() { if (callback) callback(null); };
        tx.onerror = function(e) { if (callback) callback(e.target.error); };
    }

    function idbDelete(path, callback) {
        if (!idb) { if (callback) callback(new Error('DB not open')); return; }
        var tx = idb.transaction([STORE_NAME], 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        store.delete(path);
        tx.oncomplete = function() { if (callback) callback(null); };
        tx.onerror = function(e) { if (callback) callback(e.target.error); };
    }

    function idbGetAll(callback) {
        if (!idb) { if (callback) callback(new Error('DB not open'), {}); return; }
        var tx = idb.transaction([STORE_NAME], 'readonly');
        var store = tx.objectStore(STORE_NAME);
        var request = store.getAll();
        request.onsuccess = function() {
            var files = {};
            (request.result || []).forEach(function(item) {
                files[item.path] = item.content;
            });
            if (callback) callback(null, files);
        };
        request.onerror = function(e) { if (callback) callback(e.target.error, {}); };
    }

    function idbClear(callback) {
        if (!idb) { if (callback) callback(new Error('DB not open')); return; }
        var tx = idb.transaction([STORE_NAME], 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        store.clear();
        tx.oncomplete = function() { if (callback) callback(null); };
        tx.onerror = function(e) { if (callback) callback(e.target.error); };
    }

    function idbSaveAll(files, callback) {
        if (!idb) { if (callback) callback(new Error('DB not open')); return; }
        var tx = idb.transaction([STORE_NAME], 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        store.clear();
        Object.keys(files).forEach(function(path) {
            store.put({ path: path, content: files[path] });
        });
        tx.oncomplete = function() { if (callback) callback(null); };
        tx.onerror = function(e) { if (callback) callback(e.target.error); };
    }

    // ==========================================================
    // Virtual Filesystem Operations
    // ==========================================================
    function vfsSet(path, content) {
        vfs[path] = content;
        idbPut(path, content);
    }

    function vfsDelete(path) {
        delete vfs[path];
        idbDelete(path);
    }

    function vfsRename(oldPath, newPath) {
        if (vfs.hasOwnProperty(oldPath)) {
            vfs[newPath] = vfs[oldPath];
            delete vfs[oldPath];
            idbDelete(oldPath);
            idbPut(newPath, vfs[newPath]);
        }
    }

    function vfsGetContent(path) {
        return vfs.hasOwnProperty(path) ? vfs[path] : '';
    }

    function vfsListAll() {
        return Object.keys(vfs);
    }

    function vfsIsDir(path) {
        // A "directory" is any path that other files start with
        var prefix = path.endsWith('/') ? path : path + '/';
        return Object.keys(vfs).some(function(p) { return p.startsWith(prefix); });
    }

    // Get all unique directory paths from the filesystem
    function vfsGetDirs() {
        var dirs = {};
        Object.keys(vfs).forEach(function(path) {
            var parts = path.split('/');
            for (var i = 1; i < parts.length; i++) {
                dirs[parts.slice(0, i).join('/')] = true;
            }
        });
        return Object.keys(dirs);
    }

    // Build a tree structure from flat paths
    function buildTree() {
        var root = { name: '', children: {}, files: [] };

        Object.keys(vfs).sort().forEach(function(path) {
            var parts = path.split('/');
            var node = root;

            for (var i = 0; i < parts.length - 1; i++) {
                var dirName = parts[i];
                if (!node.children[dirName]) {
                    node.children[dirName] = { name: dirName, children: {}, files: [] };
                }
                node = node.children[dirName];
            }

            node.files.push({
                name: parts[parts.length - 1],
                path: path
            });
        });

        return root;
    }

    // ==========================================================
    // File Tree UI
    // ==========================================================
    function renderFileTree() {
        var tree = buildTree();
        $filetreeRoot.empty();
        renderTreeNode(tree, $filetreeRoot, '');
    }

    function renderTreeNode(node, $parent, currentPath) {
        // Sort: directories first, then files
        var dirNames = Object.keys(node.children).sort();
        var files = node.files.sort(function(a, b) {
            return a.name.localeCompare(b.name);
        });

        // Render directories
        dirNames.forEach(function(dirName) {
            var child = node.children[dirName];
            var dirPath = currentPath ? currentPath + '/' + dirName : dirName;
            var $li = $('<li class="pyide-tree-dir"></li>');
            var $header = $('<div class="pyide-tree-item pyide-tree-dir-header" data-path="' +
                escapeAttr(dirPath) + '"></div>');
            $header.append(
                '<span class="pyide-tree-toggle">▸</span>' +
                '<svg class="pyide-tree-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
                '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>' +
                '<span class="pyide-tree-name">' + escapeHtml(dirName) + '</span>'
            );
            $li.append($header);

            var $subList = $('<ul class="pyide-tree-children" style="display:none;"></ul>');
            renderTreeNode(child, $subList, dirPath);
            $li.append($subList);

            // Toggle on click
            $header.on('click', function(e) {
                e.stopPropagation();
                var $toggle = $(this).find('.pyide-tree-toggle');
                var $children = $(this).siblings('.pyide-tree-children');
                var isOpen = $children.is(':visible');
                $children.slideToggle(150);
                $toggle.text(isOpen ? '▸' : '▾');
                $(this).find('.pyide-tree-icon').toggleClass('pyide-tree-icon-open', !isOpen);
            });

            // Right-click context menu
            $header.on('contextmenu', function(e) {
                e.preventDefault();
                e.stopPropagation();
                showContextMenu(e, dirPath, 'dir');
            });

            $parent.append($li);
        });

        // Render files
        files.forEach(function(file) {
            var $li = $('<li class="pyide-tree-file"></li>');
            var $item = $('<div class="pyide-tree-item pyide-tree-file-item" data-path="' +
                escapeAttr(file.path) + '"></div>');

            var icon = getFileIcon(file.name);
            var entryMarker = (file.path === entryPoint) ?
                '<span class="pyide-entry-marker" title="Entry point">▶</span>' : '';

            $item.append(icon + '<span class="pyide-tree-name">' +
                escapeHtml(file.name) + '</span>' + entryMarker);

            // Click to open file
            $item.on('click', function(e) {
                e.stopPropagation();
                openFile(file.path);
            });

            // Right-click context menu
            $item.on('contextmenu', function(e) {
                e.preventDefault();
                e.stopPropagation();
                showContextMenu(e, file.path, 'file');
            });

            // Mark active
            if (file.path === activeTabPath) {
                $item.addClass('pyide-tree-active');
            }

            $li.append($item);
            $parent.append($li);
        });
    }

    function getFileIcon(filename) {
        var ext = filename.split('.').pop().toLowerCase();
        var color = '#7f849c';
        switch(ext) {
            case 'py':  color = '#f9e2af'; break;
            case 'js':  color = '#f9e2af'; break;
            case 'html': color = '#fab387'; break;
            case 'css': color = '#89b4fa'; break;
            case 'json': color = '#a6e3a1'; break;
            case 'txt': color = '#cdd6f4'; break;
            case 'md':  color = '#89b4fa'; break;
            case 'csv': color = '#a6e3a1'; break;
        }
        return '<svg class="pyide-tree-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="' +
            color + '" stroke-width="2">' +
            '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>' +
            '<polyline points="14 2 14 8 20 8"></polyline></svg>';
    }

    // ==========================================================
    // Context Menu
    // ==========================================================
    var contextTarget = null;
    var contextType = null;

    function showContextMenu(e, path, type) {
        contextTarget = path;
        contextType = type;

        // Show/hide relevant items
        $contextMenu.find('.pyide-ctx-set-entry').toggle(type === 'file' && path.endsWith('.py'));
        $contextMenu.find('.pyide-ctx-download').toggle(type === 'file');

        var offset = $wrapper.offset();
        $contextMenu.css({
            display: 'block',
            left: e.pageX - offset.left + 'px',
            top: e.pageY - offset.top + 'px'
        });
    }

    function hideContextMenu() {
        $contextMenu.hide();
        contextTarget = null;
        contextType = null;
    }

    // Handle context menu clicks
    $contextMenu.on('click', 'li', function(e) {
        var action = $(this).data('action');
        var path = contextTarget;
        var type = contextType;
        hideContextMenu();
        if (!path) return;

        switch(action) {
            case 'rename':
                promptRename(path, type);
                break;
            case 'delete':
                confirmDelete(path, type);
                break;
            case 'set-entry':
                setEntryPoint(path);
                break;
            case 'download':
                downloadFile(path);
                break;
        }
    });

    // Close context menu on click elsewhere
    $(document).on('click', function() { hideContextMenu(); });

    // ==========================================================
    // File/Folder Operations
    // ==========================================================
    function createFile(parentDir) {
        var name = prompt('Enter file name:', 'untitled.py');
        if (!name || !name.trim()) return;
        name = name.trim();

        var path = parentDir ? parentDir + '/' + name : name;
        if (vfs.hasOwnProperty(path)) {
            alert('A file with that name already exists.');
            return;
        }

        var defaultContent = '';
        if (name.endsWith('.py')) {
            defaultContent = '# ' + name + '\n';
        }

        vfsSet(path, defaultContent);
        renderFileTree();
        openFile(path);
        autosaveToServer();
    }

    function createFolder(parentDir) {
        var name = prompt('Enter folder name:', 'new_folder');
        if (!name || !name.trim()) return;
        name = name.trim();

        var path = parentDir ? parentDir + '/' + name : name;

        // Create a .gitkeep-like placeholder so the folder exists
        var placeholderPath = path + '/.folder';
        if (vfs.hasOwnProperty(placeholderPath)) {
            alert('A folder with that name already exists.');
            return;
        }

        vfsSet(placeholderPath, '');
        renderFileTree();
        autosaveToServer();
    }

    function promptRename(path, type) {
        var oldName = path.split('/').pop();
        var newName = prompt('Rename "' + oldName + '" to:', oldName);
        if (!newName || !newName.trim() || newName.trim() === oldName) return;
        newName = newName.trim();

        var parts = path.split('/');
        parts[parts.length - 1] = newName;
        var newPath = parts.join('/');

        if (type === 'file') {
            if (vfs.hasOwnProperty(newPath)) {
                alert('A file with that name already exists.');
                return;
            }
            // Update tab if open
            var tabIdx = findTabIndex(path);
            if (tabIdx >= 0) {
                openTabs[tabIdx].path = newPath;
            }
            if (activeTabPath === path) {
                activeTabPath = newPath;
            }
            if (entryPoint === path) {
                entryPoint = newPath;
                $runFileName.text(newPath);
            }
            vfsRename(path, newPath);
        } else {
            // Rename directory — rename all files with that prefix
            var oldPrefix = path + '/';
            var newPrefix = parts.slice(0, -1).join('/');
            newPrefix = (newPrefix ? newPrefix + '/' : '') + newName + '/';

            var toRename = [];
            Object.keys(vfs).forEach(function(p) {
                if (p === path || p.startsWith(oldPrefix)) {
                    toRename.push(p);
                }
            });

            toRename.forEach(function(oldP) {
                var newP = newPrefix + oldP.substring(oldPrefix.length);
                // Update tabs
                var ti = findTabIndex(oldP);
                if (ti >= 0) openTabs[ti].path = newP;
                if (activeTabPath === oldP) activeTabPath = newP;
                if (entryPoint === oldP) { entryPoint = newP; $runFileName.text(newP); }
                vfsRename(oldP, newP);
            });
        }

        renderFileTree();
        renderTabs();
        autosaveToServer();
    }

    function confirmDelete(path, type) {
        var msg = type === 'file' ?
            'Delete "' + path.split('/').pop() + '"?' :
            'Delete folder "' + path.split('/').pop() + '" and all its contents?';
        if (!confirm(msg)) return;

        if (type === 'file') {
            closeTab(path);
            vfsDelete(path);
        } else {
            var prefix = path + '/';
            Object.keys(vfs).forEach(function(p) {
                if (p.startsWith(prefix)) {
                    closeTab(p);
                    vfsDelete(p);
                }
            });
        }

        renderFileTree();
        renderTabs();
        autosaveToServer();
    }

    function setEntryPoint(path) {
        entryPoint = path;
        $runFileName.text(path);
        renderFileTree();
        appendToConsole('▶ Entry point set to: ' + path + '\n', 'info');
    }

    function downloadFile(path) {
        var content = vfsGetContent(path);
        var blob = new Blob([content], { type: 'text/plain' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = path.split('/').pop();
        a.click();
        URL.revokeObjectURL(a.href);
    }

    // ==========================================================
    // Editor Tabs
    // ==========================================================
    function findTabIndex(path) {
        for (var i = 0; i < openTabs.length; i++) {
            if (openTabs[i].path === path) return i;
        }
        return -1;
    }

    function openFile(path) {
        if (!vfs.hasOwnProperty(path)) return;
        // Skip .folder placeholders
        if (path.endsWith('/.folder')) return;

        var idx = findTabIndex(path);
        if (idx < 0) {
            // Create a new CodeMirror Doc for this file
            var mode = getModeForFile(path);
            var doc = CodeMirror.Doc(vfsGetContent(path), mode);
            openTabs.push({ path: path, doc: doc });
        }

        activeTabPath = path;
        switchToTab(path);
        renderTabs();
        renderFileTree();
    }

    function switchToTab(path) {
        var idx = findTabIndex(path);
        if (idx < 0 || !editor) return;

        // Save current doc content back to vfs before switching
        if (activeTabPath && activeTabPath !== path) {
            syncEditorToVfs();
        }

        activeTabPath = path;
        var tab = openTabs[idx];
        editor.swapDoc(tab.doc);
        $editorBody.show();
        $editorEmpty.hide();
    }

    function closeTab(path) {
        var idx = findTabIndex(path);
        if (idx < 0) return;

        // Save content first
        if (path === activeTabPath && editor) {
            vfsSet(path, editor.getValue());
        }

        openTabs.splice(idx, 1);

        if (activeTabPath === path) {
            if (openTabs.length > 0) {
                var newIdx = Math.min(idx, openTabs.length - 1);
                activeTabPath = openTabs[newIdx].path;
                switchToTab(activeTabPath);
            } else {
                activeTabPath = null;
                $editorBody.hide();
                $editorEmpty.show();
            }
        }

        renderTabs();
        renderFileTree();
    }

    function syncEditorToVfs() {
        if (!editor || !activeTabPath) return;
        var content = editor.getValue();
        vfsSet(activeTabPath, content);
    }

    function renderTabs() {
        $tabsContainer.empty();

        openTabs.forEach(function(tab) {
            var name = tab.path.split('/').pop();
            var isActive = tab.path === activeTabPath;
            var $tab = $('<div class="pyide-tab' + (isActive ? ' pyide-tab-active' : '') +
                '" data-path="' + escapeAttr(tab.path) + '"></div>');

            var icon = getFileIconSmall(name);
            $tab.append(icon + '<span class="pyide-tab-name">' + escapeHtml(name) + '</span>');

            // Close button
            var $close = $('<span class="pyide-tab-close" title="Close">&times;</span>');
            $close.on('click', function(e) {
                e.stopPropagation();
                closeTab(tab.path);
            });
            $tab.append($close);

            // Switch tab on click
            $tab.on('click', function() {
                syncEditorToVfs();
                activeTabPath = tab.path;
                switchToTab(tab.path);
                renderTabs();
                renderFileTree();
            });

            $tabsContainer.append($tab);
        });
    }

    function getFileIconSmall(filename) {
        var ext = filename.split('.').pop().toLowerCase();
        var color = '#7f849c';
        switch(ext) {
            case 'py':  color = '#f9e2af'; break;
            case 'js':  color = '#f9e2af'; break;
            case 'html': color = '#fab387'; break;
            case 'css': color = '#89b4fa'; break;
            case 'json': color = '#a6e3a1'; break;
            case 'txt': color = '#cdd6f4'; break;
            case 'md':  color = '#89b4fa'; break;
        }
        return '<svg class="pyide-tab-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="' +
            color + '" stroke-width="2">' +
            '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>' +
            '<polyline points="14 2 14 8 20 8"></polyline></svg>';
    }

    function getModeForFile(path) {
        var ext = path.split('.').pop().toLowerCase();
        switch(ext) {
            case 'py': return 'python';
            case 'js': return 'javascript';
            case 'json': return { name: 'javascript', json: true };
            case 'html': return 'htmlmixed';
            case 'css': return 'css';
            case 'xml': return 'xml';
            case 'md': return 'markdown';
            default: return 'python';
        }
    }

    // ==========================================================
    // Initialize CodeMirror Editor
    // ==========================================================
    function initEditor() {
        editor = CodeMirror.fromTextArea($editorTextarea[0], {
            mode: 'python',
            theme: 'dracula',
            lineNumbers: true,
            matchBrackets: true,
            autoCloseBrackets: true,
            styleActiveLine: true,
            indentUnit: 4,
            tabSize: 4,
            indentWithTabs: false,
            lineWrapping: false,
            extraKeys: {
                'Ctrl-Enter': function() { runCode(); },
                'Cmd-Enter': function() { runCode(); },
                'Ctrl-S': function() { saveAllFiles(); },
                'Cmd-S': function() { saveAllFiles(); },
                'Tab': function(cm) {
                    if (cm.somethingSelected()) {
                        cm.indentSelection('add');
                    } else {
                        cm.replaceSelection('    ', 'end');
                    }
                }
            }
        });
        editor.setSize('100%', '100%');

        // Track changes for auto-sync
        editor.on('change', function() {
            if (activeTabPath) {
                // Update the in-memory vfs (no IDB write on every keystroke)
                vfs[activeTabPath] = editor.getValue();
            }
        });
    }

    // ==========================================================
    // Load Pyodide
    // ==========================================================
    function loadPyodide() {
        setStatus('loading', 'Loading Python...');
        $loadingOverlay.show();

        var script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/pyodide/v0.25.1/full/pyodide.js';
        script.onload = function() {
            window.loadPyodide({
                indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.25.1/full/'
            }).then(function(py) {
                pyodide = py;
                pyodideReady = true;
                $loadingOverlay.hide();
                setStatus('ready', 'Ready');
                appendToConsole('Python environment loaded successfully.\n', 'success');
            }).catch(function(err) {
                $loadingOverlay.hide();
                setStatus('error', 'Load Failed');
                appendToConsole('Error loading Python environment: ' + err.message + '\n', 'error');
            });
        };
        script.onerror = function() {
            $loadingOverlay.hide();
            setStatus('error', 'Load Failed');
            appendToConsole('Failed to load Pyodide script. Check your internet connection.\n', 'error');
        };
        document.head.appendChild(script);
    }

    // ==========================================================
    // Sync VFS into Pyodide's Virtual Filesystem
    // ==========================================================
    function syncVfsToPyodide() {
        if (!pyodide) return;

        // Ensure current editor content is synced
        syncEditorToVfs();

        // Create directories and write files into Pyodide's FS
        var paths = Object.keys(vfs).sort();
        var createdDirs = {};

        paths.forEach(function(path) {
            // Skip .folder placeholders
            if (path.endsWith('/.folder')) return;

            var parts = path.split('/');
            // Create all parent directories
            for (var i = 1; i < parts.length; i++) {
                var dir = '/' + parts.slice(0, i).join('/');
                if (!createdDirs[dir]) {
                    try {
                        pyodide.FS.mkdirTree(dir);
                    } catch(e) { /* already exists */ }
                    createdDirs[dir] = true;
                }
            }

            // Write the file
            var fullPath = '/' + path;
            try {
                pyodide.FS.writeFile(fullPath, vfs[path]);
            } catch(e) {
                console.warn('Could not write file to Pyodide FS:', fullPath, e);
            }
        });
    }

    // After execution, read any files that Python code may have created/modified
    function syncPyodideToVfs() {
        if (!pyodide) return;

        // We'll scan known files and check for modifications
        Object.keys(vfs).forEach(function(path) {
            if (path.endsWith('/.folder')) return;
            var fullPath = '/' + path;
            try {
                var content = pyodide.FS.readFile(fullPath, { encoding: 'utf8' });
                if (content !== vfs[path]) {
                    vfsSet(path, content);
                    // Update tab doc if open
                    var idx = findTabIndex(path);
                    if (idx >= 0) {
                        var cursorPos = null;
                        if (path === activeTabPath && editor) {
                            cursorPos = editor.getCursor();
                        }
                        openTabs[idx].doc.setValue(content);
                        if (cursorPos && path === activeTabPath && editor) {
                            editor.setCursor(cursorPos);
                        }
                    }
                }
            } catch(e) { /* file may have been deleted by Python */ }
        });

        // Also check for new files created by Python in the root
        try {
            var rootFiles = pyodide.FS.readdir('/');
            rootFiles.forEach(function(name) {
                if (name === '.' || name === '..' || name === 'tmp' ||
                    name === 'home' || name === 'dev' || name === 'proc' ||
                    name === 'lib') return;
                // Check if it's a file (not directory)
                try {
                    var stat = pyodide.FS.stat('/' + name);
                    if (pyodide.FS.isFile(stat.mode) && !vfs.hasOwnProperty(name)) {
                        var content = pyodide.FS.readFile('/' + name, { encoding: 'utf8' });
                        vfsSet(name, content);
                    }
                } catch(e) { }
            });
        } catch(e) { }
    }

    // ==========================================================
    // Run Code
    // ==========================================================
    function runCode() {
        if (isRunning || !pyodideReady) return;

        // Sync all files to Pyodide FS
        syncVfsToPyodide();

        var codeToRun = vfs[entryPoint] || '';
        if (!codeToRun.trim()) {
            appendToConsole('No code to run in ' + entryPoint + '.\n', 'info');
            return;
        }

        isRunning = true;
        $runBtn.prop('disabled', true);
        $stopBtn.prop('disabled', false);
        setStatus('running', 'Running...');
        appendToConsole('\n>>> Running ' + entryPoint + '...\n', 'prompt');

        // Setup stdout/stderr capture
        var setupCode = [
            'import sys, os',
            'import io',
            '',
            'os.chdir("/")',
            '',
            'class _PyideOutput(io.StringIO):',
            '    def __init__(self, name):',
            '        super().__init__()',
            '        self._name = name',
            '',
            '    def write(self, text):',
            '        super().write(text)',
            '        if hasattr(self, "_js_callback") and self._js_callback:',
            '            self._js_callback(text, self._name)',
            '        return len(text)',
            '',
            '_pyide_stdout = _PyideOutput("stdout")',
            '_pyide_stderr = _PyideOutput("stderr")',
            'sys.stdout = _pyide_stdout',
            'sys.stderr = _pyide_stderr',
            '',
            '# Add root to sys.path for imports',
            'if "/" not in sys.path:',
            '    sys.path.insert(0, "/")',
        ].join('\n');

        try {
            pyodide.runPython(setupCode);

            var stdoutObj = pyodide.globals.get('_pyide_stdout');
            var stderrObj = pyodide.globals.get('_pyide_stderr');

            stdoutObj._js_callback = function(text) {
                appendToConsole(text, 'stdout');
            };
            stderrObj._js_callback = function(text) {
                appendToConsole(text, 'stderr');
            };

            execTimeout = setTimeout(function() {
                stopExecution();
                appendToConsole('\n⏱ Execution timed out after ' + maxExecTime + ' seconds.\n', 'error');
            }, maxExecTime * 1000);

            // Use exec to run from the entry point file so __name__ etc. are correct
            var runWrapper = [
                'import importlib',
                'import importlib.abc',
                '',
                '# Clear any cached modules from previous runs',
                '_pyide_user_modules = [m for m in sys.modules if not m.startswith("_") and m not in ("sys", "os", "io", "importlib", "importlib.abc")]',
                'for _m in _pyide_user_modules:',
                '    if not _m.startswith("pyodide") and not _m.startswith("js"):',
                '        try: del sys.modules[_m]',
                '        except: pass',
                '',
                '# Execute the entry point',
                'with open("/' + entryPoint.replace(/"/g, '\\"') + '") as _f:',
                '    _code = _f.read()',
                'exec(compile(_code, "' + entryPoint.replace(/"/g, '\\"') + '", "exec"))',
            ].join('\n');

            pyodide.runPythonAsync(runWrapper).then(function(result) {
                clearTimeout(execTimeout);
                if (result !== undefined && result !== null) {
                    appendToConsole(String(result) + '\n', 'stdout');
                }
                // Sync any files that Python created/modified back to our VFS
                syncPyodideToVfs();
                renderFileTree();
                appendToConsole('✓ Done.\n', 'success');
                finishExecution();
            }).catch(function(err) {
                clearTimeout(execTimeout);
                appendToConsole(err.message + '\n', 'error');
                syncPyodideToVfs();
                renderFileTree();
                finishExecution();
            });

        } catch (err) {
            clearTimeout(execTimeout);
            appendToConsole(err.message + '\n', 'error');
            finishExecution();
        }
    }

    // ==========================================================
    // Stop Execution
    // ==========================================================
    function stopExecution() {
        clearTimeout(execTimeout);
        finishExecution();
        appendToConsole('\n■ Execution stopped.\n', 'info');
    }

    function finishExecution() {
        isRunning = false;
        $runBtn.prop('disabled', false);
        $stopBtn.prop('disabled', true);
        setStatus('ready', 'Ready');
    }

    // ==========================================================
    // Console
    // ==========================================================
    function appendToConsole(text, type) {
        var span = document.createElement('span');
        span.className = 'pyide-console-' + (type || 'stdout');
        span.textContent = text;
        $consoleOutput[0].appendChild(span);
        $consoleBody[0].scrollTop = $consoleBody[0].scrollHeight;
    }

    function clearConsole() {
        $consoleOutput.html('<span class="pyide-console-welcome">Console cleared.\n</span>');
    }

    // ==========================================================
    // Status
    // ==========================================================
    function setStatus(state, text) {
        $statusIndicator.removeClass('pyide-status-ready pyide-status-loading pyide-status-running pyide-status-error');
        $statusIndicator.addClass('pyide-status-' + state);
        $statusText.text(text);
    }

    // ==========================================================
    // Save / Load / Reset
    // ==========================================================
    function saveAllFiles() {
        syncEditorToVfs();

        // Save to IndexedDB
        idbSaveAll(vfs, function(err) {
            if (err) console.warn('IDB save error:', err);
        });

        // Save to server
        $.ajax({
            type: 'POST',
            url: saveFilesUrl,
            data: JSON.stringify({ files: vfs }),
            contentType: 'application/json',
            success: function() {
                appendToConsole('💾 All files saved.\n', 'info');
            },
            error: function() {
                appendToConsole('⚠ Failed to save files to server.\n', 'error');
            }
        });
    }

    function autosaveToServer() {
        // Debounced auto-save to IDB
        idbSaveAll(vfs, function(err) {
            if (err) console.warn('IDB auto-save error:', err);
        });
    }

    function resetAll() {
        if (!confirm('Reset all files to starter state? All your changes will be lost.')) return;

        $.ajax({
            type: 'POST',
            url: resetUrl,
            data: JSON.stringify({}),
            contentType: 'application/json',
            success: function(data) {
                var newFiles = data.starter_files || {};
                if (Object.keys(newFiles).length === 0) {
                    newFiles = { 'main.py': data.starter_code || starterCode };
                }
                if (!newFiles['main.py']) {
                    newFiles['main.py'] = data.starter_code || starterCode;
                }

                vfs = newFiles;
                entryPoint = 'main.py';
                $runFileName.text('main.py');

                // Clear IDB and re-save
                idbSaveAll(vfs, function() {});

                // Close all tabs and reopen main.py
                openTabs = [];
                activeTabPath = null;
                renderFileTree();
                openFile('main.py');
                appendToConsole('↺ All files reset to starter state.\n', 'info');
            },
            error: function() {
                appendToConsole('⚠ Failed to reset files.\n', 'error');
            }
        });
    }

    // ==========================================================
    // Resize Handles
    // ==========================================================
    function initResize() {
        // Left handle: between filetree and editor
        initResizeHandle($resizeLeft, $filetreePanel, $editorPanel, 120, true);
        // Right handle: between editor and console
        initResizeHandle($resizeRight, $editorPanel, $consolePanel, 200, false);
    }

    function initResizeHandle($handle, $leftPanel, $rightPanel, minWidth, isLeftTreeHandle) {
        $handle.on('mousedown', function(e) {
            e.preventDefault();
            $handle.addClass('active');

            var startX = e.pageX;
            var startLeftWidth = $leftPanel.outerWidth();
            var containerWidth = $container.outerWidth();

            $(document).on('mousemove.pyide-resize-' + (isLeftTreeHandle ? 'left' : 'right'), function(e) {
                var dx = e.pageX - startX;
                var newLeftWidth = startLeftWidth + dx;
                newLeftWidth = Math.max(minWidth, Math.min(containerWidth - 300, newLeftWidth));

                $leftPanel.css('width', newLeftWidth + 'px');
                $leftPanel.css('flex', '0 0 ' + newLeftWidth + 'px');

                if (editor) editor.refresh();
            });

            $(document).on('mouseup.pyide-resize-' + (isLeftTreeHandle ? 'left' : 'right'), function() {
                $handle.removeClass('active');
                $(document).off('.pyide-resize-' + (isLeftTreeHandle ? 'left' : 'right'));
            });
        });
    }

    // ==========================================================
    // Toolbar Buttons for New File / New Folder
    // ==========================================================
    $newFileBtn.on('click', function() { createFile(''); });
    $newFolderBtn.on('click', function() { createFolder(''); });

    // ==========================================================
    // Event Bindings
    // ==========================================================
    $runBtn.on('click', runCode);
    $stopBtn.on('click', stopExecution);
    $saveBtn.on('click', saveAllFiles);
    $resetBtn.on('click', resetAll);
    $clearBtn.on('click', clearConsole);

    // ==========================================================
    // Utility
    // ==========================================================
    function escapeHtml(text) {
        var div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function escapeAttr(text) {
        return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
                   .replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // ==========================================================
    // Initialization
    // ==========================================================
    function init() {
        initEditor();
        initResize();

        // Open IndexedDB, load files, then render
        openIDB(function(err) {
            if (err) {
                console.warn('IndexedDB not available, using in-memory filesystem only.');
                vfs = $.extend({}, initialFiles);
                finishInit();
                return;
            }

            // Try to load from IndexedDB first
            idbGetAll(function(err, storedFiles) {
                if (!err && storedFiles && Object.keys(storedFiles).length > 0) {
                    // Use IndexedDB files (most recent state)
                    vfs = storedFiles;
                } else {
                    // Fall back to server-provided initial files
                    vfs = $.extend({}, initialFiles);
                    // Seed IndexedDB
                    idbSaveAll(vfs, function() {});
                }
                finishInit();
            });
        });
    }

    function finishInit() {
        // Ensure main.py exists
        if (!vfs.hasOwnProperty('main.py')) {
            vfs['main.py'] = starterCode;
        }

        entryPoint = 'main.py';
        $runFileName.text('main.py');

        // Render file tree
        renderFileTree();

        // Open main.py in the editor
        openFile('main.py');

        // Load Pyodide
        loadPyodide();
    }

    init();
}
