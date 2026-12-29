import pytest
from sandbox.policy import Call, apply


@pytest.mark.parametrize(
    "path",
    [
        "test_shop.py",
        "requirements.txt",
        "../shop.py",
        "/shop.py",
        "test_shop.py/..",
        "C:/shop.py",
        "shop.py:secret",
    ],
)
def test_paths(path):
    with pytest.raises(ValueError):
        Call(operation="read_file", path=path)


def test_tools():
    for args in [
        dict(operation="shell"),
        dict(operation="list_files", query="a"),
        dict(operation="perform_http_request", route="//example.com"),
    ]:
        with pytest.raises(ValueError):
            Call(**args)
    with pytest.raises(ValueError):
        apply(b"pass\n", "--- a/test_shop.py\n", "delivery")
