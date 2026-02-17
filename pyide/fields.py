# -*- coding: utf-8 -*-
from xblock.fields import Integer, Scope, String


# Override '_' so they can be scraped for translations.
def _(text):
    return text


class PythonIDEFields:
    """Fields for the Python IDE XBlock."""

    display_name = String(
        help=_(u"The name students see. This name appears in the course ribbon and as a header for the component."),
        display_name=_(u"Component Display Name"),
        default=_(u"Python IDE"),
        scope=Scope.settings,
    )

    instructions = String(
        help=_(u"Instructions or problem description displayed above the IDE. Supports HTML."),
        display_name=_(u"Instructions (HTML)"),
        default=_(u"<p>Write your Python code below and click <strong>Run</strong> to execute it.</p>"),
        scope=Scope.settings,
        multiline_editor=True,
    )

    starter_code = String(
        help=_(u"Default Python code pre-filled in the editor for the student."),
        display_name=_(u"Starter Code"),
        default=_(u'# Write your Python code here\nprint("Hello, World!")'),
        scope=Scope.settings,
        multiline_editor=True,
    )

    starter_files = String(
        help=_(u"JSON string defining the initial filesystem structure for students. "
               u"Format: {\"path\": \"content\", ...}"),
        display_name=_(u"Starter Files (JSON)"),
        default=_(u'{}'),
        scope=Scope.settings,
        multiline_editor=True,
    )

    student_code = String(
        help=_(u"The student's saved code."),
        display_name=_(u"Student Code"),
        default=u"",
        scope=Scope.user_state,
    )

    student_files = String(
        help=_(u"JSON string of the student's filesystem state. "
               u"Stored as {\"path\": \"content\", ...}"),
        display_name=_(u"Student Files"),
        default=u"",
        scope=Scope.user_state,
    )

    max_exec_time = Integer(
        help=_(u"Maximum execution time in seconds before the code is killed."),
        display_name=_(u"Max Execution Time (seconds)"),
        default=30,
        scope=Scope.settings,
    )
