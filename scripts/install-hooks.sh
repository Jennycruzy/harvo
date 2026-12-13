#!/usr/bin/env bash
# Installs the repo checks as git hooks. Usage: scripts/install-hooks.sh [secrets-file]
set -eu
root="$(git rev-parse --show-toplevel)"
secrets="${1:-}"
for h in pre-commit commit-msg; do
  cat > "$root/.git/hooks/$h" <<HOOK
#!/usr/bin/env bash
export SECRETS_FILE="$secrets"
exec bash "$root/scripts/check-repo.sh" $h "\$@"
HOOK
  chmod +x "$root/.git/hooks/$h"
done
echo "hooks installed"
