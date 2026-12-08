#!/usr/bin/env bash
# The build ignores TypeScript errors (next.config.js), so this keeps the count
# from growing: CI fails if a change adds errors beyond .tsc-baseline. When you
# fix some, lower the number in .tsc-baseline in the same commit.
set -uo pipefail
baseline=$(cat .tsc-baseline)
count=$(npx tsc --noEmit --incremental false -p . 2>&1 | grep -c "error TS")
echo "TypeScript errors: $count (baseline $baseline)"
if [ "$count" -gt "$baseline" ]; then
  echo "::error::This change adds $((count - baseline)) TypeScript error(s). Run 'npx tsc --noEmit' to see them."
  exit 1
fi
if [ "$count" -lt "$baseline" ]; then
  echo "::notice::Down to $count errors. Lower .tsc-baseline to $count to lock in the gain."
fi
