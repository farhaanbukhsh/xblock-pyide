# -*- coding: utf-8 -*-
"""
Tests for the studio_view rendering.
"""
import json
from unittest import mock

import pytest


class TestStudioView:
    """
    Verify studio_view renders without errors and passes the
    correct context to the template.
    """

    def _get_template_context(self, block):
        captured = {}

        def fake_render(template_path, context):
            captured["template"] = template_path
            captured.update(context)
            return "<html>studio stub</html>"

        with mock.patch.object(block.loader, "render_django_template", side_effect=fake_render):
            block.studio_view()

        return captured

    def test_renders_edit_template(self, block):
        ctx = self._get_template_context(block)
        assert ctx["template"] == "templates/html/pyide_edit.html"

    def test_context_has_display_name(self, block):
        block.display_name = "Custom Name"
        ctx = self._get_template_context(block)
        assert ctx["display_name"] == "Custom Name"

    def test_context_has_instructions(self, block):
        block.instructions = "<p>Do this</p>"
        ctx = self._get_template_context(block)
        assert ctx["instructions"] == "<p>Do this</p>"

    def test_context_has_starter_code(self, block):
        block.starter_code = "x = 42"
        ctx = self._get_template_context(block)
        assert ctx["starter_code"] == "x = 42"

    def test_context_has_starter_files_json(self, block):
        files = {"lib/util.py": "pass"}
        block.starter_files = json.dumps(files)
        ctx = self._get_template_context(block)
        assert json.loads(ctx["starter_files_json"]) == files

    def test_context_has_max_exec_time(self, block):
        block.max_exec_time = 120
        ctx = self._get_template_context(block)
        assert ctx["max_exec_time"] == 120

    def test_corrupted_starter_files_does_not_crash(self, block):
        block.starter_files = "NOT JSON"
        ctx = self._get_template_context(block)
        # Should fall back to empty dict
        assert json.loads(ctx["starter_files_json"]) == {}
