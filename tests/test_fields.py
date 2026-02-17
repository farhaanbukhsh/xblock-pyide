# -*- coding: utf-8 -*-
"""
Tests for PythonIDEBlock field defaults and scope assignments.
"""
from xblock.fields import Scope

from pyide import PythonIDEBlock


class TestFieldDefaults:
    """Every field should have the expected default and scope."""

    def test_display_name_default(self, block):
        assert block.display_name == "Python IDE"

    def test_instructions_default(self, block):
        assert "<strong>Run</strong>" in block.instructions

    def test_starter_code_default(self, block):
        assert 'print("Hello, World!")' in block.starter_code

    def test_starter_files_default(self, block):
        assert block.starter_files == "{}"

    def test_student_code_default(self, block):
        assert block.student_code == ""

    def test_student_files_default(self, block):
        assert block.student_files == ""

    def test_max_exec_time_default(self, block):
        assert block.max_exec_time == 30


class TestFieldScopes:
    """Settings fields should be Scope.settings, student fields Scope.user_state."""

    def _scope_of(self, field_name):
        return PythonIDEBlock.fields[field_name].scope

    def test_display_name_scope(self):
        assert self._scope_of("display_name") == Scope.settings

    def test_instructions_scope(self):
        assert self._scope_of("instructions") == Scope.settings

    def test_starter_code_scope(self):
        assert self._scope_of("starter_code") == Scope.settings

    def test_starter_files_scope(self):
        assert self._scope_of("starter_files") == Scope.settings

    def test_max_exec_time_scope(self):
        assert self._scope_of("max_exec_time") == Scope.settings

    def test_student_code_scope(self):
        assert self._scope_of("student_code") == Scope.user_state

    def test_student_files_scope(self):
        assert self._scope_of("student_files") == Scope.user_state
