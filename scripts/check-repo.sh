#!/usr/bin/env bash
# Repo hygiene check. Modes: pre-commit | commit-msg <file> | all
# Secret values are read from the file named by SECRETS_FILE (outside the repo);
# only their first six characters are compared.
set -u
mode="${1:-all}"
fail=0
bad() { echo "check-repo: $*" >&2; fail=1; }

EXPECT_AUTHOR="Jennycruzy <103373316+Jennycruzy@users.noreply.github.com>"
BANNED_WORDS='\b(spec|milestone|phase|probe|gate|saves|tax-free|risk-free|guaranteed|seamless|leverage|unlock|empower|cutting-edge|revolutionary|game-changing|robust|next-generation)\b'
BANNED_LABELS='\b(M[0-9]|A[0-9]|D[0-9]|G[0-9]+|O[0-9])\b'
BANNED_ATTR='Co-authored-by|Generated with|Claude|Anthropic|🤖'
BANNED_NAMES='showup|harvo-private|harvest-keys'
BANNED_FILES='^(SPEC|HANDOFF|NOTES|STATUS|PROBES|AUDIT|QUESTIONS|DECISIONS)(\..*)?$'

secret_prefixes() {
  [ -n "${SECRETS_FILE:-}" ] && [ -f "$SECRETS_FILE" ] || return 0
  while IFS='=' read -r k v; do
    case "$k" in CG_API_KEY|HELIUS_API_KEY|OPENROUTER_API_KEY) ;; *) continue ;; esac
    v="${v%\"}"; v="${v#\"}"
    [ ${#v} -ge 12 ] && printf '%s\n' "${v:0:6}"
  done < "$SECRETS_FILE"
}

check_ident() {
  local a c
  a="$(git var GIT_AUTHOR_IDENT | sed 's/ [0-9]* [+-][0-9]*$//')"
  c="$(git var GIT_COMMITTER_IDENT | sed 's/ [0-9]* [+-][0-9]*$//')"
  [ "$a" = "$EXPECT_AUTHOR" ] || bad "author is '$a'"
  [ "$c" = "$EXPECT_AUTHOR" ] || bad "committer is '$c'"
}

scan_text() { # $1 = label, stdin = text
  local t; t="$(cat)"
  if printf '%s' "$t" | grep -Eiq "$BANNED_WORDS"; then bad "$1: banned word: $(printf '%s' "$t" | grep -Eio "$BANNED_WORDS" | sort -u | tr '\n' ' ')"; fi
  if printf '%s' "$t" | grep -Eq "$BANNED_LABELS"; then bad "$1: internal label"; fi
  if printf '%s' "$t" | grep -Eiq "$BANNED_ATTR"; then bad "$1: attribution text"; fi
  if printf '%s' "$t" | grep -Eiq "$BANNED_NAMES"; then bad "$1: private name or path"; fi
}

scan_secrets() { # stdin = text
  local t p; t="$(cat)"
  while read -r p; do
    [ -n "$p" ] && printf '%s' "$t" | grep -Fq -- "$p" && bad "key value prefix found in content"
  done < <(secret_prefixes)
}

case "$mode" in
  pre-commit)
    check_ident
    while IFS= read -r f; do
      b="$(basename "$f")"
      printf '%s' "$b" | grep -Eiq "$BANNED_FILES" && bad "file name not allowed: $f"
      case "$b" in .env|.env.*) [ "$b" = ".env.example" ] || bad "env file staged: $f" ;; esac
    done < <(git diff --cached --name-only --diff-filter=ACMR)
    diff="$(git diff --cached -U0 --diff-filter=ACMR -- . ':!scripts/check-repo.sh' ':!package-lock.json' ':!app/package-lock.json' | grep -E '^\+[^+]' || true)"
    printf '%s' "$diff" | scan_text "staged changes"
    git diff --cached -U0 | grep -E '^\+[^+]' | scan_secrets
    ;;
  commit-msg)
    check_ident
    msg="$(grep -v '^#' "${2:?message file}")"
    printf '%s' "$msg" | scan_text "commit message"
    printf '%s' "$msg" | scan_secrets
    ;;
  all)
    # whole tree and history
    git ls-files | while IFS= read -r f; do
      b="$(basename "$f")"
      printf '%s' "$b" | grep -Eiq "$BANNED_FILES" && echo "check-repo: file name not allowed: $f" >&2 && exit 1
    done || fail=1
    git log --format='%an <%ae>|%cn <%ce>' | while IFS='|' read -r a c; do
      [ "$a" = "$EXPECT_AUTHOR" ] && [ "$c" = "$EXPECT_AUTHOR" ] || { echo "check-repo: wrong identity in history: $a | $c" >&2; exit 1; }
    done || fail=1
    git log --format='%B' | scan_text "history"
    for d in .next app/.next dist; do
      [ -d "$d" ] && grep -rIl -F -f <(secret_prefixes) "$d" >/dev/null 2>&1 && bad "key value prefix in $d"
    done
    ;;
  *) echo "usage: check-repo.sh pre-commit|commit-msg <file>|all" >&2; exit 2 ;;
esac
exit $fail
