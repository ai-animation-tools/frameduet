#!/usr/bin/env python3
"""Собрать пакет редактора и пройти сценарий встраивания из его архива."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
EDITOR = FRONTEND / "editor"
PACKAGE = "@frameduet/editor"


def yarn(*args, cwd=FRONTEND, **env):
    subprocess.run(["yarn", *args], cwd=cwd, check=True, env={**os.environ, **env})


def check_contents(archive):
    # tsc не удаляет вывод от ранее удалённых модулей. Сверяем список с исходниками.
    expected = {"package.json", "README.md", "README.en.md", "LICENSE"}
    for source in (EDITOR / "src").rglob("*.ts*"):
        if source.suffix in (".ts", ".tsx") and ".test." not in source.name and not source.name.endswith(".d.ts"):
            module = source.relative_to(EDITOR / "src").with_suffix("").as_posix()
            expected.update({f"dist/{module}.js", f"dist/{module}.d.ts"})
    with tarfile.open(archive) as package:
        paths = {f"package/{name}" for name in expected}
        members = package.getmembers()
        actual = {item.name for item in members if item.isfile()}
        if actual != paths or len(members) != len(paths):
            raise ValueError(f"Проверьте состав пакета. Лишние: {actual - paths}, отсутствуют: {paths - actual}")
        if package.extractfile("package/LICENSE").read() != (ROOT / "LICENSE").read_bytes():
            raise ValueError("Лицензия пакета отличается от лицензии FrameDuet")
        manifest = json.loads(package.extractfile("package/package.json").read())
        if manifest["name"] != PACKAGE or manifest != json.loads((EDITOR / "package.json").read_bytes()):
            raise ValueError("В архив попал другой манифест")


def test_consumer(work, archive):
    # Отдельный проект с MUI 7 загружает только публичные экспорты и типы.
    page = work / "editor/test"
    page.mkdir(parents=True)
    shutil.copy(FRONTEND / ".yarnrc.yml", work)
    shutil.copy(EDITOR / "test/workspace.html", page)
    adapter = (EDITOR / "test/workspace.tsx").read_text(encoding="utf-8")
    (page / "workspace.tsx").write_text(adapter.replace('"../src/index.js"', f'"{PACKAGE}"'), encoding="utf-8")
    (work / "package.json").write_text(json.dumps({
        "name": "editor-consumer", "private": True, "type": "module",
        "packageManager": json.loads((FRONTEND / "package.json").read_bytes())["packageManager"],
        "dependencies": {
            PACKAGE: f"file:./{archive.name}", "react": "19.3.1", "react-dom": "19.3.1",
            "@mui/material": "7.3.11", "@emotion/react": "11.14.0", "@emotion/styled": "11.14.1",
            "vite": "7.3.7", "@vitejs/plugin-react": "5.2.0", "typescript": "5.9.3",
            "@types/react": "19.3.0", "@types/react-dom": "19.3.0",
        },
    }), encoding="utf-8")
    (work / "vite.config.ts").write_text("""
import react from "@vitejs/plugin-react";
export default {
  plugins: [react()],
  build: { rollupOptions: { input: "editor/test/workspace.html" } },
};
""", encoding="utf-8")
    yarn("install", "--no-immutable", cwd=work, YARN_ENABLE_SCRIPTS="false")
    yarn("exec", "tsc", "--noEmit", "--strict", "--skipLibCheck", "--target", "ES2022",
         "--module", "ESNext", "--moduleResolution", "bundler", "--jsx", "react-jsx",
         "editor/test/workspace.tsx", cwd=work)
    yarn("vite", "build", cwd=work)
    handler = partial(SimpleHTTPRequestHandler, directory=work / "dist")
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            yarn("test:e2e", "e2e/embed.spec.ts", "--output", str(ROOT / ".task/editor-results"),
                 E2E_EXTERNAL_PORT=str(server.server_port))
        finally:
            server.shutdown()


def main():
    yarn("build:editor")
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        archive = work / "frameduet-editor.tgz"
        yarn("workspace", PACKAGE, "pack", "--out", str(archive))
        check_contents(archive)
        test_consumer(work, archive)
        output = ROOT / "bin/npm"
        output.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(archive, output / archive.name)


if __name__ == "__main__":
    main()
