#!/usr/bin/env bash
# Source from the verifier or publisher to bind the package to its checkout.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
if [[ $# != 1 ]]; then
  echo 'Expected one component ID.' >&2
  exit 1
fi
readonly name=$1
case "$name" in
  contextapproval|contextartifacts|contextrules|contextsearch|contextstats) ;;
  *) echo 'Unknown ContextShare component.' >&2; exit 1 ;;
esac
[[ ${GIT_COMMIT:?} =~ ^[a-f0-9]{40}$ && $(git rev-parse HEAD) == "$GIT_COMMIT" ]]
[[ $(git remote get-url origin) == "https://github.com/ContextShare/$name.git" ]]
bash lib/ci/check-pin.sh
