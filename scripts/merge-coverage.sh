#!/usr/bin/env bash
# merge-coverage.sh — Merges unit and integration coverage reports into a single report.
# Used by the CI coverage-gate job.

set -euo pipefail

COVERAGE_DIR="coverage"
MERGED_DIR="${COVERAGE_DIR}/merged"

mkdir -p "${MERGED_DIR}"

echo "Collecting coverage files..."

COVERAGE_FILES=()

# Collect all coverage-final.json files from unit and integration runs
for dir in "${COVERAGE_DIR}/unit" "${COVERAGE_DIR}/integration"; do
  if [ -d "${dir}" ]; then
    while IFS= read -r -d '' file; do
      COVERAGE_FILES+=("${file}")
    done < <(find "${dir}" -name "coverage-final.json" -print0)
  fi
done

if [ ${#COVERAGE_FILES[@]} -eq 0 ]; then
  echo "No coverage files found. Skipping merge."
  exit 0
fi

echo "Found ${#COVERAGE_FILES[@]} coverage file(s)."

# Use nyc to merge coverage reports
npx nyc merge "${COVERAGE_DIR}/unit" "${MERGED_DIR}/coverage-unit.json" 2>/dev/null || true
npx nyc merge "${COVERAGE_DIR}/integration" "${MERGED_DIR}/coverage-integration.json" 2>/dev/null || true

# Merge all into a single file
# Collect all JSON files from merged dir for final combination
MERGE_INPUTS=()
for f in "${MERGED_DIR}"/*.json; do
  if [ -f "${f}" ]; then
    MERGE_INPUTS+=("${f}")
  fi
done

if [ ${#MERGE_INPUTS[@]} -gt 0 ]; then
  # Create a temp dir with all files, then merge
  TEMP_DIR=$(mktemp -d)
  cp "${MERGE_INPUTS[@]}" "${TEMP_DIR}/"
  npx nyc merge "${TEMP_DIR}" "${MERGED_DIR}/coverage-final.json"
  rm -rf "${TEMP_DIR}"
fi

# Generate text summary
npx nyc report \
  --temp-dir "${MERGED_DIR}" \
  --reporter text \
  --reporter text-summary

echo "Merged coverage report written to ${MERGED_DIR}/coverage-final.json"
