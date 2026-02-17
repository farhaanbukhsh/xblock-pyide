# -*- coding: utf-8 -*-
"""
Tests for edge cases and round-trip state consistency.
"""
import json

import pytest

from tests.conftest import make_json_request


class TestRoundTrip:
    """save_files → load_files should round-trip without data loss."""

    def test_simple_round_trip(self, block):
        files = {"main.py": "print(1)", "data.txt": "a,b,c"}
        save_req = make_json_request({"files": files})
        block.save_files(save_req)

        load_req = make_json_request({})
        resp = block.load_files(load_req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"] == files

    def test_round_trip_with_nested_paths(self, block):
        files = {
            "main.py": "import lib",
            "lib/__init__.py": "",
            "lib/deep/module.py": "x = 1",
        }
        save_req = make_json_request({"files": files})
        block.save_files(save_req)

        load_req = make_json_request({})
        resp = block.load_files(load_req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"] == files

    def test_round_trip_with_unicode_content(self, block):
        files = {"main.py": "# 你好世界\nprint('héllo')"}
        save_req = make_json_request({"files": files})
        block.save_files(save_req)

        load_req = make_json_request({})
        resp = block.load_files(load_req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"] == files

    def test_round_trip_with_empty_file_content(self, block):
        files = {"main.py": "", "__init__.py": ""}
        save_req = make_json_request({"files": files})
        block.save_files(save_req)

        load_req = make_json_request({})
        resp = block.load_files(load_req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"] == files

    def test_overwrite_preserves_latest(self, block):
        """Two sequential saves — second one wins."""
        block.save_files(make_json_request({"files": {"main.py": "v1"}}))
        block.save_files(make_json_request({"files": {"main.py": "v2"}}))

        resp = block.load_files(make_json_request({}))
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"]["main.py"] == "v2"


class TestResetThenLoad:
    """Reset should clear state so load_files returns empty."""

    def test_reset_clears_saved_files(self, block):
        block.save_files(make_json_request({"files": {"main.py": "code"}}))
        block.reset_code(make_json_request({}))

        resp = block.load_files(make_json_request({}))
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"] == {}

    def test_save_after_reset(self, block):
        """After reset, saving new files should work normally."""
        block.save_files(make_json_request({"files": {"main.py": "old"}}))
        block.reset_code(make_json_request({}))
        block.save_files(make_json_request({"files": {"main.py": "new"}}))

        resp = block.load_files(make_json_request({}))
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"]["main.py"] == "new"


class TestEdgeCases:
    """Malformed inputs and boundary conditions."""

    def test_save_files_with_large_file_count(self, block):
        files = {f"file_{i}.py": f"# file {i}" for i in range(100)}
        req = make_json_request({"files": files})
        resp = block.save_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert len(json.loads(block.student_files)) == 100

    def test_save_code_with_multiline_content(self, block):
        code = "for i in range(10):\n    print(i)\n\n# done\n"
        req = make_json_request({"code": code})
        block.save_code(req)

        assert block.student_code == code

    def test_save_files_special_characters_in_path(self, block):
        files = {"my file (1).py": "pass", "data [final].csv": "a,b"}
        req = make_json_request({"files": files})
        block.save_files(req)

        loaded = json.loads(block.student_files)
        assert loaded == files

    def test_load_files_with_none_student_files(self, block):
        """student_files could be None in some runtime edge cases."""
        block.student_files = None
        req = make_json_request({})
        resp = block.load_files(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["files"] == {}

    def test_reset_with_none_starter_files(self, block):
        block.starter_files = None
        block.starter_code = "# fallback"
        req = make_json_request({})
        resp = block.reset_code(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert "main.py" in body["starter_files"]
