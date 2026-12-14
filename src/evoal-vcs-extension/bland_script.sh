#!/bin/bash

if [ -z ${EVOAL_HOME+x} ]; then
  echo "RESETTINGHOME!" 
  EVOAL_HOME=$( cd -- "$(dirname "$0")/../" >/dev/null 2>&1 ; pwd -P )
fi

source "$EVOAL_HOME/bin/paths.env"

if [ "$#" -lt 1 ]; then
    echo "Usage: $0 <additional arguments...>"
    exit 1
fi

EXECUTION_FOLDER=$1
shift

cd "$EXECUTION_FOLDER" || exit 1

declare -a LOCAL_JVM_ARGUMENTS=()

if [ ${EVOAL_VM+x} ]; then
  LOCAL_JVM_ARGUMENTS+=( "${EVOAL_VM[@]}" )
fi

if [ ${EVOAL_DEBUG+x} ]; then
  LOCAL_JVM_ARGUMENTS+=( "-agentlib:jdwp=transport=dt_socket,server=y,suspend=y,address=1044" )
fi

ADDITIONAL_ARGUMENTS=("$@")

# LOCAL_JVM_ARGUMENTS stays unquoted, as in EvoAl's launchers: EVOAL_VM may hold several JVM
# options in one string.
set -x
java ${LOCAL_JVM_ARGUMENTS[@]} \
     "${EVOAL_JVM_ARGUMENTS[@]}" \
     "${ADDITIONAL_ARGUMENTS[@]}"

