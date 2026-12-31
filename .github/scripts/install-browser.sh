#!/usr/bin/env bash
# Installs a Playwright browser and the system packages it needs, on a GitHub runner: install-browser.sh <engine>.
#
# The packages take about 25 s, but one runner's mirror once slowed to a trickle and used up the job's 15 minutes
# (#329). After 2 minutes this stops apt and gets the rest from Ubuntu's own servers. apt keeps what it already has.
set -euo pipefail

engine=$1
node=$(command -v node)
cli=node_modules/@playwright/test/cli.js

# As root all the way, or `timeout` couldn't stop apt.
if ! sudo timeout -k 10 120 "$node" "$cli" install-deps "$engine"; then
  echo "::warning::The packages for $engine didn't install in time; trying archive.ubuntu.com"
  # The time can run out while dpkg unpacks. apt runs it in a session of its own, so it isn't stopped and still holds
  # the lock: let it finish.
  for _ in {1..60}; do
    pgrep -x 'apt-get|dpkg' > /dev/null || break
    sleep 1
  done
  sudo dpkg --configure -a
  echo 'http://archive.ubuntu.com/ubuntu/' | sudo tee /etc/apt/apt-mirrors.txt > /dev/null
  sudo "$node" "$cli" install-deps "$engine"
fi
"$node" "$cli" install "$engine"
