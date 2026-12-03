#!/bin/sh
# Serve this folder on http://localhost:8000 and open it in the browser.
# (A local server is needed: browsers block JS modules and audio capture on file:// pages.
#  server.py also tells the page which song Spotify / Apple Music is playing.)
cd "$(dirname "$0")"
PORT=8000
(sleep 1 && open "http://localhost:$PORT") &
echo "Running at http://localhost:$PORT  (Ctrl+C to stop)"
python3 server.py
