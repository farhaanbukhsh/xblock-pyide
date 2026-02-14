/* ============================================================
   Python IDE XBlock — Studio Edit View JavaScript
   ============================================================
   Uses TinyMCE for the instructions HTML editor,
   CodeMirror for the starter code editor, and
   CodeMirror (JSON mode) for the starter files editor.
   ============================================================ */

function PythonIDEBlockStudio(runtime, element) {
    'use strict';

    var $wrapper = $(element).find('.pyide-studio-wrapper');
    var studioSubmitUrl = runtime.handlerUrl(element, 'studio_submit');
    var starterCodeEditor = null;
    var starterFilesEditor = null;

    // =========================================================
    // Initialize TinyMCE for the instructions field
    // =========================================================
    function initTinyMCE() {
        setTimeout(function() {
            if (typeof tinymce === 'undefined') {
                console.warn('TinyMCE not loaded, falling back to plain textarea');
                return;
            }

            tinymce.init({
                selector: '#pyide-instructions',
                height: 250,
                menubar: true,
                plugins: [
                    'advlist', 'autolink', 'lists', 'link', 'image', 'charmap',
                    'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
                    'insertdatetime', 'media', 'table', 'preview', 'help', 'wordcount',
                    'codesample'
                ],
                toolbar: 'undo redo | blocks | bold italic forecolor | ' +
                    'alignleft aligncenter alignright alignjustify | ' +
                    'bullist numlist outdent indent | codesample code | removeformat | help',
                content_style: 'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; }',
                codesample_languages: [
                    { text: 'Python', value: 'python' },
                    { text: 'JavaScript', value: 'javascript' },
                    { text: 'HTML/XML', value: 'markup' },
                    { text: 'CSS', value: 'css' },
                ],
                setup: function(ed) {
                    ed.on('init', function() {});
                }
            });
        }, 200);
    }

    // =========================================================
    // Initialize CodeMirror for the starter code field
    // =========================================================
    function initStarterCodeEditor() {
        var textarea = $(element).find('#pyide-starter-code')[0];
        if (typeof CodeMirror !== 'undefined') {
            starterCodeEditor = CodeMirror.fromTextArea(textarea, {
                mode: 'python',
                theme: 'dracula',
                lineNumbers: true,
                indentUnit: 4,
                tabSize: 4,
                indentWithTabs: false,
                extraKeys: {
                    'Tab': function(cm) {
                        if (cm.somethingSelected()) {
                            cm.indentSelection('add');
                        } else {
                            cm.replaceSelection('    ', 'end');
                        }
                    }
                }
            });
            starterCodeEditor.setSize('100%', 250);
        }
    }

    // =========================================================
    // Initialize CodeMirror for the starter files JSON field
    // =========================================================
    function initStarterFilesEditor() {
        var textarea = $(element).find('#pyide-starter-files')[0];
        if (typeof CodeMirror !== 'undefined') {
            starterFilesEditor = CodeMirror.fromTextArea(textarea, {
                mode: { name: 'javascript', json: true },
                theme: 'dracula',
                lineNumbers: true,
                indentUnit: 2,
                tabSize: 2,
                matchBrackets: true,
                autoCloseBrackets: true,
            });
            starterFilesEditor.setSize('100%', 200);
        }
    }

    // =========================================================
    // Save Handler
    // =========================================================
    $(element).find('.save-button').on('click', function(e) {
        e.preventDefault();

        var instructions;
        if (typeof tinymce !== 'undefined' && tinymce.get('pyide-instructions')) {
            instructions = tinymce.get('pyide-instructions').getContent();
        } else {
            instructions = $(element).find('#pyide-instructions').val();
        }

        var starterCode;
        if (starterCodeEditor) {
            starterCode = starterCodeEditor.getValue();
        } else {
            starterCode = $(element).find('#pyide-starter-code').val();
        }

        var starterFiles;
        if (starterFilesEditor) {
            starterFiles = starterFilesEditor.getValue();
        } else {
            starterFiles = $(element).find('#pyide-starter-files').val();
        }

        // Validate JSON
        try {
            if (starterFiles.trim()) {
                JSON.parse(starterFiles);
            } else {
                starterFiles = '{}';
            }
        } catch(err) {
            alert('Starter Files must be valid JSON.\n\nError: ' + err.message);
            return;
        }

        var data = {
            display_name: $(element).find('#pyide-display-name').val(),
            instructions: instructions,
            starter_code: starterCode,
            starter_files: starterFiles,
            max_exec_time: $(element).find('#pyide-max-exec-time').val()
        };

        $.ajax({
            type: 'POST',
            url: studioSubmitUrl,
            data: JSON.stringify(data),
            contentType: 'application/json',
            success: function() {
                if (typeof tinymce !== 'undefined' && tinymce.get('pyide-instructions')) {
                    tinymce.get('pyide-instructions').destroy();
                }
                runtime.notify('save', { state: 'end' });
            },
            error: function() {
                runtime.notify('error', { msg: 'Failed to save settings.' });
            }
        });
    });

    // =========================================================
    // Cancel Handler
    // =========================================================
    $(element).find('.cancel-button').on('click', function(e) {
        e.preventDefault();
        if (typeof tinymce !== 'undefined' && tinymce.get('pyide-instructions')) {
            tinymce.get('pyide-instructions').destroy();
        }
        runtime.notify('cancel', {});
    });

    // =========================================================
    // Initialize
    // =========================================================
    initTinyMCE();
    initStarterCodeEditor();
    initStarterFilesEditor();
}
