#!/usr/bin/env bash
# 推送到 GitHub（santawheel/mdpub）
# 由于本机 keychain 缓存的是另一个 GitHub 账号，直接 git push 会 403。
# 本脚本用 `gh auth token --user santawheel` 取目标账号 token 临时注入 URL，
# token 不写入 remote 配置、不落盘、不回显。
set -euo pipefail

ACCOUNT="${GH_ACCOUNT:-santawheel}"
REPO_URL="${1:-https://github.com/santawheel/mdpub.git}"
BRANCH="${2:-$(git branch --show-current)}"

if ! command -v gh >/dev/null 2>&1; then
  echo "错误：需要安装 GitHub CLI (gh) 并登录 $ACCOUNT 账号" >&2
  exit 1
fi

TOKEN="$(gh auth token --user "$ACCOUNT" 2>/dev/null)" || {
  echo "错误：无法获取 $ACCOUNT 的 GitHub token，请先运行 gh auth login" >&2
  exit 1
}

# 屏蔽 URL 中的 token，避免任何输出泄露
trap 'unset TOKEN' EXIT

echo "推送 ${BRANCH} → ${REPO_URL} （账号：${ACCOUNT}）"
git push "https://${ACCOUNT}:${TOKEN}@${REPO_URL#https://}" "$BRANCH" 2>&1 \
  | sed -E "s/${TOKEN}/<REDACTED>/g"
