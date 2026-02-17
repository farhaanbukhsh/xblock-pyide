# -*- coding: utf-8 -*-
"""
Shared fixtures for xblock-pyide tests.
"""
import json
from unittest import mock

import pytest
from webob import Request
from xblock.field_data import DictFieldData
from xblock.fields import ScopeIds
from xblock.test.tools import TestRuntime

from pyide import PythonIDEBlock


@pytest.fixture
def runtime():
    """A TestRuntime for constructing XBlock instances."""
    rt = TestRuntime()
    rt._services["field-data"] = DictFieldData({})

    # Provide no-op implementations for methods TestRuntime leaves abstract.
    rt.publish = lambda *a, **kw: None
    rt.handler_url = lambda block, handler_name, **kw: f"/handler/{handler_name}"
    rt.local_resource_url = lambda block, uri: f"/static/{uri}"
    return rt


@pytest.fixture
def scope_ids():
    return ScopeIds("test-user", "pyide", "def-id", "usage-id")


@pytest.fixture
def block(runtime, scope_ids):
    """Construct a fresh PythonIDEBlock with default field values."""
    return runtime.construct_xblock_from_class(
        PythonIDEBlock,
        scope_ids=scope_ids,
    )


def make_json_request(data):
    """Build a webob POST request with a JSON body."""
    return Request.blank(
        "/",
        method="POST",
        body=json.dumps(data).encode("utf-8"),
        content_type="application/json",
    )
