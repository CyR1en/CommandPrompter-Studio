#!/usr/bin/env bash
# Optional integration test for a local, already compiled CommandPrompter checkout.
# The editor and its Docker image build independently of this checkout.
set -euo pipefail
if (( $# < 2 )); then
  echo "Usage: $0 <plugin checkout> <presets.json / config.yml / prompt-config.yml> [more files...]" >&2
  exit 2
fi
root=$(cd "$(dirname "$0")/.." && pwd)
plugin=$1
shift
cache=${GRADLE_USER_HOME:-"$HOME/.gradle"}/caches/modules-2/files-2.1
classes=()
for module in prompt-core prompt-ui-api prompt-paper; do
  folder="$plugin/$module/build/classes/java/main"
  if [[ ! -d $folder ]]; then
    echo "Compile $module in the plugin checkout first." >&2
    exit 1
  fi
  classes+=("$folder")
done
for dependency in io.papermc.paper/paper-api/26.1.2.build.74-stable com.google.code.gson/gson/2.13.2 com.google.guava/guava/33.5.0-jre net.kyori org.yaml/snakeyaml/2.0; do
  if [[ ! -d $cache/$dependency ]]; then
    echo "Missing $dependency in the local Gradle cache." >&2
    exit 1
  fi
  while IFS= read -r jar; do classes+=("$jar"); done < <(
    find "$cache/$dependency" -name '*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' | sort
  )
done
classpath=$(IFS=:; echo "${classes[*]}")
java -Xmx192m -XX:ActiveProcessorCount=1 -cp "$classpath" "$root/scripts/VerifyExport.java" "$@"
