"""python -m switchlab COMMAND [ARGS]. Each command is the module of the same name, loaded only when asked for."""
import sys
from importlib import import_module

COMMANDS = ("simulate", "count", "analyze", "models", "power", "report", "masks", "pressure", "pressure_power", "scout")


def main(argv: list[str]) -> None:
    if not argv or argv[0] not in COMMANDS:
        raise SystemExit("usage: python -m switchlab {" + ",".join(COMMANDS) + "} ...")
    import_module(f"switchlab.{argv[0]}").main(argv[1:])


if __name__ == "__main__":
    main(sys.argv[1:])
