# -*- coding: utf-8 -*-
"""
Tests for the save_code, save_files, load_files, and reset_code JSON handlers.
"""
import json

import pytest

from tests.conftest import make_json_request


# ── save_code ────────────────────────────────────────────────────

class TestSaveCode:
    """Tests for the save_code handler."""

    def test_saves_code(self, block):
        req = make_json_request({"code": "print('hi')"})
        resp = block.save_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert block.student_code == "print('hi')"

    def test_saves_empty_string_when_code_key_present(self, block):
        req = make_json_request({"code": ""})
        resp = block.save_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert block.student_code == ""

    def test_saves_empty_string_when_code_key_missing(self, block):
        req = make_json_request({})
        resp = block.save_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert block.student_code == ""

    def test_overwrites_previous_code(self, block):
        block.student_code = "old code"
        req = make_json_request({"code": "new code"})
        block.save_code(req)

        assert block.student_code == "new code"


# ── save_files ───────────────────────────────────────────────────

class TestSaveFiles:
    """Tests for the save_files handler."""

    def test_saves_files_as_json_string(self, block):
        files = {"main.py": "print(1)", "data.txt": "hello"}
        req = make_json_request({"files": files})
        resp = block.save_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert json.loads(block.student_files) == files

    def test_syncs_student_code_with_main_py(self, block):
        files = {"main.py": "x = 42", "util.py": "pass"}
        req = make_json_request({"files": files})
        block.save_files(req)

        assert block.student_code == "x = 42"

    def test_does_not_overwrite_student_code_when_no_main_py(self, block):
        block.student_code = "keep me"
        files = {"util.py": "pass"}
        req = make_json_request({"files": files})
        block.save_files(req)

        assert block.student_code == "keep me"

    def test_handles_empty_files(self, block):
        req = make_json_request({"files": {}})
        resp = block.save_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert json.loads(block.student_files) == {}

    def test_handles_missing_files_key(self, block):
        req = make_json_request({})
        resp = block.save_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert json.loads(block.student_files) == {}

    def test_saves_nested_paths(self, block):
        files = {
            "main.py": "import lib.helpers",
            "lib/__init__.py": "",
            "lib/helpers.py": "def greet(): pass",
        }
        req = make_json_request({"files": files})
        block.save_files(req)

        assert json.loads(block.student_files) == files


# ── load_files ───────────────────────────────────────────────────

class TestLoadFiles:
    """Tests for the load_files handler."""

    def test_returns_saved_files(self, block):
        saved = {"main.py": "a = 1", "data.csv": "x,y"}
        block.student_files = json.dumps(saved)

        req = make_json_request({})
        resp = block.load_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert body["files"] == saved

    def test_returns_empty_dict_for_fresh_student(self, block):
        req = make_json_request({})
        resp = block.load_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert body["files"] == {}

    def test_returns_empty_dict_for_corrupted_json(self, block):
        block.student_files = "NOT VALID JSON{{{"
        req = make_json_request({})
        resp = block.load_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert body["files"] == {}


# ── reset_code ───────────────────────────────────────────────────

class TestResetCode:
    """Tests for the reset_code handler."""

    def test_clears_student_state(self, block):
        block.student_code = "old code"
        block.student_files = json.dumps({"main.py": "old"})

        req = make_json_request({})
        block.reset_code(req)

        assert block.student_code == ""
        assert block.student_files == ""

    def test_returns_starter_code(self, block):
        block.starter_code = "# starter"
        req = make_json_request({})
        resp = block.reset_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert body["starter_code"] == "# starter"

    def test_returns_starter_files_when_configured(self, block):
        starter = {"main.py": "# go", "lib/util.py": "pass"}
        block.starter_files = json.dumps(starter)

        req = make_json_request({})
        resp = block.reset_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["starter_files"] == starter

    def test_falls_back_to_main_py_when_no_starter_files(self, block):
        block.starter_code = "print('default')"
        block.starter_files = "{}"

        req = make_json_request({})
        resp = block.reset_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["starter_files"] == {"main.py": "print('default')"}

    def test_handles_corrupted_starter_files_json(self, block):
        block.starter_code = "fallback"
        block.starter_files = "INVALID"

        req = make_json_request({})
        resp = block.reset_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        # Should fall back gracefully
        assert body["result"] == "success"
        assert body["starter_files"] == {"main.py": "fallback"}
