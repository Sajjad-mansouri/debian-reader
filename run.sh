#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -d .venv ]; then
  echo 'Run install steps in README.md first.' >&2
  exit 1
fi
exec .venv/bin/python app/main.py
