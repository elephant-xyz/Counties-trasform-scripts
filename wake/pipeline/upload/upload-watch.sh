#!/bin/bash
# Wrapper: runs upload.sh; caffeinate keeps the Mac awake for its lifetime.
caffeinate -dims -w $$ &
bash "${WAKE_WORK_DIR}/upload.sh"
