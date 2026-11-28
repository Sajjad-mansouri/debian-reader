#!/usr/bin/env python3
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Optional

from PySide6.QtCore import Qt, QTimer, QUrl, QObject, QRunnable, QThreadPool, Signal
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QPushButton,
    QLabel, QFileDialog, QTreeWidget, QTreeWidgetItem, QListWidget,
    QListWidgetItem, QStackedWidget, QProgressBar, QMessageBox, QSplitter
)
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWebEngineCore import QWebEnginePage

APP_NAME = "FarsiTech Reader"
SUPPORTED = {".md", ".markdown", ".txt"}
PLACEHOLDER = "__lazy_placeholder__"

def app_data_dir() -> Path:
    path = Path.home() / ".local" / "share" / "farsitech-reader"
    path.mkdir(parents=True, exist_ok=True)
    return path

DATA_FILE = app_data_dir() / "state.json"
def resource_dir() -> Path:
    # PyInstaller sets _MEIPASS to the bundled resource root.
    bundle_root = getattr(sys, "_MEIPASS", None)
    if bundle_root:
        return Path(bundle_root) / "reader_assets"
    return Path(__file__).resolve().parent.parent / "reader_assets"

ASSETS_DIR = resource_dir()

def load_state() -> dict:
    try:
        data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, json.JSONDecodeError):
        pass
    return {"folders": [], "recent": [], "progress": {}, "scroll_y": {}, "dark": False, "zoom": 100}

def save_state(data: dict) -> None:
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    temp = DATA_FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temp.replace(DATA_FILE)

class WorkerSignals(QObject):
    finished = Signal(object)
    failed = Signal(str)

class FolderScanWorker(QRunnable):
    def __init__(self, folder: Path):
        super().__init__()
        self.folder = folder
        self.signals = WorkerSignals()

    def run(self):
        try:
            rows = []
            for path in self.folder.iterdir():
                    try:
                        if path.is_dir():
                            rows.append(("folder", path.name, str(path)))
                        elif path.is_file() and path.suffix.lower() in SUPPORTED:
                            rows.append(("file", path.name, str(path)))
                    except OSError:
                        continue
            rows.sort(key=lambda row: (row[0] != "folder", row[1].casefold()))
            self.signals.finished.emit((str(self.folder), rows))
        except (OSError, PermissionError) as exc:
            self.signals.failed.emit(str(exc))

class FileReadWorker(QRunnable):
    def __init__(self, path: Path):
        super().__init__()
        self.path = path
        self.signals = WorkerSignals()

    def run(self):
        try:
            try:
                content = self.path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                content = self.path.read_text(encoding="utf-8", errors="replace")
            self.signals.finished.emit((str(self.path.resolve()), content))
        except OSError as exc:
            self.signals.failed.emit(f"{self.path}: {exc}")


class ReaderWebPage(QWebEnginePage):
    """Open external links in the system browser; keep local navigation in WebEngine."""
    def acceptNavigationRequest(self, url, navigation_type, is_main_frame):
        scheme = url.scheme().lower()
        if scheme in ("http", "https", "mailto"):
            QDesktopServices.openUrl(url)
            return False
        return super().acceptNavigationRequest(url, navigation_type, is_main_frame)

class ReaderWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.state = load_state()
        self.current_file: Optional[Path] = None
        self.current_text = ""
        self.dark = bool(self.state.get("dark", False))
        self.zoom = int(self.state.get("zoom", 100))
        self.reader_ready = False
        self.pending_render = False
        self.pool = QThreadPool.globalInstance()
        self.pool.setMaxThreadCount(max(2, min(4, self.pool.maxThreadCount())))
        self.scan_workers = []
        self.read_workers = []
        self._last_saved_progress = {}
        self._dirty = False
        self.poll_timer = QTimer(self)
        self.poll_timer.setInterval(1800)
        self.poll_timer.timeout.connect(self.poll_progress)
        self.save_timer = QTimer(self)
        self.save_timer.setInterval(5000)
        self.save_timer.timeout.connect(self.flush_state)
        self.save_timer.start()
        self.setWindowTitle(APP_NAME)
        self.resize(1180, 800)
        self.build_ui()
        self.refresh_home()

    def build_ui(self):
        central = QWidget()
        root = QVBoxLayout(central)
        root.setContentsMargins(14, 14, 14, 14)
        self.stack = QStackedWidget()
        root.addWidget(self.stack)
        self.setCentralWidget(central)

        self.home = QWidget()
        home_layout = QVBoxLayout(self.home)
        header = QHBoxLayout()
        title = QLabel(APP_NAME)
        title.setStyleSheet("font-size:24px;font-weight:700")
        header.addWidget(title)
        header.addStretch()
        open_file_btn = QPushButton("Open file")
        open_file_btn.clicked.connect(self.pick_file)
        import_btn = QPushButton("Import course folder")
        import_btn.clicked.connect(self.import_folder)
        header.addWidget(open_file_btn)
        header.addWidget(import_btn)
        home_layout.addLayout(header)
        intro = QLabel("Offline technical Markdown / TXT reader")
        intro.setStyleSheet("color:#777")
        home_layout.addWidget(intro)

        splitter = QSplitter(Qt.Horizontal)
        self.folder_tree = QTreeWidget()
        self.folder_tree.setHeaderLabels(["Imported folders and documents"])
        self.folder_tree.itemDoubleClicked.connect(self.folder_item_activated)
        self.folder_tree.itemExpanded.connect(self.on_item_expanded)
        splitter.addWidget(self.folder_tree)

        right = QWidget()
        right_layout = QVBoxLayout(right)
        right_layout.addWidget(QLabel("Recently read"))
        self.recent_list = QListWidget()
        self.recent_list.itemDoubleClicked.connect(self.recent_open)
        right_layout.addWidget(self.recent_list)
        splitter.addWidget(right)
        splitter.setSizes([720, 420])
        home_layout.addWidget(splitter, 1)
        self.stack.addWidget(self.home)

        self.reader = QWidget()
        reader_layout = QVBoxLayout(self.reader)
        reader_layout.setContentsMargins(0, 0, 0, 0)
        toolbar = QHBoxLayout()
        back_btn = QPushButton("← Library")
        back_btn.clicked.connect(self.go_home)
        toolbar.addWidget(back_btn)
        self.file_title = QLabel("")
        self.file_title.setStyleSheet("font-weight:600")
        toolbar.addWidget(self.file_title, 1)
        theme_btn = QPushButton("Toggle theme")
        theme_btn.clicked.connect(self.toggle_theme)
        toolbar.addWidget(theme_btn)
        minus_btn, plus_btn = QPushButton("−"), QPushButton("+")
        minus_btn.clicked.connect(lambda: self.set_zoom(self.zoom - 10))
        plus_btn.clicked.connect(lambda: self.set_zoom(self.zoom + 10))
        toolbar.addWidget(minus_btn)
        toolbar.addWidget(plus_btn)
        reader_layout.addLayout(toolbar)

        self.web = QWebEngineView()
        self.web.setContextMenuPolicy(Qt.DefaultContextMenu)
        self.web.setPage(ReaderWebPage(self.web))
        self.web.loadFinished.connect(self.on_reader_loaded)
        self.web.setUrl(QUrl.fromLocalFile(str((ASSETS_DIR / "index.html").resolve())))
        reader_layout.addWidget(self.web, 1)

        progress_row = QHBoxLayout()
        progress_row.addWidget(QLabel("Reading progress"))
        self.progress = QProgressBar()
        self.progress.setRange(0, 1000)
        progress_row.addWidget(self.progress, 1)
        reader_layout.addLayout(progress_row)
        self.stack.addWidget(self.reader)

    def add_placeholder(self, item):
        child = QTreeWidgetItem(["Loading…"])
        child.setData(0, Qt.UserRole, (PLACEHOLDER, ""))
        item.addChild(child)

    def refresh_home(self):
        self.folder_tree.clear()
        for folder_path in self.state.get("folders", []):
            folder = Path(folder_path)
            item = QTreeWidgetItem([folder.name or str(folder)])
            item.setData(0, Qt.UserRole, ("folder", str(folder)))
            self.folder_tree.addTopLevelItem(item)
            if folder.is_dir():
                self.add_placeholder(item)
        self.recent_list.clear()
        for file_path in self.state.get("recent", [])[:60]:
            path = Path(file_path)
            if path.exists():
                pct = round(float(self.state.get("progress", {}).get(str(path), 0)) * 100)
                recent = QListWidgetItem(f"{path.name} — {pct}%")
                recent.setData(Qt.UserRole, str(path))
                self.recent_list.addItem(recent)

    def on_item_expanded(self, item):
        payload = item.data(0, Qt.UserRole)
        if not payload or payload[0] != "folder":
            return
        path = Path(payload[1])
        if item.childCount() == 1 and item.child(0).data(0, Qt.UserRole) and item.child(0).data(0, Qt.UserRole)[0] == PLACEHOLDER:
            item.takeChild(0)
            self.scan_folder(path, item)

    def scan_folder(self, folder: Path, parent_item: QTreeWidgetItem):
        parent_item.setDisabled(True)
        worker = FolderScanWorker(folder)
        worker.signals.finished.connect(lambda result, parent=parent_item: self.folder_scan_done(result, parent))
        worker.signals.failed.connect(lambda message, parent=parent_item: self.folder_scan_failed(message, parent))
        self.scan_workers.append(worker)
        self.pool.start(worker)

    def folder_scan_done(self, result, parent_item):
        folder_str, rows = result
        parent_item.setDisabled(False)
        for kind, name, path in rows:
            child = QTreeWidgetItem([name if kind == "folder" else self.file_label(Path(path))])
            child.setData(0, Qt.UserRole, (kind, path))
            if kind == "folder":
                child.addChild(QTreeWidgetItem([""]))
            parent_item.addChild(child)

    def folder_scan_failed(self, message, parent_item):
        parent_item.setDisabled(False)
        parent_item.addChild(QTreeWidgetItem([f"Cannot read folder: {message}"]))

    def file_label(self, path: Path):
        pct = round(float(self.state.get("progress", {}).get(str(path.resolve()), 0)) * 100)
        return f"{path.name}  ({pct}%)"

    def import_folder(self):
        selected = QFileDialog.getExistingDirectory(self, "Choose a course folder")
        if not selected:
            return
        path = str(Path(selected).resolve())
        folders = self.state.setdefault("folders", [])
        if path not in folders:
            folders.append(path)
            self.mark_dirty()
        self.refresh_home()

    def pick_file(self):
        selected, _ = QFileDialog.getOpenFileName(self, "Open document", str(Path.home()), "Markdown/Text (*.md *.markdown *.txt)")
        if selected:
            self.open_document(Path(selected))

    def folder_item_activated(self, item, column):
        payload = item.data(0, Qt.UserRole)
        if not payload:
            return
        kind, path = payload
        if kind == "file":
            self.open_document(Path(path))
        elif kind == "folder":
            item.setExpanded(not item.isExpanded())

    def recent_open(self, item):
        path = item.data(Qt.UserRole)
        if path:
            self.open_document(Path(path))

    def open_document(self, path: Path):
        self.current_file = path.resolve()
        self.current_text = ""
        self.file_title.setText(path.name)
        self.progress.setValue(round(float(self.state.get("progress", {}).get(str(self.current_file), 0)) * 1000))
        self.stack.setCurrentWidget(self.reader)
        self.poll_timer.stop()
        worker = FileReadWorker(self.current_file)
        worker.signals.finished.connect(self.document_read_done)
        worker.signals.failed.connect(self.document_read_failed)
        self.read_workers.append(worker)
        self.pool.start(worker)

    def document_read_done(self, result):
        path_string, content = result
        if not self.current_file or str(self.current_file) != path_string:
            return  # A newer file selection superseded this background read.
        self.current_text = content
        self.pending_render = True
        if self.reader_ready:
            self.render_document()

    def document_read_failed(self, message):
        QMessageBox.warning(self, APP_NAME, f"Cannot open document:\n{message}")
        self.go_home()

    def on_reader_loaded(self, ok):
        self.reader_ready = bool(ok)
        if ok and self.current_file and self.pending_render:
            self.render_document()

    def render_document(self):
        if not self.reader_ready or not self.current_file or not self.pending_render:
            return
        payload = json.dumps(self.current_text, ensure_ascii=False)
        dark = "true" if self.dark else "false"
        saved_y = max(0, int(self.state.get("scroll_y", {}).get(str(self.current_file), 0)))
        self.web.page().runJavaScript(f"window.setMarkdown({payload}, {dark});")
        self.web.page().runJavaScript(f"window.scrollTo(0, {saved_y});")
        self.web.setZoomFactor(max(.7, min(1.6, self.zoom / 100)))
        self.pending_render = False
        self.poll_timer.start()
        self.touch_recent(self.current_file)

    def touch_recent(self, path: Path):
        key = str(path)
        recent = self.state.setdefault("recent", [])
        if key in recent:
            recent.remove(key)
        recent.insert(0, key)
        self.state["recent"] = recent[:60]
        self.mark_dirty()

    def poll_progress(self):
        if not self.current_file or self.stack.currentWidget() != self.reader or not self.reader_ready:
            return
        js = "(()=>{const h=document.documentElement.scrollHeight-window.innerHeight;return [h>0?window.scrollY/h:0,window.scrollY]})()"
        self.web.page().runJavaScript(js, self.on_progress_result)

    def on_progress_result(self, result):
        if not self.current_file or not isinstance(result, (list, tuple)) or len(result) < 2:
            return
        try:
            ratio = max(0.0, min(1.0, float(result[0])))
            y = max(0, int(result[1]))
        except (TypeError, ValueError):
            return
        key = str(self.current_file)
        previous = self._last_saved_progress.get(key)
        current = (round(ratio, 3), y // 8)
        if previous == current:
            return
        self._last_saved_progress[key] = current
        self.state.setdefault("progress", {})[key] = ratio
        self.state.setdefault("scroll_y", {})[key] = y
        self.progress.setValue(round(ratio * 1000))
        self.mark_dirty()

    def mark_dirty(self):
        self._dirty = True

    def flush_state(self):
        if self._dirty:
            try:
                save_state(self.state)
                self._dirty = False
            except OSError as exc:
                QMessageBox.warning(self, APP_NAME, f"Could not save reading state:\n{exc}")

    def go_home(self):
        self.poll_progress()
        self.poll_timer.stop()
        self.flush_state()
        self.stack.setCurrentWidget(self.home)
        self.refresh_home()
        self.current_file = None
        self.pending_render = False

    def set_zoom(self, zoom):
        self.zoom = max(70, min(160, zoom))
        self.state["zoom"] = self.zoom
        self.mark_dirty()
        self.web.setZoomFactor(self.zoom / 100)

    def toggle_theme(self):
        self.dark = not self.dark
        self.state["dark"] = self.dark
        self.mark_dirty()
        if self.current_file and self.reader_ready and not self.pending_render:
            payload = "true" if self.dark else "false"
            self.web.page().runJavaScript(f"document.body.classList.toggle('dark', {payload});")

    def open_link_external(self, url):
        QDesktopServices.openUrl(url)

    def closeEvent(self, event):
        self.poll_progress()
        self.flush_state()
        super().closeEvent(event)

def main():
    app = QApplication(sys.argv)
    app.setApplicationName(APP_NAME)
    app.setOrganizationName("FarsiTech")
    window = ReaderWindow()
    window.show()
    sys.exit(app.exec())

if __name__ == "__main__":
    main()
