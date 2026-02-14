# -*- coding: utf-8 -*-
import json
import logging
import pkg_resources

from webob.response import Response

from xblock.core import XBlock
from xblock.fragment import Fragment

from .fields import PythonIDEFields

try:
    from xblock.utils.studio_editable import StudioEditableXBlockMixin, StudioContainerXBlockMixin
except ModuleNotFoundError:  # For compatibility with Palm and earlier
    from xblockutils.studio_editable import StudioEditableXBlockMixin, StudioContainerXBlockMixin

try:
    from xblock.utils.resources import ResourceLoader
except ModuleNotFoundError:  # For compatibility with releases older than Quince.
    from xblockutils.resources import ResourceLoader


log = logging.getLogger(__name__)


@XBlock.needs('i18n')
class PythonIDEBlock(PythonIDEFields, StudioEditableXBlockMixin, StudioContainerXBlockMixin, XBlock):
    """
    An XBlock that provides a split-screen Python IDE with a browser-based
    virtual filesystem backed by IndexedDB.

    Features:
    - File tree panel with create/rename/delete for files and folders
    - Multi-tab code editor (CodeMirror)
    - Console output panel
    - Pyodide (in-browser Python) with virtual filesystem integration
    - IndexedDB persistence — survives page reloads
    - Server-side backup via XBlock user_state fields
    """

    icon_class = 'problem'
    loader = ResourceLoader(__name__)

    def resource_string(self, path):
        """Handy helper for getting resources from our kit."""
        data = pkg_resources.resource_string(__name__, path)
        return data.decode("utf8")

    def student_view(self, context=None):
        """
        The primary view of the PythonIDEBlock, shown to students.
        Three-column layout: file tree | editor (with tabs) | console
        """
        # Use student's saved code if available, otherwise use starter code
        current_code = self.student_code if self.student_code else self.starter_code

        # Parse starter files for initial filesystem
        try:
            starter_files = json.loads(self.starter_files) if self.starter_files else {}
        except (ValueError, TypeError):
            starter_files = {}

        # Parse student files
        try:
            student_files = json.loads(self.student_files) if self.student_files else {}
        except (ValueError, TypeError):
            student_files = {}

        # If student has files, use those; otherwise seed from starter_files
        # Always include main.py
        if not student_files:
            if starter_files:
                initial_files = starter_files
            else:
                initial_files = {"main.py": current_code}
        else:
            initial_files = student_files

        # Ensure main.py exists
        if "main.py" not in initial_files:
            initial_files["main.py"] = current_code

        html = self.loader.render_django_template(
            'templates/html/pyide.html',
            {
                'self': self,
                'instructions': self.instructions,
                'current_code': current_code,
                'starter_code': self.starter_code,
                'max_exec_time': self.max_exec_time,
                'initial_files_json': json.dumps(initial_files),
                'starter_files_json': json.dumps(starter_files),
            }
        )

        fragment = Fragment(html)

        # CodeMirror CSS & JS (from CDN)
        fragment.add_css_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.css')
        fragment.add_css_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/theme/dracula.min.css')

        # Local CSS
        fragment.add_css_url(self.runtime.local_resource_url(self, 'public/css/pyide.css'))

        # CodeMirror JS
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/python/python.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/javascript/javascript.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/htmlmixed/htmlmixed.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/css/css.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/xml/xml.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/markdown/markdown.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/edit/matchbrackets.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/edit/closebrackets.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/selection/active-line.min.js')

        # Local JS (main IDE logic)
        fragment.add_javascript_url(self.runtime.local_resource_url(self, 'public/js/pyide.js'))

        fragment.initialize_js('PythonIDEBlock')
        return fragment

    def studio_view(self, context=None):
        """
        View for editing the XBlock settings in Studio.
        """
        try:
            starter_files = json.loads(self.starter_files) if self.starter_files else {}
        except (ValueError, TypeError):
            starter_files = {}

        html = self.loader.render_django_template(
            'templates/html/pyide_edit.html',
            {
                'display_name': self.display_name,
                'instructions': self.instructions,
                'starter_code': self.starter_code,
                'starter_files_json': json.dumps(starter_files, indent=2),
                'max_exec_time': self.max_exec_time,
            }
        )

        fragment = Fragment(html)
        fragment.add_css_url(self.runtime.local_resource_url(self, 'public/css/pyide_edit.css'))

        # TinyMCE for the instructions HTML editor
        fragment.add_javascript_url(
            'https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.2/tinymce.min.js'
        )

        # CodeMirror for the starter code editor in studio
        fragment.add_css_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.css')
        fragment.add_css_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/theme/dracula.min.css')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/python/python.min.js')
        fragment.add_javascript_url('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/javascript/javascript.min.js')

        fragment.add_javascript_url(self.runtime.local_resource_url(self, 'public/js/pyide_edit.js'))
        fragment.initialize_js('PythonIDEBlockStudio')
        return fragment

    @XBlock.json_handler
    def save_code(self, data, suffix=''):
        """
        Save the student's code (active file content).
        """
        self.student_code = data.get('code', '')
        return {'result': 'success'}

    @XBlock.json_handler
    def save_files(self, data, suffix=''):
        """
        Save the entire filesystem state from the browser.
        Expects { "files": { "path": "content", ... } }
        """
        files = data.get('files', {})
        self.student_files = json.dumps(files)
        # Also keep student_code in sync with main.py if it exists
        if 'main.py' in files:
            self.student_code = files['main.py']
        return {'result': 'success'}

    @XBlock.json_handler
    def load_files(self, data, suffix=''):
        """
        Load the student's saved filesystem from the server.
        Returns the files dict.
        """
        try:
            files = json.loads(self.student_files) if self.student_files else {}
        except (ValueError, TypeError):
            files = {}
        return {'result': 'success', 'files': files}

    @XBlock.json_handler
    def reset_code(self, data, suffix=''):
        """
        Reset the student's code and filesystem to starter state.
        """
        self.student_code = ''
        self.student_files = ''

        try:
            starter_files = json.loads(self.starter_files) if self.starter_files else {}
        except (ValueError, TypeError):
            starter_files = {}

        if not starter_files:
            starter_files = {"main.py": self.starter_code}

        return {
            'result': 'success',
            'starter_code': self.starter_code,
            'starter_files': starter_files
        }

    @XBlock.handler
    def studio_submit(self, request, suffix=''):
        """
        Handle studio form submissions.
        """
        try:
            body = json.loads(request.body)
        except (ValueError, TypeError):
            body = request.POST

        self.display_name = body.get('display_name', self.display_name)
        self.instructions = body.get('instructions', self.instructions)
        self.starter_code = body.get('starter_code', self.starter_code)
        self.starter_files = body.get('starter_files', self.starter_files)
        self.max_exec_time = int(body.get('max_exec_time', self.max_exec_time))

        return Response(json_body={'result': 'success'})
