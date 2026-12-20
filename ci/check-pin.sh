#!/usr/bin/env bash
# Run from a consumer checkout after git submodule update --init --checkout -- lib.
# This check only reads local Git state, including when repeated before deploy.
set -Eeuo pipefail

fail() {
  printf 'Cannot verify the ContextShare CDK in lib because %s.\n' "$1" >&2
  exit 1
}

[[ -f lib/.git && ! -L lib ]] || fail 'the submodule has not been initialized'
[[ $(git config --file .gitmodules --get submodule.lib.url) == https://github.com/ContextShare/contextsharecdk.git ]] ||
  fail 'the registered CDK URL differs from the official repository'
pin=$(git rev-parse --verify HEAD:lib) || fail 'HEAD has no lib entry'
[[ $(git ls-tree HEAD -- lib) == "160000 commit $pin"$'\t'lib ]] ||
  fail 'the lib entry is not a Git submodule'
[[ $(git -C lib rev-parse --verify HEAD) == "$pin" ]] || fail 'the checkout differs from the pinned commit'
changes=$(git -C lib status --porcelain --untracked-files=all) || fail 'Git could not inspect the checkout'
[[ -z $changes ]] || fail 'the checkout contains local changes'
printf 'Verified ContextShare CDK %s\n' "$pin"
