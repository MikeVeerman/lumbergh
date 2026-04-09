#!/bin/bash
# Outputs incrementing counter via a temp file
COUNTER_FILE="${LUMBERGH_COUNTER_FILE:-/tmp/lumbergh-counter-$$}"
if [ -f "$COUNTER_FILE" ]; then
  COUNT=$(cat "$COUNTER_FILE")
  COUNT=$((COUNT + 1))
else
  COUNT=1
fi
echo "$COUNT" > "$COUNTER_FILE"
echo "Worker output number $COUNT"
