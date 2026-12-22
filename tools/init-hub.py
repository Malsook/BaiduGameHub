"""Initialize a clone without replacing an existing deployment or game list."""
from getpass import getpass
from hashlib import sha256
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
DEPLOY = ROOT / "deploy"


def main():
    if not (SITE / "app.js").exists():
        subprocess.run(["node", "tools/preparation/install-host.cjs", "--build"],
                       cwd=ROOT, check=True)

    config = DEPLOY / "nginx-game-hub.conf"
    if not config.exists():
        key = getpass("设置本机展厅访问密钥（输入不显示）：").strip()
        if not key or key != getpass("再次输入密钥：").strip():
            raise SystemExit("密钥为空或两次输入不一致，请重新初始化。")
        template = (DEPLOY / "nginx-game-hub.example.conf").read_text(encoding="utf-8")
        with config.open("x", encoding="utf-8", newline="\n") as out:
            out.write(template.replace("__HUB_AUTH__", sha256(key.encode()).hexdigest()))

    manifest = SITE / "games.json"
    if not manifest.exists():
        with manifest.open("x", encoding="utf-8") as out:
            out.write('{"hubTitle":"H5 小游戏试玩展厅","games":[]}\n')
    print("初始化完成。运行 python tools/local-hub.py --open 打开展厅。")


if __name__ == "__main__":
    main()
