# -*- coding: utf-8 -*-
"""拾光小栈本地服务器：静态站点 + 个人资料同步。

用途：python scripts/dev_server.py [端口]（默认 8080，仅监听本机 127.0.0.1）

在浏览器里编辑并保存个人资料时，页面会把资料 POST 到 /api/profile，
本服务器将其写入 data/profile.json，并自动执行：
    git add data/profile.json
    git commit -m "chore: 更新个人资料（data/profile.json）"
    git push
推送到 GitHub 后，GitHub Pages 会自动重新部署，所有设备即可看到最新资料。
"""
import base64
import json
import os
import re
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "data" / "profile.json"

# 允许写入的字段白名单（与 assets/js/profile.js 的 PROFILE_DEFAULTS 对应）
ALLOWED_KEYS = [
    "siteName", "name", "motto", "bio", "location", "github", "email",
    "qq", "wechat", "birthday", "job", "yearGoal", "tags", "avatar", "joined",
]

COMMIT_MSG = "chore: 更新个人资料（data/profile.json）"


class BlogHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # 本地预览禁用缓存，改完文件刷新即见，避免浏览器磁盘缓存挡住新版本
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_POST(self):
        path = self.path.split("?")[0]
        if path.startswith("/api/") and not self._csrf_guard():
            return
        if path == "/api/profile":
            self._save_profile()
        elif path == "/api/posts":
            self._save_posts()
        elif path == "/api/views":
            self._save_view()
        elif path == "/api/deleted-posts":
            self._save_list("deleted-posts.json", "已删除文章")
        elif path == "/api/album":
            self._save_list("album.json", "相册")
        elif path == "/api/music":
            self._save_list("music.json", "音乐")
        elif path == "/api/upload":
            self._save_upload()
        elif path == "/api/mood":
            self._save_mood()
        else:
            length = int(self.headers.get("Content-Length") or 0)
            if length:
                self.rfile.read(length)  # 先排空请求体，避免连接异常中断
            self.send_error(404, "Unsupported POST endpoint. Use /api/profile, /api/posts, /api/views, /api/deleted-posts, /api/album, /api/music, /api/upload or /api/mood")
            return

    def _csrf_guard(self):
        """只接受本机同源的 JSON POST。

        本地 /api/* 无鉴权且写文件后自动 git push，必须防止浏览器里的
        恶意网页跨站伪造请求（text/plain 表单可绕过 CORS 预检）：
        1. 带跨域 Origin 头的请求一律拒绝（同源 POST 的 Origin 也是本机）；
        2. Content-Type 必须是 application/json —— 表单无法伪造该类型，
           伪造时浏览器会先发 OPTIONS 预检而本处理器不支持，同样失败。
        """
        origin = self.headers.get("Origin")
        if origin:
            parts = urlsplit(origin)
            local_hosts = ("127.0.0.1", "localhost", "::1")
            # 主机和端口都必须与本服务器一致：同主机不同端口也是跨源
            if parts.hostname not in local_hosts or parts.port != self.server.server_port:
                self._reply(403, {"ok": False, "message": "Cross-origin POST rejected"})
                return False
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ctype != "application/json":
            self._reply(415, {"ok": False, "message": "Content-Type must be application/json"})
            return False
        return True

    def _read_json_body(self, err_label):
        length = int(self.headers.get("Content-Length") or 0)
        try:
            raw = self.rfile.read(length).decode("utf-8", "replace")
            body = json.loads(raw or "{}")
        except Exception as e:
            self._reply(400, {"ok": False, "message": err_label + "格式不正确：%s" % e})
            return None
        return body

    def _save_profile(self):
        body = self._read_json_body("资料")
        if body is None:
            return
        if not isinstance(body, dict):
            self._reply(400, {"ok": False, "message": "资料必须是 JSON 对象"})
            return

        clean = {k: body[k] for k in ALLOWED_KEYS if k in body}
        new_text = json.dumps(clean, ensure_ascii=False, indent=2) + "\n"
        if DATA_FILE.exists() and DATA_FILE.read_text(encoding="utf-8") == new_text:
            self._reply(200, {"ok": True, "pushed": False, "message": "资料没有变化，跳过提交"})
            return

        try:
            DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
            # newline="\n" 固定 LF 行尾，避免 Windows 下 CRLF 造成"内容没变却反复提交"
            with open(DATA_FILE, "w", encoding="utf-8", newline="\n") as f:
                f.write(new_text)
        except OSError as e:
            self._reply(500, {"ok": False, "message": "写入 data/profile.json 失败：%s" % e})
            return

        pushed, message = self._git_sync("data/profile.json", COMMIT_MSG)
        self._reply(200, {"ok": True, "pushed": pushed, "message": message})

    def _save_posts(self):
        """站主写作页发布：保存完整自定义文章列表到 data/posts.json。"""
        body = self._read_json_body("文章列表")
        if body is None:
            return
        if not isinstance(body, list):
            self._reply(400, {"ok": False, "message": "文章列表必须是 JSON 数组"})
            return

        new_text = json.dumps(body, ensure_ascii=False, indent=2) + "\n"
        target = ROOT / "data" / "posts.json"
        if target.exists() and target.read_text(encoding="utf-8") == new_text:
            self._reply(200, {"ok": True, "pushed": False, "message": "内容没有变化，跳过提交"})
            return

        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            with open(target, "w", encoding="utf-8", newline="\n") as f:
                f.write(new_text)
        except OSError as e:
            self._reply(500, {"ok": False, "message": "写入 data/posts.json 失败：%s" % e})
            return

        pushed, message = self._git_sync(
            "data/posts.json", "chore: 更新文章（data/posts.json）"
        )
        self._reply(200, {"ok": True, "pushed": pushed, "message": message})

    def _save_list(self, name, label):
        """后台通用：保存 data/<name>（JSON 数组）。"""
        body = self._read_json_body(label)
        if body is None:
            return
        if not isinstance(body, list):
            self._reply(400, {"ok": False, "message": label + "必须是 JSON 数组"})
            return

        new_text = json.dumps(body, ensure_ascii=False, indent=2) + "\n"
        target = ROOT / "data" / name
        if target.exists() and target.read_text(encoding="utf-8") == new_text:
            self._reply(200, {"ok": True, "pushed": False, "message": "内容没有变化，跳过提交"})
            return

        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            with open(target, "w", encoding="utf-8", newline="\n") as f:
                f.write(new_text)
        except OSError as e:
            self._reply(500, {"ok": False, "message": "写入 data/%s 失败：%s" % (name, e)})
            return

        pushed, message = self._git_sync("data/" + name, "chore: 更新%s（data/%s）" % (label, name))
        self._reply(200, {"ok": True, "pushed": pushed, "message": message})

    def _save_upload(self):
        """后台相册上传：{name, b64} → assets/img/gallery/<name>。"""
        body = self._read_json_body("上传内容")
        if body is None:
            return
        name = str(body.get("name") or "")
        b64 = str(body.get("b64") or "")
        if not name or not b64:
            self._reply(400, {"ok": False, "message": "缺少文件名或内容"})
            return
        name = os.path.basename(name).replace("\\", "/").split("/")[-1]
        if not re.match(r"^[\w.\-\u4e00-\u9fff]+$", name):
            self._reply(400, {"ok": False, "message": "文件名只允许中文、字母、数字、点、横线、下划线"})
            return
        if not re.search(r"\.(jpe?g|png|gif|webp|avif|bmp)$", name, re.I):
            self._reply(400, {"ok": False, "message": "只支持图片文件（jpg/png/gif/webp/avif/bmp）"})
            return
        try:
            data = base64.b64decode(b64)
        except Exception as e:
            self._reply(400, {"ok": False, "message": "文件内容解码失败：%s" % e})
            return
        if len(data) > 12 * 1024 * 1024:
            self._reply(400, {"ok": False, "message": "图片超过 12MB，请先压缩"})
            return

        target_dir = ROOT / "assets" / "img" / "gallery"
        target_dir.mkdir(parents=True, exist_ok=True)
        target = target_dir / name
        try:
            with open(target, "wb") as f:
                f.write(data)
        except OSError as e:
            self._reply(500, {"ok": False, "message": "写入图片失败：%s" % e})
            return

        pushed, message = self._git_sync(
            "assets/img/gallery/" + name, "chore: 上传相册图片（assets/img/gallery/%s）" % name
        )
        self._reply(200, {
            "ok": True, "pushed": pushed, "message": message,
            "path": "assets/img/gallery/" + name,
        })

    def _save_mood(self):
        """后台心情签到：保存 data/mood.json（日期→表情 的对象）。"""
        body = self._read_json_body("心情数据")
        if body is None:
            return
        if not isinstance(body, dict):
            self._reply(400, {"ok": False, "message": "心情数据必须是 JSON 对象"})
            return

        new_text = json.dumps(body, ensure_ascii=False, indent=2) + "\n"
        target = ROOT / "data" / "mood.json"
        if target.exists() and target.read_text(encoding="utf-8") == new_text:
            self._reply(200, {"ok": True, "pushed": False, "message": "内容没有变化，跳过提交"})
            return

        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            with open(target, "w", encoding="utf-8", newline="\n") as f:
                f.write(new_text)
        except OSError as e:
            self._reply(500, {"ok": False, "message": "写入 data/mood.json 失败：%s" % e})
            return

        pushed, message = self._git_sync("data/mood.json", "chore: 更新心情签到（data/mood.json）")
        self._reply(200, {"ok": True, "pushed": pushed, "message": message})

    def _save_view(self):
        """文章浏览量：{slug} → data/views.json 对应计数 +1（不自动提交，避免刷爆提交历史）。"""
        body = self._read_json_body("浏览量")
        if body is None:
            return
        if not isinstance(body, dict):
            self._reply(400, {"ok": False, "message": "浏览量请求必须是 JSON 对象"})
            return
        slug = str(body.get("slug") or "")
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$", slug):
            self._reply(400, {"ok": False, "message": "文章标识不合法"})
            return
        target = ROOT / "data" / "views.json"
        try:
            counts = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
        except (OSError, ValueError):
            counts = {}
        if not isinstance(counts, dict):
            counts = {}
        try:
            n = max(0, int(counts.get(slug, 0))) + 1
        except (TypeError, ValueError):
            n = 1
        counts[slug] = n
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            with open(target, "w", encoding="utf-8", newline="\n") as f:
                f.write(json.dumps(counts, ensure_ascii=False, indent=2) + "\n")
        except OSError as e:
            self._reply(500, {"ok": False, "message": "写入 data/views.json 失败：%s" % e})
            return
        self._reply(200, {"ok": True, "slug": slug, "views": n})

    def _git_sync(self, rel_path, message):
        def run(*args):
            return subprocess.run(args, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8")

        run("git", "add", rel_path)
        commit = run("git", "commit", "-m", message)
        if commit.returncode != 0:
            return False, "内容已写入，但提交失败：" + (commit.stderr or commit.stdout).strip()[-200:]
        push = run("git", "push")
        if push.returncode != 0:
            return False, "已提交到本地仓库，但推送到 GitHub 失败：" + (push.stderr or push.stdout).strip()[-200:]
        return True, "已写入 %s 并推送到 GitHub" % rel_path

    def _reply(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        sys.stderr.write("[dev_server] %s\n" % (fmt % args))


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    print("拾光小栈本地服务器：http://127.0.0.1:%d" % port)
    print("编辑资料将写入 data/profile.json 并自动提交推送到 GitHub（Ctrl+C 退出）")
    server = ThreadingHTTPServer(("127.0.0.1", port), BlogHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
