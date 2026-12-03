#!/usr/bin/env python3
"""Serves this folder on http://localhost:8000, plus /nowplaying: the song currently playing
in the Spotify or Apple Music app, read straight from macOS (no API key, nothing leaves the Mac
except an artwork lookup for Apple Music tracks)."""
import json
import os
import subprocess
import urllib.parse
import urllib.request
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = int(os.environ.get("PORT", 8000))
SEP = "\x1f"
# Pages allowed to ask what's playing: your GitHub Pages site (and this server itself).
# Any other website gets no CORS header, so the browser won't let it read your song.
ALLOWED_ORIGINS = {"https://aduan48.github.io"}  # unit separator: safe to split on, never appears in song titles

# One script per app. Only run for an app that is already running, so we never launch it,
# and never name an app that isn't installed (AppleScript would pop up a "Where is it?" dialog).
# Per app: artwork URL, playback position (s) and track length (Spotify gives ms, Music gives s).
EXTRA = {
    "Spotify": '"{SEP}" & artwork url of current track & "{SEP}" & (player position as string) & "{SEP}" & ((duration of current track) / 1000 as string)',
    "Music": '"{SEP}" & "{SEP}" & (player position as string) & "{SEP}" & (duration of current track as string)',
}
TRACK = '''tell application "{app}"
  if player state is playing then return name of current track & "{SEP}" & artist of current track & "{SEP}" & album of current track & {extra}
end tell
return ""'''


def number(text):
    """AppleScript writes decimals in the Mac's locale ("12,5" in some regions). None if unreadable."""
    try:
        return float(text.replace(",", "."))
    except ValueError:
        return None


def osascript(script):
    return subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=4).stdout.strip()


@lru_cache(maxsize=256)
def itunes_artwork(artist, title):
    """Album art for Apple Music tracks via the public iTunes Search API. Empty string if not found."""
    query = urllib.parse.urlencode({"term": f"{artist} {title}", "entity": "song", "limit": 1})
    try:
        with urllib.request.urlopen(f"https://itunes.apple.com/search?{query}", timeout=4) as r:
            results = json.load(r).get("results", [])
        return results[0]["artworkUrl100"].replace("100x100", "600x600") if results else ""
    except Exception:
        return ""


def now_playing():
    for app, extra in EXTRA.items():
        try:
            if osascript(f'application "{app}" is running') != "true":
                continue
            out = osascript(TRACK.format(app=app, SEP=SEP, extra=extra.format(SEP=SEP)))
        except Exception:
            continue
        if out:
            title, artist, album, artwork, position, duration = (out.split(SEP) + [""] * 6)[:6]
            return {"app": app, "title": title, "artist": artist, "album": album,
                    "artwork": artwork or itunes_artwork(artist, title),
                    "position": number(position), "duration": number(duration)}
    return None


class Handler(SimpleHTTPRequestHandler):
    def allow_origin(self):
        """CORS headers for the GitHub Pages copy of the visualizer, so it can show the song too."""
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            # Chrome asks before a public https site may talk to a server on this machine.
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def do_OPTIONS(self):  # Chrome's preflight before a public site talks to localhost
        self.send_response(204)
        self.allow_origin()
        self.send_header("Access-Control-Allow-Methods", "GET")
        self.end_headers()

    def do_GET(self):
        if self.path != "/nowplaying":
            return super().do_GET()
        body = json.dumps(now_playing()).encode()
        self.send_response(200)
        self.allow_origin()
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):  # keep the terminal quiet; the page polls every few seconds
        pass


if __name__ == "__main__":
    handler = lambda *a, **kw: Handler(*a, directory=str(Path(__file__).parent), **kw)
    # 127.0.0.1 only: what you're listening to stays on this machine.
    ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
