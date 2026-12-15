#!/usr/bin/env bash
# Proves that the build rejects compiler warnings and unformatted code.
set -euo pipefail

cd "$(dirname "$0")/.."
probe=server/src/main/scala/online/walletstate/common/BuildGuardProbe.scala
trap 'rm -f "$probe"' EXIT

expect_failure() {
  local what=$1 cmd=$2
  if sbt -batch "$cmd" >/dev/null 2>&1; then
    echo "FAIL: $what did not fail the build"
    exit 1
  fi
  echo "ok: $what fails the build"
}

cat >"$probe" <<'EOF'
package online.walletstate.common

import scala.collection.mutable

object BuildGuardProbe {
  def value: Int = 1
}
EOF
expect_failure "unused import" "server/compile"

cat >"$probe" <<'EOF'
package online.walletstate.common

object BuildGuardProbe {
  def run(): Unit = { val xs = List(1); xs.map(_ + 1) }
}
EOF
expect_failure "discarded non-Unit value" "server/compile"

cat >"$probe" <<'EOF'
package online.walletstate.common
object BuildGuardProbe{def value:Int=1}
EOF
expect_failure "unformatted code" "server/scalafmtCheck"

rm -f "$probe"
sbt -batch "server/clean; server/compile" >/dev/null
echo "ok: clean tree compiles"
