import pytest

from switchlab.__main__ import COMMANDS, main


def test_every_command_has_a_module_with_main():
    from importlib import import_module
    assert all(callable(import_module(f"switchlab.{c}").main) for c in COMMANDS)


def test_an_unknown_command_is_refused():
    with pytest.raises(SystemExit, match="usage"):
        main(["nope"])
