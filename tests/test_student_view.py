# -*- coding: utf-8 -*-
"""
Tests for the filesystem seeding logic in student_view.

student_view decides which files to show based on the presence of
student_files vs starter_files, and always guarantees main.py exists.
These tests verify that logic without rendering the full Fragment
(we inspect the template context instead).
"""
import json
from unittest import mock

import pytest

from pyide import PythonIDEBlock


class TestStudentViewFileSeeding:
    """
    Exercise the initial_files logic at the top of student_view().

    We mock render_django_template to capture the context dict and
    avoid the need for Django's template engine.
    """

    def _get_template_context(self, block):
        """
        Call student_view() with render_django_template and
        local_resource_url mocked out, returning the template context dict.
        """
        captured = {}

        def fake_render(template_path, context):
            captured.update(context)
            return "<html>stub</html>"

        with mock.patch.object(block.loader, "render_django_template", side_effect=fake_render):
            block.student_view()

        return captured

    # ── fresh student, no starter files ──────────────────────────

    def test_fresh_student_no_starter_files(self, block):
        """Should seed with just main.py containing starter_code."""
        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert "main.py" in initial
        assert initial["main.py"] == block.starter_code

    def test_fresh_student_no_starter_files_only_main_py(self, block):
        """Only main.py should exist when no starter files configured."""
        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert list(initial.keys()) == ["main.py"]

    # ── fresh student, with starter files ────────────────────────

    def test_fresh_student_with_starter_files(self, block):
        """Should use starter_files as initial files."""
        starter = {"main.py": "# go", "data.txt": "hello"}
        block.starter_files = json.dumps(starter)

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert initial == starter

    def test_fresh_student_starter_files_injects_main_py(self, block):
        """If starter_files omits main.py, it gets injected."""
        block.starter_files = json.dumps({"lib/util.py": "pass"})

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert "main.py" in initial
        assert "lib/util.py" in initial

    # ── returning student (has student_files) ────────────────────

    def test_returning_student_uses_student_files(self, block):
        """Student's saved files should take priority."""
        saved = {"main.py": "saved code", "notes.txt": "my notes"}
        block.student_files = json.dumps(saved)

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert initial == saved

    def test_returning_student_files_injects_main_py(self, block):
        """If student_files somehow lacks main.py, it gets injected."""
        block.student_files = json.dumps({"util.py": "pass"})

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert "main.py" in initial
        assert "util.py" in initial

    def test_returning_student_main_py_uses_student_code(self, block):
        """Injected main.py should prefer student_code over starter_code."""
        block.student_code = "my saved code"
        block.student_files = json.dumps({"util.py": "pass"})

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert initial["main.py"] == "my saved code"

    # ── corrupted JSON edge cases ────────────────────────────────

    def test_corrupted_starter_files_json(self, block):
        """Corrupted starter_files should fall back to {}."""
        block.starter_files = "NOT JSON"

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        # Should still have main.py, not crash
        assert "main.py" in initial

    def test_corrupted_student_files_json(self, block):
        """Corrupted student_files should fall back to {}."""
        block.student_files = "{{{bad"

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert "main.py" in initial

    def test_both_corrupted(self, block):
        """Both starter_files and student_files corrupted → still get main.py."""
        block.starter_files = "INVALID"
        block.student_files = "ALSO INVALID"

        ctx = self._get_template_context(block)
        initial = json.loads(ctx["initial_files_json"])

        assert "main.py" in initial

    # ── template context fields ──────────────────────────────────

    def test_context_contains_expected_keys(self, block):
        ctx = self._get_template_context(block)

        for key in (
            "instructions",
            "current_code",
            "starter_code",
            "max_exec_time",
            "initial_files_json",
            "starter_files_json",
        ):
            assert key in ctx, f"Missing key: {key}"

    def test_context_max_exec_time(self, block):
        block.max_exec_time = 99
        ctx = self._get_template_context(block)
        assert ctx["max_exec_time"] == 99

    def test_current_code_uses_student_code_when_saved(self, block):
        block.student_code = "my code"
        ctx = self._get_template_context(block)
        assert ctx["current_code"] == "my code"

    def test_current_code_falls_back_to_starter_code(self, block):
        block.student_code = ""
        block.starter_code = "# starter"
        ctx = self._get_template_context(block)
        assert ctx["current_code"] == "# starter"
