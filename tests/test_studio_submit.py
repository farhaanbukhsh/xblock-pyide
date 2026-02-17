# -*- coding: utf-8 -*-
"""
Tests for the studio_submit handler.
"""
import json

import pytest

from tests.conftest import make_json_request


class TestStudioSubmit:
    """Tests for the studio_submit handler."""

    def test_saves_all_settings(self, block):
        payload = {
            "display_name": "My IDE",
            "instructions": "<p>Do stuff</p>",
            "starter_code": "x = 1",
            "starter_files": '{"data.txt": "hi"}',
            "max_exec_time": 60,
        }
        req = make_json_request(payload)
        resp = block.studio_submit(req)
        body = json.loads(resp.body.decode("utf-8"))

        assert body["result"] == "success"
        assert block.display_name == "My IDE"
        assert block.instructions == "<p>Do stuff</p>"
        assert block.starter_code == "x = 1"
        assert block.starter_files == '{"data.txt": "hi"}'
        assert block.max_exec_time == 60

    def test_casts_max_exec_time_to_int(self, block):
        payload = {
            "display_name": "IDE",
            "instructions": "",
            "starter_code": "",
            "starter_files": "{}",
            "max_exec_time": "45",  # sent as string from form
        }
        req = make_json_request(payload)
        block.studio_submit(req)

        assert block.max_exec_time == 45
        assert isinstance(block.max_exec_time, int)

    def test_preserves_fields_when_keys_missing(self, block):
        block.display_name = "Original"
        block.instructions = "<p>Original</p>"
        block.starter_code = "# original"
        block.max_exec_time = 10

        # Submit with only display_name
        req = make_json_request({"display_name": "Changed"})
        block.studio_submit(req)

        assert block.display_name == "Changed"
        # Unchanged fields keep their values via .get(key, default)
        assert block.instructions == "<p>Original</p>"
        assert block.starter_code == "# original"
        assert block.max_exec_time == 10

    def test_returns_json_response(self, block):
        req = make_json_request({"display_name": "Test"})
        resp = block.studio_submit(req)

        assert resp.content_type == "application/json"
        body = json.loads(resp.body.decode("utf-8"))
        assert body["result"] == "success"
