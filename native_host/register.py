"""Register the Pegboard Native Messaging host for Google Chrome on Linux."""

import argparse
import json
import os
from pathlib import Path
import re
import shlex
import sys

HOST = "io.github.chikagonight.pegboard_passwordsafe"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("extension_id")
    parser.add_argument("password_manager_source", type=Path)
    parser.add_argument("--user-data-dir", type=Path, help="Каталог данных Chrome, если Chrome запущен с этим параметром.")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-p]{32}", args.extension_id):
        parser.error("Укажите ID расширения из chrome://extensions (32 буквы a–p).")
    source = args.password_manager_source.expanduser().resolve()
    if not (source / "utils/local_api_client.py").is_file():
        parser.error("В указанном каталоге нет utils/local_api_client.py.")
    if sys.version_info < (3, 14):
        parser.error("Запустите регистрацию через python3.14.")
    config = Path(os.environ.get("CHROME_CONFIG_HOME") or os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    user_data = args.user_data_dir or config / "google-chrome"
    directory = (user_data.expanduser() / "NativeMessagingHosts").resolve()
    launcher = directory / (HOST + ".sh")
    path = directory / (HOST + ".json")
    host = Path(__file__).with_name("passwordsafe_host.py").resolve()
    command = "#!/bin/sh\nexec " + shlex.join([sys.executable, "-IB", str(host), str(source)]) + "\n"
    manifest = json.dumps({
        "name": HOST,
        "description": "Локальный хост Pegboard для passwordSafe",
        "path": str(launcher),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{args.extension_id}/"],
    }, ensure_ascii=False, indent=2) + "\n"
    directory.mkdir(parents=True, exist_ok=True)
    for file, content in ((launcher, command), (path, manifest)):
        if file.is_symlink() or (file.exists() and file.read_text() != content):
            parser.error(f"Уже существует другая регистрация: {file}")
    if not launcher.exists():
        with os.fdopen(os.open(launcher, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o700), "w") as stream:
            stream.write(command)
    if not path.exists():
        with path.open("x") as stream:
            stream.write(manifest)
    print(f"Хост зарегистрирован: {path}")


if __name__ == "__main__":
    main()
