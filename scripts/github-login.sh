#!/usr/bin/env bash
set -euo pipefail

echo "Skyreon Data Migration Tool — GitHub login setup"
echo

if ! command -v git >/dev/null 2>&1; then
  echo "Git is not installed. Install Git first, then run this script again."
  exit 1
fi

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is not installed."
  if command -v brew >/dev/null 2>&1; then
    echo "Installing gh with Homebrew..."
    brew install gh
  else
    echo "Install gh from https://cli.github.com/ and run this script again."
    exit 1
  fi
fi

echo "Starting GitHub login..."
gh auth login --hostname github.com --git-protocol https --web

echo
echo "Configuring git to use GitHub CLI credentials..."
gh auth setup-git

echo
echo "Testing authentication..."
gh auth status

echo
echo "Done. You can now push with:"
echo "  git push -u origin master"
