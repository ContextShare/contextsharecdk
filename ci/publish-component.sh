#!/usr/bin/env bash
# Each Jenkinsfile supplies its own fixed repository name after archiving.
set -Eeuo pipefail
umask 077
source "$(dirname "$0")/component-checkout.sh"
test "$JOB_NAME" = "$name"
test "$(git ls-remote --exit-code origin refs/heads/main | cut -f1)" = "$GIT_COMMIT"
root="/var/lib/jenkins/pcp-packages/$name"
mkdir -p "$root"
dest="$root/$GIT_COMMIT"
tmp=$(mktemp -d "$root/.publish-XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cp dist/*.tgz dist/source.json dist/SHA256SUMS "$tmp/"
(cd "$tmp" && sha256sum -c SHA256SUMS)
if test -d "$dest"; then
  cmp "$tmp/SHA256SUMS" "$dest/SHA256SUMS"
  (cd "$dest" && sha256sum -c SHA256SUMS)
else
  mv -T "$tmp" "$dest"
fi
echo "Published $name@$GIT_COMMIT for the core upstream trigger"
