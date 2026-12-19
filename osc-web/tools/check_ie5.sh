#!/bin/sh
# IE5 / ES3 hard gate. Run from anywhere: sh tools/check_ie5.sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SRC="$ROOT/compat-dev"
PATTERN='\.indexOf[[:space:]]*\(|\.forEach[[:space:]]*\(|JSON\.(parse|stringify)|encodeURIComponent|addEventListener|document\.documentElement|classList|querySelector|=>|`|(^|[^A-Za-z0-9_])(let|const)([^A-Za-z0-9_]|$)|(^|[^A-Za-z0-9_])fetch[[:space:]]*\(|Promise|localStorage'

HITS=$(grep -RInE --include='*.js' --include='*.html' "$PATTERN" "$SRC" || true)
if [ -n "$HITS" ]; then
  echo "$HITS"
  echo "IE5 CHECK FAILED: banned syntax/API found"
  exit 1
fi
echo "IE5 banned syntax/API: 0 hits"

grep -q 'ActiveXObject("Microsoft.XMLHTTP")' "$SRC/compat.js" || {
  echo "IE5 CHECK FAILED: ActiveXObject XMLHTTP fallback missing"
  exit 1
}
grep -q 'attachEvent' "$SRC/compat.js" || {
  echo "IE5 CHECK FAILED: attachEvent fallback missing"
  exit 1
}
grep -q 'document\.cookie' "$SRC/compat.js" || {
  echo "IE5 CHECK FAILED: document.cookie missing"
  exit 1
}
echo "IE5 fallbacks: ActiveXObject/attachEvent/document.cookie OK"
